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

const fieldTransforms = new Set([
  "pick",
  "omit",
  "map",
  "mapPick",
  "mapOmit",
  "assign",
]);
const fieldWrappers = new Set([
  "NullOr",
  "NullishOr",
  "UndefinedOr",
  "optionalKey",
  "requiredKey",
  "optional",
  "required",
]);

function isUnbound(ctx: SchemaEmitterContext, name: string): boolean {
  return !ctx.bindings.has(name) && !ctx.userImportBindings.has(name);
}

function emitFieldTransform(
  ctx: SchemaEmitterContext,
  expr: Expression,
): string {
  if (expr.kind !== "CallExpression") return ctx.emitExpression(expr);
  const { callee } = expr;
  let transform: string;
  if (
    callee.kind === "Identifier" &&
    fieldTransforms.has(callee.name) &&
    isUnbound(ctx, callee.name)
  ) {
    ctx.addEffectImport("Struct");
    transform = `Struct.${callee.name}`;
  } else if (
    callee.kind === "MemberExpression" &&
    callee.object.kind === "UpperIdentifier" &&
    callee.object.name === "Struct"
  ) {
    transform = ctx.emitExpression(callee);
  } else {
    return ctx.emitExpression(expr);
  }
  const args = expr.args.map((arg) => {
    if (
      (arg.kind === "Identifier" || arg.kind === "UpperIdentifier") &&
      fieldWrappers.has(arg.name) &&
      isUnbound(ctx, arg.name)
    ) {
      ctx.addEffectImport("Schema");
      return `Schema.${arg.name}`;
    }
    return ctx.emitExpression(arg);
  });
  return `${transform}(${args.join(", ")})`;
}

export function isMapFieldsStage(
  ctx: SchemaEmitterContext,
  stage: Expression,
): boolean {
  if (stage.kind !== "CallExpression" || stage.callee.kind !== "Identifier") {
    return false;
  }
  const { name } = stage.callee;
  if (!isUnbound(ctx, name)) return false;
  if (name === "mapFields") return true;
  if (stage.args.length !== 1) return false;
  const [arg] = stage.args;
  return (
    name === "pick" ||
    name === "omit" ||
    (name === "map" &&
      (((arg.kind === "Identifier" || arg.kind === "UpperIdentifier") &&
        (fieldWrappers.has(arg.name) || arg.name === "JSNullish") &&
        isUnbound(ctx, arg.name)) ||
        (arg.kind === "MemberExpression" &&
          arg.object.kind === "UpperIdentifier" &&
          arg.object.name === "Schema" &&
          fieldWrappers.has(arg.property.name))))
  );
}

/** mapFields is a struct method. Keep ordinary stages grouped in schema.pipe(). */
export function emitSchemaPipeline(
  ctx: SchemaEmitterContext,
  base: string,
  stages: Expression[],
): string {
  let schema = base;
  const pending: string[] = [];
  function flush() {
    if (pending.length) schema += `.pipe(${pending.join(", ")})`;
    pending.length = 0;
  }
  for (const stage of stages) {
    if (stage.kind === "CallExpression" && isMapFieldsStage(ctx, stage)) {
      flush();
      if (
        stage.callee.kind === "Identifier" &&
        stage.callee.name !== "mapFields"
      ) {
        const [wrapper] = stage.args;
        if (
          stage.callee.name === "map" &&
          wrapper.kind === "UpperIdentifier" &&
          wrapper.name === "JSNullish"
        ) {
          ctx.addEffectImport("Struct");
          ctx.addEffectImport("Schema");
          schema +=
            ".mapFields(Struct.map(Schema.NullishOr)).mapFields(Struct.map(Schema.optionalKey))";
          continue;
        }
        schema += `.mapFields(${emitFieldTransform(ctx, stage)})`;
        continue;
      }
      const args = stage.args.map((arg, index) =>
        index === 0 ? emitFieldTransform(ctx, arg) : ctx.emitExpression(arg),
      );
      schema += `.mapFields(${args.join(", ")})`;
    } else {
      pending.push(emitRefinementStage(ctx, stage));
    }
  }
  flush();
  return schema;
}

function emitRefinementExpression(
  ctx: SchemaEmitterContext,
  expr: Expression,
): string {
  if (expr.kind === "Identifier" || expr.kind === "UpperIdentifier") {
    const name = expr.name;
    if (isUnbound(ctx, name)) {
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
      if (isUnbound(ctx, name)) {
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

function emitRefinementStage(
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
