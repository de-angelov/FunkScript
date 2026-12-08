import type { Expression, TypeNode } from "../ast/types.js";
import type { SchemaEmitterContext } from "./schema-context.js";

export function flattenPipelineStages(expr: Expression): Expression[] {
  if (expr.kind === "PipelineExpression") {
    return [
      ...flattenPipelineStages(expr.left),
      ...flattenPipelineStages(expr.right),
    ];
  }
  return [expr];
}

export function extractBrandNames(stages: Expression[]): string[] {
  const brands: string[] = [];
  for (const stage of stages) {
    const b = getBrandNameFromStage(stage);
    if (b) brands.push(b);
  }
  return brands;
}

function getBrandNameFromStage(stage: Expression): string | null {
  if (stage.kind !== "CallExpression") return null;
  const callee = stage.callee;
  let isBrand = false;
  if (
    (callee.kind === "UpperIdentifier" || callee.kind === "Identifier") &&
    callee.name === "Brand"
  ) {
    isBrand = true;
  } else if (
    callee.kind === "MemberExpression" &&
    (callee.object.kind === "Identifier" ||
      callee.object.kind === "UpperIdentifier") &&
    (callee.object.name === "Schema" || callee.object.name === "Brand") &&
    callee.property.name === "brand"
  ) {
    isBrand = true;
  }
  if (!isBrand || stage.args.length === 0) return null;
  const first = stage.args[0];
  if (first.kind === "StringLiteral") {
    return first.parts
      .map((p) => (p.kind === "StringRawPart" ? p.value : ""))
      .join("");
  }
  return null;
}

function emitRefinementExpression(
  ctx: SchemaEmitterContext,
  expr: Expression,
): string {
  if (expr.kind === "Identifier" || expr.kind === "UpperIdentifier") {
    const name = expr.name;
    if (!ctx.bindings.has(name) && !ctx.userImportBindings.has(name)) {
      ctx.addEffectImport("Schema");
      return `Schema.${name}`;
    }
    return name;
  }
  if (expr.kind === "CallExpression") {
    const args = expr.args
      .map((arg) => emitRefinementExpression(ctx, arg))
      .join(", ");
    if (
      expr.callee.kind === "Identifier" ||
      expr.callee.kind === "UpperIdentifier"
    ) {
      const name = expr.callee.name;
      if (!ctx.bindings.has(name) && !ctx.userImportBindings.has(name)) {
        ctx.addEffectImport("Schema");
        return `Schema.${name}(${args})`;
      }
      return `${name}(${args})`;
    }
    if (expr.callee.kind === "MemberExpression") {
      return `${ctx.emitExpression(expr.callee)}(${args})`;
    }
    return ctx.emitExpression(expr);
  }
  if (expr.kind === "PipelineExpression") {
    ctx.addEffectImport("pipe");
    const stages = flattenPipelineStages(expr);
    return `pipe(${stages
      .map((stage) => emitRefinementStage(ctx, stage))
      .join(", ")})`;
  }
  return ctx.emitExpression(expr);
}

export function emitRefinementStage(
  ctx: SchemaEmitterContext,
  stage: Expression,
): string {
  const brandName = getBrandNameFromStage(stage);
  if (brandName !== null) {
    ctx.addEffectImport("Schema");
    return `Schema.brand(${JSON.stringify(brandName)})`;
  }
  return emitRefinementExpression(ctx, stage);
}

/** Emits an opaque Schema.Codec cast for unresolved external TypeScript types. */
export function emitUnknownSchemaCast(
  ctx: SchemaEmitterContext,
  typeNode: TypeNode,
): string {
  ctx.addEffectImport("Schema");
  return `(Schema.Unknown as unknown as Schema.Codec<${ctx.emitTypeNode(typeNode)}>)`;
}

export function extractOptionInnerType(
  typeNode: TypeNode,
): TypeNode | undefined {
  if (
    typeNode.kind === "TypeReferenceNode" &&
    typeNode.name.name === "Option" &&
    typeNode.typeArgs?.length === 1
  ) {
    return typeNode.typeArgs[0];
  }
  return undefined;
}
