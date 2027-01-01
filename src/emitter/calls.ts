import { EFFECT_BUILTIN_MODULES } from "../effect-modules.js";
import { tailArguments } from "./tailrec.js";
import {
  type CallExpression,
  type Expression,
  type Identifier,
} from "../ast/types.js";
import { FunkScriptError } from "../errors.js";
import {
  AUTO_NEW_CONSTRUCTORS,
  BANNED_INSTANCE_METHODS,
  BANNED_OBJECT_STATIC_METHODS,
  EFFECT_MODULE_NAMES,
} from "./catalogs.js";
import { ES_TOOLKIT_METHODS } from "../semantic/pipeline-resolution.js";
import { isEffectModule } from "./catalogs.js";
import type { Emitter } from "./emitter.js";
import type { ExpressionTools } from "./context.js";
type Context = Pick<
  Emitter,
  | "activeDraftParams"
  | "bindingTable"
  | "emitExpression"
  | "facts"
  | "freshName"
  | "isUserBinding"
  | "localBindingScopes"
  | "options"
  | "parameterScopes"
>;

const CONTEXT_SERVICE_STATICS = new Set([
  "of",
  "context",
  "use",
  "useSync",
  "asEffect",
  "pipe",
]);

function isDirectServiceAccessor(
  ctx: Context,
  obj: Expression,
  prop: string,
): boolean {
  if (obj.kind !== "UpperIdentifier" && obj.kind !== "Identifier") return false;
  if (CONTEXT_SERVICE_STATICS.has(prop)) return false;
  const name = obj.name;
  if (ctx.bindingTable) {
    const sym = ctx.bindingTable.resolveAt(obj.span.start.offset);
    if (sym?.kind === "service") {
      const decl = ctx.facts.services.get(name);
      return Boolean(
        decl &&
        !decl.typeParams?.length &&
        decl.members.some((member) => member.name.name === prop),
      );
    }
    if (sym?.kind === "import") {
      return Boolean(ctx.facts.importedServices.get(name)?.has(prop));
    }
    return false;
  }
  if (
    ctx.parameterScopes.some((scope) => scope.has(name)) ||
    ctx.localBindingScopes.some((scope) => scope.has(name))
  ) {
    return false;
  }
  const local = ctx.facts.services.get(name);
  if (local) {
    return (
      !local.typeParams?.length &&
      local.members.some((member) => member.name.name === prop)
    );
  }
  return Boolean(ctx.facts.importedServices.get(name)?.has(prop));
}
type Tools = Pick<
  ExpressionTools,
  | "checkRepeatedDecode"
  | "effectImports"
  | "emitCodecCall"
  | "emitDbg"
  | "emitFromNullish"
  | "emitTryArgument"
  | "esToolkitImports"
  | "isTargetNativeCategory"
  | "requireOptionTry"
  | "state"
  | "withEmitContext"
>;
function getRootCalleeName(node: Expression): string | null {
  if (node.kind === "Identifier" || node.kind === "UpperIdentifier") {
    return node.name;
  }
  if (node.kind === "MemberExpression") {
    return getRootCalleeName(node.object);
  }
  if (node.kind === "CallExpression") {
    return getRootCalleeName(node.callee);
  }
  return null;
}

export function emitCallExpression(
  ctx: Context,
  tools: Tools,
  expr: CallExpression,
): string {
  if (expr.args.length === 1 && expr.args[0])
    tools.checkRepeatedDecode(expr.args[0], expr.callee);
  const codec = tools.emitCodecCall(expr, false);
  if (codec !== undefined) return codec;
  if (expr.isTailCall) return `new $TailNext(${tailArguments(ctx, expr)})`;
  if (
    !ctx.isUserBinding("dbg", expr.callee.span.start.offset) &&
    expr.callee.kind === "Identifier" &&
    expr.callee.name === "dbg"
  ) {
    return tools.emitDbg(expr.args);
  }

  if (
    expr.callee.kind === "MemberExpression" &&
    (expr.callee.object.kind === "Identifier" ||
      expr.callee.object.kind === "UpperIdentifier") &&
    expr.callee.object.name === "Option" &&
    (expr.callee.property.name === "fromNullishOr" ||
      expr.callee.property.name === "fromNullishOrElse")
  ) {
    return tools.emitFromNullish(expr.callee.property.name, expr.args);
  }

  if (
    expr.callee.kind === "Identifier" &&
    (expr.callee.name === "fromNullishOr" ||
      expr.callee.name === "fromNullishOrElse") &&
    !ctx.isUserBinding(expr.callee.name, expr.callee.span.start.offset)
  ) {
    return tools.emitFromNullish(expr.callee.name, expr.args);
  }

  if (
    expr.callee.kind === "Identifier" &&
    (expr.callee.name === "parseInt" || expr.callee.name === "parseFloat")
  ) {
    throw new FunkScriptError(
      `'${expr.callee.name}()' is banned by the Effect style guide because it produces NaN on invalid input. Use 'Number.parse(s)' instead for total parsing returning Option<number>.`,
      expr.callee.span,
    );
  }

  if (
    (expr.callee.kind === "UpperIdentifier" ||
      expr.callee.kind === "Identifier") &&
    expr.callee.name === "URL" &&
    !tools.state().inTryContext
  ) {
    throw new FunkScriptError(
      `'URL(...)' is unsafe because URL constructors throw on malformed input. Guard it with 'js URL(...)', 'Result.try(() => URL(...))', or 'Option.try(() => URL(...))'.`,
      expr.callee.span,
    );
  }

  if (
    expr.callee.kind === "MemberExpression" &&
    (expr.callee.object.kind === "Identifier" ||
      expr.callee.object.kind === "UpperIdentifier") &&
    expr.callee.object.name === "Option" &&
    expr.callee.property.name === "try"
  ) {
    tools.requireOptionTry();
    const emittedArgs = expr.args.map((a) => tools.emitTryArgument(a));
    return `optionTry(${emittedArgs.join(", ")})`;
  }

  if (
    expr.callee.kind === "MemberExpression" &&
    (expr.callee.object.kind === "Identifier" ||
      expr.callee.object.kind === "UpperIdentifier") &&
    expr.callee.object.name === "Result" &&
    expr.callee.property.name === "try"
  ) {
    tools.effectImports.add("Result");
    const emittedArgs = expr.args.map((a) => tools.emitTryArgument(a));
    return `Result.try(${emittedArgs.join(", ")})`;
  }

  if (expr.callee.kind === "MemberExpression") {
    const prop = expr.callee.property.name;
    const root = getRootCalleeName(expr.callee.object);
    const objName =
      expr.callee.object.kind === "Identifier" ||
      expr.callee.object.kind === "UpperIdentifier"
        ? expr.callee.object.name
        : null;

    if (
      (objName === "Number" || objName === "globalThis") &&
      (prop === "parseInt" || prop === "parseFloat")
    ) {
      throw new FunkScriptError(
        `'${objName}.${prop}()' is banned by the Effect style guide because it produces NaN on invalid input. Use 'Number.parse(s)' instead for total parsing returning Option<number>.`,
        expr.callee.property.span,
      );
    }

    if (
      (objName === "JSON" || objName === "globalThis") &&
      prop === "parse" &&
      !tools.state().inTryContext
    ) {
      throw new FunkScriptError(
        `'JSON.parse()' is unsafe because it throws on malformed input. Guard it with 'js JSON.parse(...)', 'Result.try(() => JSON.parse(...))', or use 'decodeJson(MySchema)'.`,
        expr.callee.property.span,
      );
    }

    if ((objName === "Math" || objName === "globalThis") && prop === "random") {
      throw new FunkScriptError(
        `'Math.random()' is banned by the Effect style guide because it is unmanaged and non-deterministic. Use 'Random.next' or 'Random.nextIntBetween' instead.`,
        expr.callee.property.span,
      );
    }

    if (
      (expr.callee.object.kind === "Identifier" ||
        expr.callee.object.kind === "UpperIdentifier") &&
      expr.callee.object.name === "Object" &&
      BANNED_OBJECT_STATIC_METHODS.has(prop)
    ) {
      const replacement = BANNED_OBJECT_STATIC_METHODS.get(prop)!;
      throw new FunkScriptError(
        `'Object.${prop}()' is banned by the Effect style guide. Use ${replacement} instead.`,
        expr.callee.property.span,
      );
    }

    const isAllowed =
      root !== null &&
      root.length > 0 &&
      (root[0] === root[0]!.toUpperCase() ||
        EFFECT_MODULE_NAMES.has(root) ||
        EFFECT_BUILTIN_MODULES.has(root));

    if (
      !isAllowed &&
      !ctx.activeDraftParams.has(root ?? "") &&
      BANNED_INSTANCE_METHODS.has(prop)
    ) {
      const info = BANNED_INSTANCE_METHODS.get(prop)!;
      if (
        tools.isTargetNativeCategory(expr.callee.object, info.category, prop)
      ) {
        if (["push", "pop", "shift", "unshift", "splice"].includes(prop)) {
          throw new FunkScriptError(
            `In-place mutation '.${prop}()' is quarantined in FunkScript. Use '${info.replacement}(...)' or pipeline '${info.pipeline}' instead, or isolate mutable edits inside 'mut (draft) => { ... }'.`,
            expr.callee.property.span,
          );
        } else {
          throw new FunkScriptError(
            `Native ${info.category} method '.${prop}()' is banned by the Effect style guide. Use '${info.replacement}(...)' or pipeline '${info.pipeline}' instead.`,
            expr.callee.property.span,
          );
        }
      }
    }

    if (
      (expr.callee.object.kind === "Identifier" ||
        expr.callee.object.kind === "UpperIdentifier") &&
      EFFECT_BUILTIN_MODULES.has(expr.callee.object.name)
    ) {
      tools.effectImports.add(expr.callee.object.name);
    }
  }

  if (
    (expr.callee.kind === "UpperIdentifier" ||
      expr.callee.kind === "Identifier") &&
    (expr.callee.name === "Map" || expr.callee.name === "WeakMap") &&
    expr.args.length === 1 &&
    expr.args[0] !== undefined &&
    !ctx.isUserBinding(expr.callee.name, expr.callee.span.start.offset)
  ) {
    return `new ${expr.callee.name}(${ctx.emitExpression(expr.args[0])} as any)`;
  }

  if (ctx.options.constructorCalls?.has(expr.callee.span.end.offset)) {
    return `new ${ctx.emitExpression(expr.callee)}(${expr.args.map((a) => ctx.emitExpression(a)).join(", ")})`;
  }

  if (
    (expr.callee.kind === "UpperIdentifier" ||
      expr.callee.kind === "Identifier") &&
    AUTO_NEW_CONSTRUCTORS.has(expr.callee.name) &&
    !ctx.isUserBinding(expr.callee.name, expr.callee.span.start.offset)
  ) {
    return `new ${expr.callee.name}(${expr.args.map((a) => ctx.emitExpression(a)).join(", ")})`;
  }

  if (
    expr.callee.kind === "MemberExpression" &&
    AUTO_NEW_CONSTRUCTORS.has(expr.callee.property.name) &&
    expr.callee.object.kind === "Identifier" &&
    (expr.callee.object.name === "globalThis" ||
      expr.callee.object.name === "window")
  ) {
    return `new ${ctx.emitExpression(expr.callee)}(${expr.args.map((a) => ctx.emitExpression(a)).join(", ")})`;
  }

  if (
    (expr.callee.kind === "UpperIdentifier" ||
      expr.callee.kind === "Identifier") &&
    expr.callee.name === "Brand" &&
    !ctx.isUserBinding(expr.callee.name, expr.callee.span.start.offset)
  ) {
    tools.effectImports.add("Schema");
    return `Schema.brand(${expr.args.map((a) => ctx.emitExpression(a)).join(", ")})`;
  }

  const isPipelineStageCall = tools.state().inPipelineStage;
  return tools.withEmitContext({ inPipelineStage: false }, () => {
    if (
      ctx.options.markPipelineSources &&
      !isPipelineStageCall &&
      expr.callee.kind === "Identifier" &&
      expr.args.length >= 1
    ) {
      const fnName = expr.callee.name;
      if (
        !ctx.isUserBinding(fnName, expr.callee.span.start.offset) &&
        expr.args[0] !== undefined
      ) {
        const firstArg = ctx.emitExpression(expr.args[0]);
        const restArgs = expr.args.slice(1).map((a) => ctx.emitExpression(a));
        const markedFirstArg = `__funkscriptDirectCall(${expr.span.start.offset}, ${firstArg})`;
        return `${fnName}(${[markedFirstArg, ...restArgs].join(", ")})`;
      }
    }

    if (ctx.options.directCallResolutions?.has(expr.span.start.offset)) {
      const res = ctx.options.directCallResolutions.get(
        expr.span.start.offset,
      )!;
      if (isEffectModule(res.module)) {
        tools.effectImports.add(res.module);
      }
      const callee = `${res.module}.${res.method ?? (expr.callee as Identifier).name}`;
      return `${callee}(${expr.args.map((a) => ctx.emitExpression(a)).join(", ")})`;
    }

    if (
      expr.callee.kind === "Identifier" &&
      !ctx.isUserBinding(expr.callee.name, expr.callee.span.start.offset) &&
      ES_TOOLKIT_METHODS.has(expr.callee.name)
    ) {
      tools.esToolkitImports.add(expr.callee.name);
    }

    const emitArg = (a: Expression): string => {
      const emitted = ctx.emitExpression(a);
      if (ctx.options.forwardNullArguments?.has(a.span.start.offset)) {
        tools.effectImports.add("Option");
        return `Option.getOrNull(${emitted})`;
      }
      if (ctx.options.forwardOptionalArguments?.has(a.span.start.offset)) {
        tools.effectImports.add("Option");
        return `Option.getOrUndefined(${emitted})`;
      }
      return ctx.options.markCallArguments
        ? `__funkscriptCallArgument(${a.span.start.offset}, ${emitted})`
        : emitted;
    };

    if (
      expr.callee.kind === "MemberExpression" &&
      isDirectServiceAccessor(
        ctx,
        expr.callee.object,
        expr.callee.property.name,
      )
    ) {
      const svcParam = ctx.freshName("service");
      const emittedObj = ctx.emitExpression(expr.callee.object);
      const emittedArgs = expr.args.map(emitArg).join(", ");
      return `${emittedObj}.use((${svcParam}) => ${svcParam}.${expr.callee.property.name}(${emittedArgs}))`;
    }

    const emittedCallee = ctx.emitExpression(expr.callee);
    const calleeCode =
      ctx.options.markCallCallees && !isPipelineStageCall
        ? `__funkscriptCallCallee(${expr.callee.span.end.offset}, ${emittedCallee})`
        : emittedCallee;
    return `${calleeCode}(${expr.args.map(emitArg).join(", ")})`;
  });
}
