import { EFFECT_BUILTIN_MODULES } from "../effect-modules.js";
import type {
  Expression,
  StringLiteral,
  TaggedTemplateExpression,
  TemplateLiteral,
} from "../ast/types.js";
import { StaticSchemaError } from "../errors.js";
import { NATIVE_CONSTRUCTOR_NAMES } from "./catalogs.js";
import { emitCallExpression } from "./calls.js";
import type { ExpressionTools } from "./context.js";
import type { Emitter } from "./emitter.js";
import { emitFunctionExpression } from "./functions.js";
import { emitSchemaExpression } from "./schemas.js";
import { emitBinaryExpression, emitUnaryExpression } from "./operators.js";
import { emitPipelineExpression } from "./pipelines.js";

function emitInterpolatedExpression(ctx: Emitter, expr: Expression): string {
  const emitted = ctx.emitExpression(expr);
  return ctx.options.markStringConversions
    ? `__funkscriptStringOperand(${expr.span.start.offset}, "interpolation", ${emitted})`
    : emitted;
}

export function emitStringLiteral(ctx: Emitter, lit: StringLiteral): string {
  const firstPart = lit.parts[0];
  if (lit.parts.length === 1 && firstPart?.kind === "StringRawPart") {
    return JSON.stringify(firstPart.value);
  }
  const template = lit.parts
    .map((p) => {
      if (p.kind === "StringRawPart")
        return p.value
          .replace(/\\/g, "\\\\")
          .replace(/`/g, "\\`")
          .replace(/\${/g, "\\${")
          .replace(/\r/g, "\\r");
      return `\${${emitInterpolatedExpression(ctx, p.expression)}}`;
    })
    .join("");
  return `\`${template}\``;
}

function emitTemplateLiteral(
  ctx: Emitter,
  lit: TemplateLiteral,
  markStrings = true,
): string {
  const template = lit.parts
    .map((p) => {
      if (p.kind === "StringRawPart")
        return p.value.replace(/`/g, "\\`").replace(/\${/g, "\\${");
      const expression = markStrings
        ? emitInterpolatedExpression(ctx, p.expression)
        : ctx.emitExpression(p.expression);
      return `\${${expression}}`;
    })
    .join("");
  return `\`${template}\``;
}

function emitTaggedTemplateExpression(
  ctx: Emitter,
  expr: TaggedTemplateExpression,
): string {
  const tag = ctx.emitExpression(expr.tag);
  let typeArgs = "";
  if (expr.typeArguments && expr.typeArguments.length > 0) {
    typeArgs =
      "<" + expr.typeArguments.map((t) => ctx.emitTypeNode(t)).join(", ") + ">";
  }
  return `${tag}${typeArgs}${emitTemplateLiteral(ctx, expr.template, false)}`;
}

/** Emit a FunkScript Expression AST node as TypeScript/TSX. */
export function emitExpressionNode(
  ctx: Emitter,
  tools: ExpressionTools,
  expr: Expression,
): string {
  const state = tools.state();
  switch (expr.kind) {
    case "NumberLiteral":
      return expr.raw;
    case "StringLiteral":
      return emitStringLiteral(ctx, expr);
    case "TemplateLiteral":
      return emitTemplateLiteral(ctx, expr);
    case "TaggedTemplateExpression":
      return emitTaggedTemplateExpression(ctx, expr);
    case "RegexLiteral": {
      // TypeScript rejects the v flag on literals at our ES2022 target.
      // Keep Unicode set semantics on runtimes that support them.
      const end = expr.raw.lastIndexOf("/");
      const flags = expr.raw.slice(end + 1);
      if (flags.includes("v")) {
        const pattern = expr.raw.slice(1, end);
        return `new globalThis.RegExp(${JSON.stringify(pattern)}, ${JSON.stringify(flags)})`;
      }
      return expr.raw;
    }
    case "BooleanLiteral":
      return expr.value ? "true" : "false";
    case "Identifier":
    case "UpperIdentifier":
      if (
        ctx.facts.staticSchemas.has(expr.name) &&
        !ctx.recordContracts.has(expr.name) &&
        !ctx.bindings.has(expr.name) &&
        !ctx.parameterScopes.some((scope) => scope.has(expr.name)) &&
        !ctx.localBindingScopes.some((scope) => scope.has(expr.name))
      )
        throw new StaticSchemaError(
          `'${expr.name}' is a type-only declaration with no runtime schema. Use a schema with a decoder to validate data.`,
          expr.span,
        );
      if (ctx.recordContracts.has(expr.name))
        throw new StaticSchemaError(
          `${expr.name} is a compile-time record contract, not a runtime schema. Validate data separately and use an explicit checked callback boundary for foreign functions.`,
          expr.span,
        );
      if (expr.name === "Void") return "undefined";
      if (
        expr.name === "None" &&
        !ctx.isUserBinding("None", expr.span.start.offset)
      ) {
        return `${ctx.requireOption(expr.span.start.offset)}.none()`;
      }
      if (
        expr.name === "Some" &&
        !ctx.isUserBinding("Some", expr.span.start.offset)
      ) {
        return `${ctx.requireOption(expr.span.start.offset)}.some`;
      }
      if (
        expr.name === "dbg" &&
        !ctx.isUserBinding("dbg", expr.span.start.offset)
      ) {
        return ctx.emitDbg();
      }
      if (
        EFFECT_BUILTIN_MODULES.has(expr.name) &&
        !NATIVE_CONSTRUCTOR_NAMES.has(expr.name) &&
        !ctx.isUserBinding(expr.name, expr.span.start.offset)
      ) {
        ctx.effectImports.add(expr.name);
      }
      if (!state.suppressRecordDefaults) {
        const fields = ctx.recordFields(expr.name);
        if (fields) {
          const defaults = [...fields.entries()].filter(
            ([_, info]) => info.defaultBinding,
          );
          if (defaults.length > 0) {
            return `({ ...${ctx.emitIdentifier(expr)}, ${defaults.map(([key, info]) => `${key}: ${info.defaultBinding}`).join(", ")} })`;
          }
        }
      }
      return ctx.emitIdentifier(expr);
    case "Placeholder":
      return state.currentPlaceholderParam ?? "__placeholder";
    case "TypedHole":
      return `(() => { throw new Error("Typed hole reached: ${expr.label || "???"}"); })()`;
    case "PipelineExpression":
      return emitPipelineExpression(ctx, tools, expr);
    case "BinaryExpression":
      return emitBinaryExpression(ctx, tools, expr);
    case "UnaryExpression":
      return emitUnaryExpression(ctx, expr);
    case "CallExpression":
      return emitCallExpression(ctx, tools, expr);
    case "ServiceLayerExpression": {
      if (expr.service.kind === "UpperIdentifier") {
        const service = ctx.facts.services.get(expr.service.name);
        const record =
          expr.implementation.kind === "EffectBlockExpression"
            ? expr.implementation.finalExpression
            : expr.implementation;
        if (service && record.kind === "RecordExpression")
          ctx.trackServiceParameters(service, record);
      }
      const layer = ctx.serviceLayerName();
      const method =
        expr.implementation.kind === "RecordExpression" ? "succeed" : "effect";
      return `${layer}.${method}(${ctx.emitExpression(expr.service)}, ${ctx.emitExpression(expr.implementation)})`;
    }
    case "MemberExpression":
    case "IndexExpression":
      return ctx.emitPropertyAccess(expr);
    case "RecordExpression":
      return ctx.emitRecordExpression(expr);
    case "ArrayExpression":
      return `[${expr.elements.map((e) => ctx.emitExpression(e)).join(", ")}]`;
    case "FunctionExpression":
      return emitFunctionExpression(ctx, tools, expr);
    case "MutBlockExpression":
      return `${ctx.requireMutative()}(${ctx.emitMutativeRecipe(expr)})`;
    case "MatchExpression":
      return ctx.emitMatchExpression(expr);
    case "EffectBlockExpression":
      return ctx.emitEffectBlockExpression(expr);
    case "ParBlockExpression":
      return ctx.emitParBlockExpression(expr);
    case "SchemaExpression":
      return emitSchemaExpression(ctx, expr);
    case "JSXElement":
      return ctx.emitJsxElement(expr);
    case "JSXSelfClosingElement":
      return ctx.emitJsxSelfClosingElement(expr);
    case "JsExpression":
      return ctx.emitJsExpression(expr);
    case "TsEscapeExpression":
      return expr.code;
    case "SpreadElement":
      return `...${ctx.emitExpression(expr.argument)}`;
  }
}
