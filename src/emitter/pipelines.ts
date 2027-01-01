import { indentContinuation } from "./indent.js";
import { type Expression, type PipelineExpression } from "../ast/types.js";
import { FunkScriptError } from "../errors.js";
import {
  PipelineResolver,
  isPipelineRunner,
} from "../semantic/pipeline-resolution.js";
import { isEffectModule } from "./catalogs.js";
import type { Emitter } from "./emitter.js";
import type { ExpressionTools } from "./context.js";
type Context = Pick<
  Emitter,
  | "requireEffect"
  | "requireQualifiedToolkit"
  | "freshName"
  | "requirePipe"
  | "requireMutative"
  | "bindings"
  | "emitExpression"
  | "emitMutativeRecipe"
  | "facts"
  | "getTypeNodeForExpression"
  | "isUserBinding"
  | "options"
  | "variableTypeScopes"
>;
type Tools = Pick<
  ExpressionTools,
  | "checkRepeatedDecode"
  | "effectImports"
  | "emitCodecCall"
  | "emitDbg"
  | "emitFromNullish"
  | "emitMatchExpression"
  | "esToolkitImports"
  | "withEmitContext"
  | "withPlaceholderParam"
>;
export function emitPipelineExpression(
  ctx: Context,
  tools: Tools,
  expr: PipelineExpression,
): string {
  const pipe = ctx.requirePipe(expr);

  const resolver = new PipelineResolver({
    isEffectModule,
    bindings: ctx.bindings,
    pipelineCompanions: ctx.options.pipelineCompanions,
    allowAmbiguousPipeline: ctx.options.allowAmbiguousPipeline,
    onAmbiguousPipeline: ctx.options.onAmbiguousPipeline,
    sourceType: (source) => ctx.getTypeNodeForExpression(source),
    isLocalName: (name) =>
      ctx.variableTypeScopes.some((scope) => scope.has(name)),
    isSchemaName: (name) =>
      ctx.facts.runtimeSchemaNames.has(name) ||
      Boolean(ctx.options.importedSchemas?.has(name)),
    isUserBinding: (name, siteOffset) => ctx.isUserBinding(name, siteOffset),
    requireEffect: (siteOffset) => ctx.requireEffect(siteOffset),
    effectImports: tools.effectImports,
    esToolkitImports: tools.esToolkitImports,
    qualifiedToolkitName: (name, siteOffset) =>
      ctx.requireQualifiedToolkit(name, siteOffset),
  });

  // Flatten left-nested pipelines: a |> b |> c
  const stages: Expression[] = [];
  let curr: Expression = expr;
  let deferredSource = false;

  while (curr.kind === "PipelineExpression") {
    stages.unshift(curr.right);
    if (curr.deferred) {
      deferredSource = true;
      curr = curr.left;
      break;
    }
    curr = curr.left;
  }
  stages.unshift(curr);
  if (!deferredSource && stages[1]) tools.checkRepeatedDecode(curr, stages[1]);

  const firstStage = stages[0]!;
  let preferredCompanion = resolver.inferPipelineCompanion(firstStage);
  const emittedStages = stages.map((s, idx) => {
    if (idx === 0) {
      return tools.withEmitContext({ inPipelineStage: false }, () => {
        const value = ctx.emitExpression(s);
        const emitted = deferredSource ? `() => (${value})` : value;
        return ctx.options.markPipelineSources
          ? `__funkscriptPipelineSource(${s.span.start.offset}, ${emitted})`
          : emitted;
      });
    }
    return tools.withEmitContext({ inPipelineStage: true }, () => {
      if (
        idx === 1 &&
        deferredSource &&
        s.kind === "Identifier" &&
        [
          "sync",
          "suspend",
          "promise",
          "try",
          "tryPromise",
          "failSync",
        ].includes(s.name) &&
        !ctx.isUserBinding(s.name, s.span.start.offset)
      ) {
        const effect = ctx.requireEffect(s.span.start.offset);
        return s.name === "try" || s.name === "tryPromise"
          ? `(__thunk) => ${effect}.${s.name}(__thunk)`
          : `${effect}.${s.name}`;
      }
      if (
        idx === 1 &&
        deferredSource &&
        s.kind === "MemberExpression" &&
        s.object.kind === "UpperIdentifier" &&
        s.object.name === "Effect" &&
        (s.property.name === "try" || s.property.name === "tryPromise")
      ) {
        tools.effectImports.add("Effect");
        return `(__thunk) => Effect.${s.property.name}(__thunk)`;
      }
      if (s.kind === "MatchExpression" && s.isCatch) {
        return tools.emitMatchExpression(s);
      }
      if (s.kind === "MutBlockExpression") {
        const create = ctx.requireMutative();
        const recipe = ctx.emitMutativeRecipe(s);
        const input = ctx.freshName("__mutInput");
        return `(${input}) => ${create}(${input}, ${recipe})`;
      }

      if (!ctx.isUserBinding("fromNullishOr", s.span.start.offset)) {
        if (s.kind === "Identifier" && s.name === "fromNullishOr") {
          return tools.emitFromNullish("fromNullishOr");
        }
      }

      if (!ctx.isUserBinding("fromNullishOrElse", s.span.start.offset)) {
        if (
          s.kind === "CallExpression" &&
          s.callee.kind === "Identifier" &&
          s.callee.name === "fromNullishOrElse"
        ) {
          return tools.emitFromNullish("fromNullishOrElse", s.args);
        }
      }

      if (!ctx.isUserBinding("dbg", s.span.start.offset)) {
        if (s.kind === "Identifier" && s.name === "dbg") {
          return tools.emitDbg(undefined, true);
        }
        if (
          s.kind === "CallExpression" &&
          s.callee.kind === "Identifier" &&
          s.callee.name === "dbg"
        ) {
          return tools.emitDbg(s.args, true);
        }
      }

      // Evaluate the argument once outside the generated lambda. A fresh
      // RegExp ignores lastIndex and never mutates a caller's global/sticky regex.
      if (
        s.kind === "CallExpression" &&
        s.callee.kind === "Identifier" &&
        s.callee.name === "test" &&
        !ctx.isUserBinding("test", s.span.start.offset)
      ) {
        if (s.args.length !== 1 || !s.args[0])
          throw new FunkScriptError(
            "The test pipeline stage expects one RegExp argument.",
            s.span,
          );
        const pattern = ctx.emitExpression(s.args[0]);
        preferredCompanion = "Boolean";
        return `((re: RegExp) => (text: string) => new globalThis.RegExp(re).test(text))(${pattern})`;
      }

      if (s.kind === "CallExpression" && !resolver.hasPlaceholder(s)) {
        const codec = tools.emitCodecCall(s, true);
        if (codec !== undefined) return codec;
      }

      const resolvedStage = resolver.resolvePipelineStage(
        s,
        preferredCompanion,
        ctx.options.stageResolutions?.get(s.span.start.offset),
      );
      if (
        resolvedStage.kind === "MemberExpression" &&
        resolvedStage.object.kind === "UpperIdentifier" &&
        resolvedStage.object.name === "Effect" &&
        isPipelineRunner(resolvedStage.property.name)
      ) {
        preferredCompanion = undefined;
      }

      // Check if stage has placeholder '_'
      if (resolver.hasPlaceholder(resolvedStage)) {
        return tools.withPlaceholderParam((placeholderParam) => {
          const body = ctx.emitExpression(resolvedStage);
          const formattedBody =
            resolvedStage.kind === "RecordExpression" ? `(${body})` : body;
          return `(${placeholderParam}) => ${formattedBody}`;
        });
      }

      if (idx === 1 && s.kind === "MatchExpression" && !s.isCatch) {
        return tools.emitMatchExpression(
          s,
          ctx.getTypeNodeForExpression(firstStage),
          firstStage,
          ctx.options.pipelineStageInputCompanions?.get(s.span.start.offset),
        );
      }

      return ctx.emitExpression(resolvedStage);
    });
  });

  const checkedStages = ctx.options.markPipelineSources
    ? emittedStages.map((stage, index) =>
        index === 0
          ? stage
          : `(__funkscriptPipelineValue) => __funkscriptPipelineStage(${stages[index]!.span.start.offset}, ${stage}, __funkscriptPipelineValue)`,
      )
    : emittedStages;
  const formattedStages = checkedStages.map((stage) =>
    indentContinuation(stage, 2),
  );
  return `${pipe}(\n  ${formattedStages.join(",\n  ")}\n)`;
}
