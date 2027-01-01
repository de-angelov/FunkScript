import {
  type CodeAction,
  CodeActionKind,
  type CompletionItem,
  CompletionItemKind,
  type Position,
  type Range,
} from "vscode-languageserver/node";
import { collectBindingNames } from "../ast/bindings.js";
import { flattenPattern, isCatchAllBranch } from "../ast/patterns.js";
import type {
  BindingDeclaration,
  EffectBindStatement,
  Expression,
  FunctionExpression,
  MatchArm,
  MatchExpression,
  PipelineExpression,
  Program,
  RecordSchema,
  TypeNode,
} from "../ast/types.js";
import { collectImportedSymbols } from "./completion-text.js";
import type { IndexedDocument } from "./completion-types.js";
import {
  getParsedDocument,
  type ParsedDocumentCache,
} from "./parsed-documents.js";
import {
  createTextDocument,
  lineLengthAt,
  lineTextAt,
} from "./text-document.js";

interface CatchErrorInfo {
  readonly name: string;
  readonly hasPayload: boolean;
}

interface CatchContext {
  readonly expr: MatchExpression;
  readonly expectedErrors: CatchErrorInfo[];
  readonly handledTags: Set<string>;
  readonly hasCatchAll: boolean;
}

interface CatchModuleInfo {
  readonly errors: Map<string, CatchErrorInfo>;
  readonly errorUnions: Map<string, string[]>;
  readonly tagToUnion: Map<string, string>;
  readonly recordSchemas: Map<string, RecordSchema>;
  readonly serviceMethods: Map<string, Map<string, TypeNode>>;
  readonly contexts: CatchContext[];
}

const IGNORED_ERROR_TYPES = new Set([
  "Never",
  "never",
  "Unknown",
  "unknown",
  "Any",
  "any",
  "Void",
  "void",
  "String",
  "Number",
  "Boolean",
]);

function unwrapType(type: TypeNode | undefined): TypeNode | undefined {
  let current = type;
  while (current?.kind === "ParenthesizedTypeNode") {
    current = current.typeNode;
  }
  return current;
}

function extractEffectErrorType(
  type: TypeNode | undefined,
): TypeNode | undefined {
  const unwrapped = unwrapType(type);
  if (!unwrapped) return undefined;
  if (unwrapped.kind === "EffectTypeNode") return unwrapped.error;
  if (
    unwrapped.kind === "TypeReferenceNode" &&
    unwrapped.name.name === "Effect" &&
    unwrapped.typeArgs &&
    unwrapped.typeArgs.length >= 2
  ) {
    return unwrapped.typeArgs[1];
  }
  return undefined;
}

function expandErrorTypeNames(
  type: TypeNode | undefined,
  errorUnions: ReadonlyMap<string, string[]>,
  seen = new Set<string>(),
): string[] {
  const unwrapped = unwrapType(type);
  if (!unwrapped) return [];
  if (unwrapped.kind === "UnionTypeNode") {
    return unwrapped.types.flatMap((member) =>
      expandErrorTypeNames(member, errorUnions, seen),
    );
  }
  if (unwrapped.kind === "TypeReferenceNode") {
    const name = unwrapped.name.name;
    if (IGNORED_ERROR_TYPES.has(name) || seen.has(name)) return [];
    seen.add(name);
    const unionMembers = errorUnions.get(name);
    if (unionMembers) {
      const expanded: string[] = [];
      for (const member of unionMembers) {
        if (errorUnions.has(member)) {
          expanded.push(
            ...expandErrorTypeNames(
              {
                kind: "TypeReferenceNode",
                name: {
                  kind: "UpperIdentifier",
                  name: member,
                  span: unwrapped.span,
                },
                span: unwrapped.span,
              },
              errorUnions,
              seen,
            ),
          );
        } else if (!IGNORED_ERROR_TYPES.has(member)) {
          expanded.push(member);
        }
      }
      return expanded;
    }
    return [name];
  }
  return [];
}

function resolveExpressionType(
  expr: Expression | undefined,
  scope: ReadonlyMap<string, TypeNode | undefined>,
  recordSchemas: ReadonlyMap<string, RecordSchema>,
  serviceMethods: ReadonlyMap<string, ReadonlyMap<string, TypeNode>>,
): TypeNode | undefined {
  if (!expr) return undefined;
  if (expr.kind === "Identifier") return scope.get(expr.name);
  if (expr.kind === "MemberExpression") {
    const objType = resolveExpressionType(
      expr.object,
      scope,
      recordSchemas,
      serviceMethods,
    );
    const unwrapped = unwrapType(objType);
    if (unwrapped?.kind === "RecordTypeNode") {
      return unwrapped.fields.find(
        (field) => field.name.name === expr.property.name,
      )?.typeAnnotation;
    }
    if (unwrapped?.kind === "TypeReferenceNode") {
      return recordSchemas
        .get(unwrapped.name.name)
        ?.fields.find((field) => field.name.name === expr.property.name)
        ?.typeAnnotation;
    }
    return undefined;
  }
  if (expr.kind === "CallExpression") {
    let calleeType: TypeNode | undefined;
    if (
      expr.callee.kind === "MemberExpression" &&
      (expr.callee.object.kind === "UpperIdentifier" ||
        expr.callee.object.kind === "Identifier")
    ) {
      calleeType = serviceMethods
        .get(expr.callee.object.name)
        ?.get(expr.callee.property.name);
    }
    if (!calleeType) {
      calleeType = resolveExpressionType(
        expr.callee,
        scope,
        recordSchemas,
        serviceMethods,
      );
    }
    const unwrapped = unwrapType(calleeType);
    if (unwrapped?.kind === "FunctionTypeNode") return unwrapped.returnType;
    return unwrapped;
  }
  if (expr.kind === "PipelineExpression") {
    return resolveExpressionType(
      expr.left,
      scope,
      recordSchemas,
      serviceMethods,
    );
  }
  return undefined;
}

function collectCatchModuleInfo(
  program: Program,
  ignoreSyntheticCatchAllLine?: number,
): CatchModuleInfo {
  const errors = new Map<string, CatchErrorInfo>();
  const errorUnions = new Map<string, string[]>();
  const tagToUnion = new Map<string, string>();
  const recordSchemas = new Map<string, RecordSchema>();
  const serviceMethods = new Map<string, Map<string, TypeNode>>();
  const topScope = new Map<string, TypeNode | undefined>();

  for (const entry of program.body) {
    const decl = entry.kind === "ExportDeclaration" ? entry.declaration : entry;
    if (decl.kind === "ErrorDeclaration") {
      errors.set(decl.id.name, {
        name: decl.id.name,
        hasPayload: decl.fields.length > 0 || Boolean(decl.payload),
      });
    } else if (decl.kind === "SchemaDeclaration") {
      if (decl.body.kind === "RecordSchema") {
        recordSchemas.set(decl.id.name, decl.body);
      } else if (decl.body.kind === "StructuralUnionSchema") {
        const members = decl.body.members
          .map((m) =>
            m.kind === "TypeReferenceNode" ? m.name.name : undefined,
          )
          .filter((name): name is string => Boolean(name));
        if (members.length > 0) {
          errorUnions.set(decl.id.name, members);
          for (const member of members) {
            if (!tagToUnion.has(member)) tagToUnion.set(member, decl.id.name);
          }
        }
      } else if (
        decl.body.kind === "TaggedUnionSchema" &&
        decl.body.variants.every((variant) => variant.fields.length === 0)
      ) {
        const members = decl.body.variants.map((variant) => variant.name.name);
        if (members.length > 0) {
          errorUnions.set(decl.id.name, members);
          for (const member of members) {
            if (!tagToUnion.has(member)) tagToUnion.set(member, decl.id.name);
          }
        }
      } else if (decl.body.kind === "TypeSignatureSchema") {
        const sig = unwrapType(decl.body.signature);
        if (sig?.kind === "UnionTypeNode") {
          const members = sig.types
            .map((m) =>
              m.kind === "TypeReferenceNode" ? m.name.name : undefined,
            )
            .filter((name): name is string => Boolean(name));
          if (members.length > 0) {
            errorUnions.set(decl.id.name, members);
            for (const member of members) {
              if (!tagToUnion.has(member)) tagToUnion.set(member, decl.id.name);
            }
          }
        }
      }
    } else if (decl.kind === "ServiceDeclaration") {
      const members = new Map<string, TypeNode>();
      for (const member of decl.members) {
        if (member.typeAnnotation)
          members.set(member.name.name, member.typeAnnotation);
      }
      serviceMethods.set(decl.id.name, members);
    } else if (
      decl.kind === "BindingDeclaration" &&
      decl.id.kind === "Identifier"
    ) {
      if (decl.typeAnnotation) {
        topScope.set(decl.id.name, decl.typeAnnotation);
      } else if (
        decl.init.kind === "FunctionExpression" &&
        decl.init.returnType
      ) {
        topScope.set(decl.id.name, {
          kind: "FunctionTypeNode",
          params: [],
          returnType: decl.init.returnType,
          span: decl.init.span,
        });
      }
    }
  }

  const contexts: CatchContext[] = [];
  type Scope = Map<string, TypeNode | undefined>;

  const recordCatch = (
    expr: MatchExpression,
    scrutinee: Expression | undefined,
    scope: Scope,
  ): void => {
    const handledTags = new Set<string>();
    let hasCatchAll = false;
    for (const arm of expr.arms) {
      const isSynthetic =
        ignoreSyntheticCatchAllLine !== undefined &&
        arm.span.start.line - 1 === ignoreSyntheticCatchAllLine &&
        arm.pattern.kind === "WildcardPattern";
      if (isSynthetic) continue;
      for (const pat of flattenPattern(arm.pattern)) {
        if (isCatchAllBranch(pat)) {
          hasCatchAll = true;
        } else if (pat.kind === "ConstructorPattern") {
          handledTags.add(pat.constructorName.name);
        }
      }
    }

    const receiverType = resolveExpressionType(
      scrutinee,
      scope,
      recordSchemas,
      serviceMethods,
    );
    const errorType = extractEffectErrorType(receiverType);
    let tagNames = expandErrorTypeNames(errorType, errorUnions);

    if (tagNames.length === 0) {
      for (const tag of handledTags) {
        const unionName = tagToUnion.get(tag);
        if (unionName) {
          tagNames = expandErrorTypeNames(
            {
              kind: "TypeReferenceNode",
              name: {
                kind: "UpperIdentifier",
                name: unionName,
                span: expr.span,
              },
              span: expr.span,
            },
            errorUnions,
          );
          if (tagNames.length > 0) break;
        }
      }
    }

    const uniqueNames = [...new Set(tagNames)];
    const expectedErrors = uniqueNames.map(
      (name) => errors.get(name) ?? { name, hasPayload: true },
    );

    contexts.push({ expr, expectedErrors, handledTags, hasCatchAll });
  };

  const visit = (node: unknown, parent: Scope): void => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item, parent);
      return;
    }
    const n = node as Record<string, unknown>;
    let scope = parent;

    switch (n.kind) {
      case "FunctionExpression": {
        scope = new Map(parent);
        for (const param of (node as FunctionExpression).params) {
          for (const name of collectBindingNames(param.name)) {
            scope.set(
              name,
              param.name.kind === "Identifier"
                ? param.typeAnnotation
                : undefined,
            );
          }
        }
        break;
      }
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
        const rhs =
          binding.kind === "BindingDeclaration" ? binding.init : binding.effect;
        visit(rhs, scope);
        let inferredType: TypeNode | undefined =
          binding.kind === "BindingDeclaration" &&
          binding.id.kind === "Identifier"
            ? binding.typeAnnotation
            : undefined;
        if (
          !inferredType &&
          binding.kind === "BindingDeclaration" &&
          rhs.kind === "FunctionExpression" &&
          rhs.returnType
        ) {
          inferredType = {
            kind: "FunctionTypeNode",
            params: [],
            returnType: rhs.returnType,
            span: rhs.span,
          };
        }
        for (const name of collectBindingNames(binding.id))
          scope.set(name, inferredType);
        return;
      }
      case "PipelineExpression": {
        const pipe = node as PipelineExpression;
        visit(pipe.left, scope);
        if (pipe.right.kind === "MatchExpression" && pipe.right.isCatch) {
          recordCatch(pipe.right, pipe.left, scope);
          for (const arm of pipe.right.arms) visit(arm, scope);
          return;
        }
        visit(pipe.right, scope);
        return;
      }
      case "MatchExpression": {
        const expr = node as MatchExpression;
        if (expr.isCatch) {
          if (expr.scrutinee) visit(expr.scrutinee, scope);
          recordCatch(expr, expr.scrutinee, scope);
          for (const arm of expr.arms) visit(arm, scope);
          return;
        }
        break;
      }
    }

    for (const key of Object.keys(n)) {
      if (key === "span") continue;
      visit(n[key], scope);
    }
  };

  visit(program, new Map(topScope));

  return {
    errors,
    errorUnions,
    tagToUnion,
    recordSchemas,
    serviceMethods,
    contexts,
  };
}

function tryRecoverProgramForCatch(
  source: string,
  uri: string,
  targetLine: number,
): { program: Program; syntheticLine: number } | undefined {
  const lines = source.split("\n");
  if (targetLine < 0 || targetLine >= lines.length) return undefined;
  const line = lines[targetLine] ?? "";

  // Case 1: Cursor is on an incomplete arm line like `    | ` or `    | Off`
  const armMatch = /^(\s*)\|\s*(?:[\p{ID_Continue}_$]*)?$/u.exec(line);
  if (armMatch) {
    const copy = [...lines];
    copy[targetLine] = `${armMatch[1]}| _ => ???`;
    const program = getParsedDocument(copy.join("\n"), uri).ast;
    if (program) return { program, syntheticLine: targetLine };
    return undefined;
  }

  // Case 2: Cursor is on (or right above) an empty `|> catch` or `catch <expr>` header line
  for (const candidateLine of [targetLine, targetLine + 1]) {
    if (candidateLine < 0 || candidateLine >= lines.length) continue;
    const headerMatch = /^(\s*)(?:\|>\s*)?catch(?:\s+.*)?$/u.exec(
      lines[candidateLine] ?? "",
    );
    if (headerMatch) {
      const copy = [...lines];
      const armIndent = `${headerMatch[1]}  `;
      copy.splice(candidateLine + 1, 0, `${armIndent}| _ => ???`);
      const program = getParsedDocument(copy.join("\n"), uri).ast;
      if (program) return { program, syntheticLine: candidateLine + 1 };
    }
  }

  return undefined;
}

function formatCatchArm(armIndent: string, info: CatchErrorInfo): string {
  const binding = info.hasPayload ? "(err)" : "";
  return `${armIndent}| ${info.name}${binding} => ???`;
}

/**
 * Provides QuickFix code actions to fill missing tagged error arms in `|> catch`
 * and standalone `catch` expressions.
 */
export function findFillCatchArmsCodeActions(
  source: string,
  uri: string,
  range: Range,
  cache?: ParsedDocumentCache,
): CodeAction[] {
  if (!source || !source.includes("catch")) return [];

  let program = getParsedDocument(source, uri, cache).ast;
  let syntheticLine: number | undefined;
  if (!program) {
    const recovered = tryRecoverProgramForCatch(source, uri, range.start.line);
    if (!recovered) return [];
    program = recovered.program;
    syntheticLine = recovered.syntheticLine;
  }

  const info = collectCatchModuleInfo(program, syntheticLine);
  const doc = createTextDocument(source, uri);
  const actions: CodeAction[] = [];

  for (const ctx of info.contexts) {
    if (ctx.hasCatchAll) continue;
    const mStartLine = ctx.expr.span.start.line - 1;
    const mEndLine = ctx.expr.span.end.line - 1;
    if (range.start.line > mEndLine || range.end.line < mStartLine) continue;

    const missing = ctx.expectedErrors.filter(
      (err) => !ctx.handledTags.has(err.name),
    );
    if (missing.length === 0) continue;

    const catchLine = lineTextAt(doc, mStartLine) ?? "";
    const catchIndent = catchLine.match(/^\s*/)?.[0] ?? "";
    let armIndent = `${catchIndent}  `;

    const realArms = ctx.expr.arms.filter(
      (arm) =>
        syntheticLine === undefined ||
        arm.span.start.line - 1 !== syntheticLine,
    );
    const firstArm = realArms[0];
    if (firstArm) {
      const firstArmLine = lineTextAt(doc, firstArm.span.start.line - 1) ?? "";
      const existingIndent = firstArmLine.match(/^\s*/)?.[0];
      if (existingIndent) armIndent = existingIndent;
    }

    const newArmsText = missing
      .map((err) => formatCatchArm(armIndent, err))
      .join("\n");

    const lastArm = realArms[realArms.length - 1];
    const endLine =
      (lastArm ? lastArm.span.end.line : ctx.expr.span.start.line) - 1;
    const endCol = lineLengthAt(doc, endLine) ?? 0;

    actions.push({
      title: `Fill missing catch arms (${missing.map((e) => e.name).join(", ")})`,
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

function findEnclosingCatchHeaderLine(
  lines: readonly string[],
  cursorLine: number,
  armIndentLen: number,
): number | undefined {
  for (let i = cursorLine - 1; i >= 0; i--) {
    const text = lines[i] ?? "";
    if (!text.trim()) continue;
    const indentLen = (text.match(/^\s*/)?.[0] ?? "").length;
    if (indentLen < armIndentLen) {
      if (/(?:^|\|>)\s*catch\b/.test(text.trim())) return i;
      return undefined;
    }
    if (indentLen === armIndentLen && text.trimStart().startsWith("|")) {
      continue;
    }
  }
  return undefined;
}

/**
 * Provides focused error-tag completions when editing a `|> catch` or standalone
 * `catch` arm pattern (e.g. `| ` or `| Mis`).
 */
export function completeCatchArms(
  source: string,
  uri: string,
  position: Position,
  range: Range,
  typedPrefix: string,
  documents: IndexedDocument[],
  cache?: ParsedDocumentCache,
): CompletionItem[] | undefined {
  const lines = source.split("\n");
  const currentLine = lines[position.line] ?? "";
  const before = currentLine.slice(0, position.character);

  // Trigger only when cursor is in the pattern position right after `|` (or `| Tag | `)
  const patternMatch = /^(\s*)\|(?:[^=>]*\|)?\s*([\p{ID_Continue}_$]*)$/u.exec(
    before,
  );
  if (!patternMatch) return undefined;
  const armIndentLen = (patternMatch[1] ?? "").length;

  const headerLine = findEnclosingCatchHeaderLine(
    lines,
    position.line,
    armIndentLen,
  );
  if (headerLine === undefined) return undefined;

  let program = getParsedDocument(source, uri, cache).ast;
  let syntheticLine: number | undefined;
  if (!program) {
    const recovered = tryRecoverProgramForCatch(source, uri, position.line);
    if (recovered) {
      program = recovered.program;
      syntheticLine = recovered.syntheticLine;
    }
  }

  const info = program
    ? collectCatchModuleInfo(program, syntheticLine)
    : undefined;
  const catchCtx = info?.contexts.find((ctx) => {
    const startLine = ctx.expr.span.start.line - 1;
    const endLine = ctx.expr.span.end.line - 1;
    return (
      startLine === headerLine ||
      (position.line >= startLine && position.line <= endLine)
    );
  });

  const handled = catchCtx?.handledTags ?? new Set<string>();
  const candidates = new Map<string, CatchErrorInfo>();

  if (catchCtx && catchCtx.expectedErrors.length > 0) {
    for (const err of catchCtx.expectedErrors) {
      if (!handled.has(err.name)) candidates.set(err.name, err);
    }
  } else {
    // Fallback: offer local and imported `error` declarations not yet handled
    if (info) {
      for (const err of info.errors.values()) {
        if (!handled.has(err.name)) candidates.set(err.name, err);
      }
    }
    for (const [localName, imported] of collectImportedSymbols(
      source,
      uri,
      documents,
    )) {
      if (handled.has(localName) || candidates.has(localName)) continue;
      const importedAst = getParsedDocument(
        imported.doc.text,
        imported.doc.uri,
        cache,
      ).ast;
      if (!importedAst) continue;
      for (const entry of importedAst.body) {
        const decl =
          entry.kind === "ExportDeclaration" ? entry.declaration : entry;
        if (
          decl.kind === "ErrorDeclaration" &&
          decl.id.name === imported.exportedName
        ) {
          candidates.set(localName, {
            name: localName,
            hasPayload: decl.fields.length > 0 || Boolean(decl.payload),
          });
        }
      }
    }
  }

  const items: CompletionItem[] = [];
  const lowerPrefix = typedPrefix.toLowerCase();

  for (const err of candidates.values()) {
    if (lowerPrefix && !err.name.toLowerCase().startsWith(lowerPrefix)) {
      continue;
    }
    const label = err.name;
    const detail =
      catchCtx && catchCtx.expectedErrors.length > 0
        ? `Unhandled catch error tag${err.hasPayload ? ` — ${err.name}(err)` : ""}`
        : `Error tag${err.hasPayload ? ` — ${err.name}(err)` : ""}`;
    items.push({
      label,
      kind: CompletionItemKind.Constructor,
      detail,
      documentation: err.hasPayload
        ? `Catch error \`${err.name}\` (e.g. \`| ${err.name}(err) => ...\`).`
        : `Catch error \`${err.name}\` (e.g. \`| ${err.name} => ...\`).`,
      textEdit: { range, newText: label },
      sortText: `0-${label.toLowerCase()}`,
    });
  }

  if (!catchCtx?.hasCatchAll && (!lowerPrefix || "_".startsWith(lowerPrefix))) {
    items.push({
      label: "_",
      kind: CompletionItemKind.Keyword,
      detail: "Catch-all arm — handle remaining errors",
      documentation:
        "Matches any remaining recoverable error on the Effect error channel (must be the last catch arm).",
      textEdit: { range, newText: "_" },
      sortText: "1-_",
    });
  }

  return items.sort((a, b) =>
    (a.sortText ?? a.label).localeCompare(b.sortText ?? b.label),
  );
}
