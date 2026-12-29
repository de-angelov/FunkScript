import { collectBindingNames } from "../ast/bindings.js";
import { nullishRefinementType } from "../ast/fields.js";
import {
  type CodeAction,
  CodeActionKind,
  type Range,
} from "vscode-languageserver/node";
import type {
  BindingDeclaration,
  EffectBindStatement,
  MatchArm,
  FunctionExpression,
  MatchExpression,
  Pattern,
  RecordSchema,
  TypeNode,
} from "../ast/types.js";
import {
  getParsedDocument,
  type ParsedDocumentCache,
} from "./parsed-documents.js";
import {
  createTextDocument,
  lineLengthAt,
  lineTextAt,
} from "./text-document.js";

interface VariantInfo {
  name: string;
  fields: string[];
}

const BUILTIN_SCHEMAS = new Map<string, VariantInfo[]>([
  [
    "Option",
    [
      { name: "Some", fields: ["value"] },
      { name: "None", fields: [] },
    ],
  ],
  [
    "Result",
    [
      { name: "Success", fields: ["success"] },
      { name: "Failure", fields: ["failure"] },
    ],
  ],
  [
    "Either",
    [
      { name: "Right", fields: ["right"] },
      { name: "Left", fields: ["left"] },
    ],
  ],
]);

function getTypeName(typeNode: TypeNode | undefined): string | undefined {
  if (!typeNode || !("name" in typeNode)) return undefined;
  const nameNode = typeNode.name;
  if (
    nameNode &&
    typeof nameNode === "object" &&
    "name" in nameNode &&
    typeof nameNode.name === "string"
  ) {
    return nameNode.name;
  }
  return undefined;
}

function extractPatternNames(pattern: Pattern): string[] {
  if (pattern.kind === "ConstructorPattern") {
    return [pattern.constructorName.name];
  }
  if (pattern.kind === "VariablePattern") {
    return [pattern.name.name];
  }
  if (pattern.kind === "OrPattern") {
    return pattern.patterns.flatMap(extractPatternNames);
  }
  return [];
}

export function findFillMatchArmsCodeActions(
  source: string,
  uri: string,
  range: Range,
  cache?: ParsedDocumentCache,
): CodeAction[] {
  if (!source || !source.includes("match")) return [];

  const program = getParsedDocument(source, uri, cache).ast;
  if (!program) return [];

  // 1. Collect all declared tagged union schemas in the module
  const schemas = new Map<string, VariantInfo[]>(BUILTIN_SCHEMAS);
  const nullishAliases = new Set<string>();
  const recordSchemas = new Map<string, RecordSchema>();
  const variantToSchema = new Map<string, string>();

  // Register built-in variants
  for (const [schemaName, variants] of BUILTIN_SCHEMAS.entries()) {
    for (const v of variants) {
      variantToSchema.set(v.name, schemaName);
    }
  }

  // Register local schemas
  for (const entry of program.body) {
    const decl = entry.kind === "ExportDeclaration" ? entry.declaration : entry;
    if (
      decl.kind === "SchemaDeclaration" &&
      decl.body.kind === "RecordSchema"
    ) {
      recordSchemas.set(decl.id.name, decl.body);
    } else if (
      decl.kind === "SchemaDeclaration" &&
      decl.body.kind === "RefinementSchema" &&
      nullishRefinementType(
        decl.body.baseType,
        decl.body.refinement,
        program.body,
      )
    ) {
      nullishAliases.add(decl.id.name);
    }
    if (
      decl.kind === "SchemaDeclaration" &&
      decl.body.kind === "TaggedUnionSchema"
    ) {
      const variants: VariantInfo[] = decl.body.variants.map((v) => ({
        name: v.name.name,
        fields: v.fields.map((f) => f.name.name),
      }));
      schemas.set(decl.id.name, variants);
      for (const v of variants) {
        variantToSchema.set(v.name, decl.id.name);
      }
    }
  }

  // 2. Find MatchExpressions in the AST
  const matchExprs: MatchExpression[] = [];
  const nullishMatches = new Set<MatchExpression>();
  const matchTypes = new Map<MatchExpression, string>();
  type Scope = Map<string, TypeNode | undefined>;
  const visit = (node: unknown, parent: Scope): void => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item, parent);
      return;
    }
    const n = node as Record<string, unknown>;
    let scope = parent;
    switch (n.kind) {
      case "FunctionExpression":
        scope = new Map(parent);
        for (const param of (node as FunctionExpression).params) {
          for (const name of collectBindingNames(param.name))
            scope.set(
              name,
              param.name.kind === "Identifier"
                ? param.typeAnnotation
                : undefined,
            );
        }
        break;
      case "MatchArm":
        scope = new Map(parent);
        for (const name of collectBindingNames((node as MatchArm).pattern))
          scope.delete(name);
        break;
      case "BlockStatement":
      case "EffectBlockExpression":
      case "ParBlockExpression":
        scope = new Map(parent);
        break;
      case "BindingDeclaration":
      case "EffectBindStatement": {
        const binding = node as BindingDeclaration | EffectBindStatement;
        visit(
          binding.kind === "BindingDeclaration" ? binding.init : binding.effect,
          scope,
        );
        for (const name of collectBindingNames(binding.id))
          scope.set(
            name,
            binding.kind === "BindingDeclaration" &&
              binding.id.kind === "Identifier"
              ? binding.typeAnnotation
              : undefined,
          );
        return;
      }
    }

    if (n.kind === "MatchExpression" && !n.isCatch) {
      const expr = node as MatchExpression;
      matchExprs.push(expr);
      const scrutinee = expr.scrutinee;
      const receiver =
        scrutinee?.kind === "Identifier"
          ? scrutinee
          : scrutinee?.kind === "MemberExpression" &&
              scrutinee.object.kind === "Identifier"
            ? scrutinee.object
            : undefined;
      if (receiver) {
        let type = scope.get(receiver.name);
        if (type) {
          if (
            scrutinee?.kind === "MemberExpression" &&
            type.kind === "RecordTypeNode"
          ) {
            type = type.fields.find(
              (field) => field.name.name === scrutinee.property.name,
            )?.typeAnnotation;
          } else if (
            scrutinee?.kind === "MemberExpression" &&
            type.kind === "TypeReferenceNode"
          ) {
            const field = recordSchemas
              .get(type.name.name)
              ?.fields.find(
                (field) => field.name.name === scrutinee.property.name,
              );
            type =
              field &&
              (nullishRefinementType(
                field.typeAnnotation,
                field.refinement,
                program.body,
              ) ??
                field.typeAnnotation);
          } else if (scrutinee?.kind === "MemberExpression") {
            type = undefined;
          }
          const name = getTypeName(type);
          if (name) matchTypes.set(expr, name);
          if (name && (name === "JSNullish" || nullishAliases.has(name)))
            nullishMatches.add(expr);
        }
      }
    }

    for (const key of Object.keys(n)) {
      if (key === "span") continue;
      visit(n[key], scope);
    }
  };

  visit(program, new Map());

  const doc = createTextDocument(source, uri);
  const actions: CodeAction[] = [];

  for (const matchExpr of matchExprs) {
    const mStartLine = matchExpr.span.start.line - 1;
    const mEndLine = matchExpr.span.end.line - 1;

    // Check if requested range overlaps with this match expression
    if (range.start.line > mEndLine || range.end.line < mStartLine) {
      continue;
    }

    // Check if wildcard arm is already present
    const hasWildcard = matchExpr.arms.some(
      (arm) =>
        !arm.guard &&
        (arm.pattern.kind === "WildcardPattern" ||
          (nullishMatches.has(matchExpr) &&
            arm.pattern.kind === "VariablePattern")),
    );
    if (hasWildcard) continue;

    // Collect variants already handled
    const handledVariants = new Set<string>();
    for (const arm of matchExpr.arms) {
      for (const name of extractPatternNames(arm.pattern)) {
        handledVariants.add(name);
      }
    }

    const annotated = matchTypes.get(matchExpr);
    let targetSchema =
      annotated && schemas.has(annotated) ? annotated : undefined;
    if (!targetSchema) {
      for (const variant of handledVariants) {
        targetSchema = variantToSchema.get(variant);
        if (targetSchema) break;
      }
    }

    let missing: VariantInfo[];
    if (nullishMatches.has(matchExpr)) {
      let success = false;
      let nullValue = false;
      let undefinedValue = false;
      const markNullishPattern = (pattern: Pattern): void => {
        if (pattern.kind === "OrPattern") {
          for (const sub of pattern.patterns) markNullishPattern(sub);
          return;
        }
        if (pattern.kind !== "ConstructorPattern") return;
        if (
          pattern.constructorName.name === "Some" &&
          pattern.args.length === 1 &&
          (pattern.args[0].kind === "VariablePattern" ||
            pattern.args[0].kind === "WildcardPattern")
        )
          success = true;
        if (
          pattern.constructorName.name === "None" &&
          pattern.args.length === 0
        ) {
          nullValue = undefinedValue = true;
          return;
        }
        if (
          pattern.constructorName.name !== "None" ||
          pattern.args.length !== 1
        )
          return;
        const failure = pattern.args[0];
        if (
          failure.kind === "VariablePattern" ||
          failure.kind === "WildcardPattern"
        ) {
          nullValue = true;
          undefinedValue = true;
        } else if (
          failure.kind === "ConstructorPattern" &&
          failure.args.length === 0
        ) {
          if (failure.constructorName.name === "Null") nullValue = true;
          if (failure.constructorName.name === "Undefined")
            undefinedValue = true;
        }
      };
      for (const arm of matchExpr.arms) {
        if (!arm.guard) markNullishPattern(arm.pattern);
      }

      missing = [
        ...(!success ? [{ name: "Some", fields: ["value"] }] : []),
        ...(!nullValue ? [{ name: "None(Null)", fields: [] }] : []),
        ...(!undefinedValue ? [{ name: "None(Undefined)", fields: [] }] : []),
      ];
    } else {
      if (!targetSchema || !schemas.has(targetSchema)) continue;
      const allVariants = schemas.get(targetSchema)!;
      missing = allVariants.filter((v) => !handledVariants.has(v.name));
    }

    if (missing.length === 0) continue;

    // Calculate arm indentation
    const matchLine = lineTextAt(doc, mStartLine) ?? "";
    const matchIndent = matchLine.match(/^\s*/)?.[0] || "";
    let armIndent = matchIndent + "  ";

    if (matchExpr.arms.length > 0) {
      const firstArmLine =
        lineTextAt(doc, matchExpr.arms[0].span.start.line - 1) ?? "";
      const existingArmIndent = firstArmLine.match(/^\s*/)?.[0];
      if (existingArmIndent) armIndent = existingArmIndent;
    }

    const newArmsText = missing
      .map((v) => {
        const fieldsStr = v.fields.length > 0 ? `(${v.fields.join(", ")})` : "";
        return `${armIndent}| ${v.name}${fieldsStr} => ???`;
      })
      .join("\n");

    const endLine =
      (matchExpr.arms.length > 0
        ? matchExpr.arms[matchExpr.arms.length - 1].span.end.line
        : matchExpr.span.start.line) - 1;
    const endCol = lineLengthAt(doc, endLine) ?? 0;
    actions.push({
      title: `Fill missing match arms (${missing.map((v) => v.name).join(", ")})`,
      kind: CodeActionKind.QuickFix,
      isPreferred: true,
      edit: {
        changes: {
          [uri]: [
            {
              range: {
                start: { line: endLine, character: endCol },
                end: { line: endLine, character: endCol },
              },
              newText: "\n" + newArmsText,
            },
          ],
        },
      },
    });
  }

  return actions;
}
