import { collectBindingNames } from "../ast/bindings.js";
import { nullishRefinementType } from "../ast/fields.js";
import type {
  BindingDeclaration,
  EffectBindStatement,
  FunctionExpression,
  MatchArm,
  MatchExpression,
  Program,
  RecordSchema,
  TypeNode,
} from "../ast/types.js";
export interface VariantInfo {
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

export function collectMatchScopes(program: Program) {
  // Collect all declared tagged union schemas in the module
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

  // Find MatchExpressions in the AST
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

  return { matchExprs, matchTypes, schemas, variantToSchema, nullishMatches };
}
export type MatchScopes = ReturnType<typeof collectMatchScopes>;
