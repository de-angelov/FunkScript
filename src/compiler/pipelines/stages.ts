import { unrollPipeline } from "./collection.js";
import type { analyzePipelineScopes } from "./scopes.js";
import { classifyTypes, resolveCompanionMember } from "./type-inference.js";
import * as ts from "typescript71/ast";
import {
  TypeFlags,
  type Checker,
  type Symbol as TypeScriptSymbol,
  type Type,
} from "typescript71/sync";
import { type Expression, type PipelineExpression } from "../../ast/types.js";
import {
  COMPARISON_METHOD_MAP,
  ES_TOOLKIT_MATH_COLLECTION,
  ES_TOOLKIT_MATH_DATA_LAST,
  ES_TOOLKIT_METHODS,
  ES_TOOLKIT_RECEIVER_RULES,
  ES_TOOLKIT_STRING_METHODS,
  PipelineResolutionError,
  isPipelineRunner,
  DURATION_COMPANION_METHODS,
  NUMBER_COMPANION_METHODS,
  STRING_COMPANION_METHODS,
  STRUCT_COMPANION_METHODS,
  ambiguousPipelineStageMessage,
} from "../../semantic/pipeline-resolution.js";
import {
  type PipelineCompanionModule,
  codecMethods,
  PIPELINE_COMPANION_CATALOG,
  pipelineCompanionCandidates,
} from "../../semantic/pipeline-catalog.js";
import type { indexProbe } from "./probe-source.js";
import type { createResult } from "./companions.js";

const DEFERRED_EFFECT_METHODS = new Set([
  "sync",
  "suspend",
  "promise",
  "try",
  "tryPromise",
  "failSync",
]);

const STRING_STAGE_OUTPUT = new Map<string, string | undefined>([
  ["lines", "Array"],
  ["split", "Array"],
  ["match", "Option"],
  ["search", "Option"],
  ["charCodeAt", "Option"],
  ["codePointAt", "Option"],
  ["indexOf", "Option"],
  ["lastIndexOf", "Option"],
  ["length", "Number"],
  ["isEmpty", "Boolean"],
  ["isNonEmpty", "Boolean"],
  ["includes", "Boolean"],
  ["startsWith", "Boolean"],
  ["endsWith", "Boolean"],
  ["matchAll", undefined],
]);

const CATALOG_STAGE_OUTPUT: Record<
  string,
  ReadonlyMap<string, string | undefined>
> = {
  Array: new Map<string, string | undefined>([
    ...[
      "head",
      "last",
      "findFirst",
      "findLast",
      "findFirstIndex",
      "findLastIndex",
      "get",
      "min",
      "max",
    ].map((m) => [m, "Option"] as const),
    ["length", "Number"],
    ["countBy", "Number"],
    ["join", "String"],
    ["groupBy", "Record"],
    ...[
      "some",
      "every",
      "contains",
      "containsWith",
      "isEmptyArray",
      "isNonEmptyArray",
    ].map((m) => [m, "Boolean"] as const),
    ...[
      "headNonEmpty",
      "lastNonEmpty",
      "getUnsafe",
      "reduce",
      "reduceRight",
      "match",
      "matchLeft",
      "matchRight",
    ].map((m) => [m, undefined] as const),
  ]),
  Option: new Map<string, string | undefined>([
    ["toArray", "Array"],
    ["orElseResult", "Result"],
    ...["isSome", "isNone", "contains", "exists"].map(
      (m) => [m, "Boolean"] as const,
    ),
    ...[
      "getOrElse",
      "getOrNull",
      "getOrUndefined",
      "getOrThrow",
      "getOrThrowWith",
      "match",
      "reduceCompact",
    ].map((m) => [m, undefined] as const),
  ]),
  Result: new Map<string, string | undefined>([
    ["getSuccess", "Option"],
    ["getFailure", "Option"],
    ["isSuccess", "Boolean"],
    ["isFailure", "Boolean"],
    ...[
      "getOrElse",
      "getOrNull",
      "getOrUndefined",
      "getOrThrow",
      "getOrThrowWith",
      "merge",
      "match",
    ].map((m) => [m, undefined] as const),
  ]),
  Chunk: new Map<string, string | undefined>([
    ...[
      "head",
      "last",
      "get",
      "findFirst",
      "findLast",
      "findFirstIndex",
      "findLastIndex",
    ].map((m) => [m, "Option"] as const),
    ["toArray", "Array"],
    ["toReadonlyArray", "Array"],
    ["size", "Number"],
    ...[
      "isEmpty",
      "isNonEmpty",
      "some",
      "every",
      "contains",
      "containsWith",
    ].map((m) => [m, "Boolean"] as const),
    ...[
      "headNonEmpty",
      "lastNonEmpty",
      "headUnsafe",
      "lastUnsafe",
      "getUnsafe",
      "reduce",
      "reduceRight",
      "match",
    ].map((m) => [m, undefined] as const),
  ]),
};

type StageState = {
  currentType: Type;
  currentCompanion: string | undefined;
};

type ParsedStageCallee = {
  fnName: string | undefined;
  isExplicit: boolean;
  explicitModule: string | undefined;
};

type StageContext = {
  checker: Checker;
  sourceFile: ts.SourceFile;
  tolerateUnresolvedStages: boolean;
  isShadowed: (offset: number, name: string) => boolean;
  pipelineStageNodes: ReturnType<typeof indexProbe>["pipelineStageNodes"];
  stageResolutions: ReturnType<typeof createResult>["stageResolutions"];
  stageInputCompanions: ReturnType<typeof createResult>["stageInputCompanions"];
  bareStageResolutions: ReturnType<typeof createResult>["bareStageResolutions"];
  isDateTimeType: (type: Type) => boolean;
  companionForType: (type: Type) => string | undefined;
  isFunctionType: (type: Type) => boolean;
  isRecordOrStructType: (type: Type) => boolean;
  stageReturnType: (prop: TypeScriptSymbol) => Type | undefined;
  resolveModuleReturnCompanion: (
    moduleName: string,
    methodName: string,
  ) => { type: Type; companion: string | undefined } | undefined;
  prefetchedTypes: ReadonlyMap<ts.Node, Type>;
};

function typeForCompanion(
  checker: Checker,
  companion: string | undefined,
): Type {
  if (companion === "Number") return checker.getNumberType();
  if (companion === "String") return checker.getStringType();
  if (companion === "Boolean") return checker.getBooleanType();
  return checker.getAnyType();
}

function parseStageCallee(stage: Expression): ParsedStageCallee {
  if (stage.kind === "Identifier" || stage.kind === "UpperIdentifier") {
    return { fnName: stage.name, isExplicit: false, explicitModule: undefined };
  }
  if (
    stage.kind === "CallExpression" &&
    (stage.callee.kind === "Identifier" ||
      stage.callee.kind === "UpperIdentifier")
  ) {
    return {
      fnName: stage.callee.name,
      isExplicit: false,
      explicitModule: undefined,
    };
  }
  if (
    stage.kind === "CallExpression" &&
    stage.callee.kind === "MemberExpression" &&
    (stage.callee.object.kind === "UpperIdentifier" ||
      stage.callee.object.kind === "Identifier")
  ) {
    return {
      explicitModule: stage.callee.object.name,
      fnName: stage.callee.property.name,
      isExplicit: true,
    };
  }
  if (
    stage.kind === "MemberExpression" &&
    (stage.object.kind === "UpperIdentifier" ||
      stage.object.kind === "Identifier")
  ) {
    return {
      explicitModule: stage.object.name,
      fnName: stage.property.name,
      isExplicit: true,
    };
  }
  return { fnName: undefined, isExplicit: false, explicitModule: undefined };
}

function inferInitialCompanion(
  s0: Expression,
  pipeline: PipelineExpression,
  sourceNode: ts.CallExpression,
  currentType: Type,
  ctx: StageContext,
  schemaNames: ReadonlySet<string>,
  lookupBindingCompanion: (offset: number, name: string) => string | undefined,
  isSchemaType: (type: Type) => boolean,
): string | undefined {
  let currentCompanion = ctx.companionForType(currentType);
  if (
    s0.kind === "Identifier" &&
    !currentCompanion &&
    (currentType.flags &
      (TypeFlags.Any | TypeFlags.Unknown | TypeFlags.Never)) !==
      0
  ) {
    currentCompanion = lookupBindingCompanion(
      pipeline.span.start.offset,
      s0.name,
    );
  }

  // Schema constructors such as Schema.String are values whose inferred
  // TypeScript type is the decoded value (string), not the schema module.
  // Preserve the syntactic proof so schema combinators can resolve.
  if (
    s0.kind === "SchemaExpression" ||
    (s0.kind === "UpperIdentifier" && schemaNames.has(s0.name)) ||
    (s0.kind === "MemberExpression" &&
      s0.object.kind === "UpperIdentifier" &&
      s0.object.name === "Schema")
  ) {
    return "Schema";
  }

  if (!currentCompanion && ts.isCallExpression(sourceNode.parent)) {
    for (const stage of sourceNode.parent.arguments.slice(1)) {
      if (
        ts.isCallExpression(stage) &&
        ((ts.isIdentifier(stage.expression) &&
          stage.expression.text === "decode") ||
          (ts.isPropertyAccessExpression(stage.expression) &&
            (stage.expression.name.text === "decode" ||
              stage.expression.name.text === "decodeUnknown"))) &&
        stage.arguments.length >= 1
      ) {
        const targetArg = stage.arguments[0];
        if (
          targetArg &&
          ((ts.isIdentifier(targetArg) && schemaNames.has(targetArg.text)) ||
            isSchemaType(ctx.checker.getTypeAtLocation(targetArg)))
        ) {
          return "Schema";
        }
      }
    }
  }

  return currentCompanion;
}

function syncStageInputType(
  stage: Expression,
  state: StageState,
  ctx: StageContext,
): void {
  const stageNode = ctx.pipelineStageNodes.get(stage.span.start.offset);
  if (!stageNode) {
    if (state.currentCompanion) {
      ctx.stageInputCompanions.set(
        stage.span.start.offset,
        state.currentCompanion,
      );
    }
    return;
  }

  // The third argument is the pipe value flowing into the stage. Its
  // type is the pipeline value type (unlike the stage's own contextual
  // parameter type, which may be refined by the callee, e.g. join).
  // Keeping the stage beside it lets data-last callbacks still infer
  // their parameters from the preceding value.
  const stageInputNode = stageNode.arguments[2];
  let stageInputType: Type | undefined;
  if (stageInputNode) {
    stageInputType =
      ctx.prefetchedTypes.get(stageInputNode) ??
      ctx.checker.getTypeAtLocation(stageInputNode);
  } else {
    const stageInput = ctx.checker
      .getContextualType(stageNode)
      ?.getCallSignatures()[0]
      ?.getParameters()[0];
    if (stageInput) {
      stageInputType = ctx.checker.getTypeOfSymbolAtLocation(
        stageInput,
        stageNode,
      );
    }
  }
  if (stageInputType) {
    state.currentCompanion =
      ctx.companionForType(stageInputType) ?? state.currentCompanion;
    if (!(stageInputType.flags & (TypeFlags.Any | TypeFlags.Unknown))) {
      state.currentType = stageInputType;
    }
  }
  ctx.stageInputCompanions.set(
    stage.span.start.offset,
    state.currentCompanion ?? "Unknown",
  );
}

function resolveExplicitModuleStage(
  stage: Expression,
  fnName: string | undefined,
  explicitModule: string,
  state: StageState,
  ctx: StageContext,
): void {
  if (
    explicitModule === "Math" &&
    fnName &&
    (ES_TOOLKIT_MATH_DATA_LAST.has(fnName) ||
      ES_TOOLKIT_MATH_COLLECTION.has(fnName))
  ) {
    state.currentCompanion = fnName === "inRange" ? "Boolean" : "Number";
    state.currentType = typeForCompanion(ctx.checker, state.currentCompanion);
    return;
  }
  if (
    explicitModule === "String" &&
    fnName &&
    ES_TOOLKIT_STRING_METHODS.has(fnName)
  ) {
    state.currentCompanion = "String";
    state.currentType = ctx.checker.getStringType();
    return;
  }
  if (
    explicitModule === "Struct" &&
    fnName &&
    STRUCT_COMPANION_METHODS.has(fnName)
  ) {
    state.currentCompanion = "Struct";
    return;
  }

  ctx.stageResolutions.set(stage.span.start.offset, {
    module: explicitModule,
    method: fnName,
  });
  if (
    fnName &&
    !ctx.isShadowed(stage.span.start.offset, fnName) &&
    state.currentCompanion === explicitModule &&
    PIPELINE_COMPANION_CATALOG[
      state.currentCompanion as PipelineCompanionModule
    ]?.includes(fnName)
  ) {
    ctx.bareStageResolutions.set(stage.span.start.offset, {
      module: state.currentCompanion,
      method: fnName,
    });
  }
  if (fnName) {
    const next = ctx.resolveModuleReturnCompanion(explicitModule, fnName);
    if (next) {
      state.currentType = next.type;
      state.currentCompanion = next.companion;
    }
  }
}

function resolveComparisonStage(
  stage: Expression,
  fnName: string,
  state: StageState,
  ctx: StageContext,
): void {
  const method = COMPARISON_METHOD_MAP[fnName];
  if (
    state.currentCompanion === "Number" ||
    Boolean(state.currentType.flags & TypeFlags.NumberLike)
  ) {
    ctx.stageResolutions.set(stage.span.start.offset, {
      module: "Number",
      method,
      isComparison: true,
    });
    state.currentCompanion = "Boolean";
    state.currentType = ctx.checker.getBooleanType();
    return;
  }
  if (
    state.currentCompanion === "DateTime" ||
    ctx.isDateTimeType(state.currentType)
  ) {
    ctx.stageResolutions.set(stage.span.start.offset, {
      module: "DateTime",
      method,
      isComparison: true,
    });
    state.currentCompanion = "Boolean";
    state.currentType = ctx.checker.getBooleanType();
    return;
  }
  if (ctx.tolerateUnresolvedStages) {
    state.currentCompanion = undefined;
    return;
  }

  const isUnprovenOrOrderedUnion =
    !state.currentType ||
    Boolean(
      state.currentType.flags &
      (TypeFlags.Any | TypeFlags.Unknown | TypeFlags.Never),
    ) ||
    (state.currentType.isUnionType() &&
      state.currentType
        .getTypes()
        .some(
          (member) =>
            Boolean(member.flags & TypeFlags.NumberLike) ||
            ctx.isDateTimeType(member),
        ));
  if (isUnprovenOrOrderedUnion) {
    throw new PipelineResolutionError(
      `${fnName} is ambiguous for this pipeline; write Number.${method}(...) or DateTime.${method}(...)`,
      stage.span,
    );
  }
  const typeStr = ctx.checker.typeToString(state.currentType);
  throw new PipelineResolutionError(
    `< or comparison '${fnName}' is only available for supported ordered types (Number, DateTime); this operand has type ${typeStr}. Use Order.isLessThan(...) or an explicit domain Order. See docs/syntax.md#42-equality-and-comparisons.`,
    stage.span,
  );
}

function resolveCatalogStage(
  stage: Expression,
  fnName: string,
  state: StageState,
  ctx: StageContext,
): boolean {
  const companion = state.currentCompanion;
  if (!companion || !(companion in PIPELINE_COMPANION_CATALOG)) return false;

  const catalog =
    PIPELINE_COMPANION_CATALOG[companion as PipelineCompanionModule];
  if (ES_TOOLKIT_STRING_METHODS.has(fnName) || !catalog.includes(fnName)) {
    return false;
  }

  ctx.stageResolutions.set(stage.span.start.offset, {
    module: companion,
    method: fnName,
  });

  const transitionMap = CATALOG_STAGE_OUTPUT[companion];
  if (transitionMap) {
    if (transitionMap.has(fnName)) {
      const nextCompanion = transitionMap.get(fnName);
      state.currentCompanion = nextCompanion;
      state.currentType = typeForCompanion(ctx.checker, nextCompanion);
    }
    return true;
  }

  const next = ctx.resolveModuleReturnCompanion(companion, fnName);
  if (next) {
    state.currentType = next.type;
    state.currentCompanion = next.companion;
  } else if (
    companion === "Stream" &&
    (fnName.startsWith("run") || fnName === "toReadableStream")
  ) {
    state.currentCompanion = "Effect";
    state.currentType = ctx.checker.getAnyType();
  }
  return true;
}

function resolveEsToolkitStage(
  stage: Expression,
  fnName: string,
  state: StageState,
  ctx: StageContext,
): boolean {
  const rule = ES_TOOLKIT_RECEIVER_RULES.find((r) => r.methods.has(fnName));
  if (!rule) return false;

  const matched =
    rule.inputCompanion === "String"
      ? state.currentCompanion === "String" ||
        Boolean(state.currentType.flags & TypeFlags.StringLike)
      : rule.inputCompanion === "Number"
        ? state.currentCompanion === "Number" ||
          Boolean(state.currentType.flags & TypeFlags.NumberLike)
        : rule.inputCompanion === "Array"
          ? state.currentCompanion === "Array" ||
            ctx.checker.isArrayType(state.currentType) ||
            ctx.checker.isTupleType(state.currentType) ||
            /^(?:Readonly)?Array(?:<|$)/.test(
              ctx.checker.typeToString(state.currentType),
            )
          : ctx.isFunctionType(state.currentType);

  if (matched) {
    ctx.stageInputCompanions.set(stage.span.start.offset, rule.inputCompanion);
    const outCompanion =
      fnName === "inRange" ? "Boolean" : rule.outputCompanion;
    state.currentCompanion = outCompanion;
    state.currentType = typeForCompanion(ctx.checker, outCompanion);
    return true;
  }
  if (ctx.tolerateUnresolvedStages) {
    state.currentCompanion = undefined;
    return true;
  }
  if (fnName === "clamp") {
    throw new PipelineResolutionError(
      `clamp is ambiguous for this pipeline; write Math.clamp(...) or DateTime.clamp(...)`,
      stage.span,
    );
  }
  if (rule.inputCompanion === "Function") {
    throw new PipelineResolutionError(
      `${fnName} is ambiguous for this pipeline; write Stream.${fnName}(...) or type the receiver as a function`,
      stage.span,
    );
  }
  const typeStr = ctx.checker.typeToString(state.currentType);
  throw new PipelineResolutionError(
    `${fnName} requires a proven ${rule.inputCompanion} receiver type (received ${typeStr}); write ${rule.qualifier}.${fnName}(...) explicitly or type the receiver.`,
    stage.span,
  );
}

function resolveUndefinedCompanionStage(
  stage: Expression,
  fnName: string,
  state: StageState,
  ctx: StageContext,
): void {
  if (
    fnName === "retry" &&
    stage.kind === "CallExpression" &&
    stage.args.length === 1 &&
    stage.args[0]?.kind === "RecordExpression"
  ) {
    ctx.stageResolutions.set(stage.span.start.offset, {
      module: "Effect",
      method: "retry",
    });
    state.currentCompanion = "Effect";
    return;
  }
  if (Object.hasOwn(COMPARISON_METHOD_MAP, fnName)) return;

  const candidates = pipelineCompanionCandidates(fnName);
  if (candidates.length === 1) {
    const candidate = candidates[0]!;
    ctx.stageResolutions.set(stage.span.start.offset, {
      module: candidate,
      method: fnName,
    });
    state.currentCompanion = candidate;
    return;
  }
  if (candidates.length <= 1 || ctx.tolerateUnresolvedStages) return;

  const receiverIsProven =
    (state.currentType.flags &
      (TypeFlags.Any | TypeFlags.Unknown | TypeFlags.Never)) ===
    0;
  const receiverType = receiverIsProven
    ? ctx.checker.typeToString(state.currentType)
    : undefined;
  const members = state.currentType.isUnionType()
    ? state.currentType.getTypes()
    : [state.currentType];
  const matched = receiverIsProven
    ? candidates.filter((candidate) =>
        members.some((member) => ctx.companionForType(member) === candidate),
      )
    : [];
  const nullable =
    receiverIsProven &&
    /(?:^|[|&(\s])(?:null|undefined)(?:$|[|&)\s])/.test(receiverType ?? "");
  throw new PipelineResolutionError(
    ambiguousPipelineStageMessage(fnName, candidates, {
      receiverType,
      matched,
      nullable,
    }),
    stage.span,
  );
}

function resolveSingleStage(
  stage: Expression,
  state: StageState,
  deferredStages: ReadonlySet<number>,
  ctx: StageContext,
): void {
  syncStageInputType(stage, state, ctx);
  const { fnName, isExplicit, explicitModule } = parseStageCallee(stage);

  if (deferredStages.has(stage.span.start.offset)) {
    state.currentCompanion = undefined;
    if (
      !isExplicit &&
      fnName &&
      stage.kind === "Identifier" &&
      DEFERRED_EFFECT_METHODS.has(fnName) &&
      !ctx.isShadowed(stage.span.start.offset, fnName)
    ) {
      ctx.stageResolutions.set(stage.span.start.offset, {
        module: "Effect",
        method: fnName,
      });
      state.currentCompanion = "Effect";
      return;
    }
  }

  if (
    !isExplicit &&
    state.currentCompanion === "Effect" &&
    fnName &&
    !ctx.isShadowed(stage.span.start.offset, fnName) &&
    (fnName === "catchAll" || fnName === "fork")
  ) {
    const replacement = fnName === "catchAll" ? "catch" : "forkChild";
    throw new PipelineResolutionError(
      `${fnName} was removed; use ${replacement} instead.`,
      stage.span,
    );
  }

  if (isExplicit && explicitModule) {
    resolveExplicitModuleStage(stage, fnName, explicitModule, state, ctx);
    return;
  }
  if (!fnName) return;

  // `js`, `runPromise`, and `runSync` are handled by the pipeline resolver;
  // their input is intentionally an Effect, not a companion operation.
  // Built-in codec helpers (decodeJson, encodeJson) are handled directly by emitter.
  if (fnName === "js" || isPipelineRunner(fnName) || codecMethods.has(fnName)) {
    state.currentCompanion =
      fnName === "decodeJson" || fnName === "encodeJson" ? "Effect" : undefined;
    state.currentType = ctx.checker.getAnyType();
    return;
  }

  // User scope wins: local bindings and explicit imports take precedence
  // over type-directed companion dispatch.
  if (ctx.isShadowed(stage.span.start.offset, fnName)) return;

  if (fnName === "fromNullishOr" || fnName === "fromNullishOrElse") {
    state.currentCompanion = "Option";
    state.currentType = ctx.checker.getAnyType();
    return;
  }

  // 0. Universal 'dbg' stage: inspects value in place without altering companion or type
  if (fnName === "dbg") return;
  if (fnName === "test" && stage.kind === "CallExpression") {
    state.currentCompanion = "Boolean";
    state.currentType = ctx.checker.getBooleanType();
    return;
  }

  // 1. Comparison operations (isLessThan, isGreaterThan, between, etc.)
  if (Object.hasOwn(COMPARISON_METHOD_MAP, fnName)) {
    resolveComparisonStage(stage, fnName, state, ctx);
    return;
  }

  // 1b. Non-comparison Number companion operations (increment, decrement)
  if (NUMBER_COMPANION_METHODS.has(fnName)) {
    if (
      state.currentCompanion === "Number" ||
      Boolean(state.currentType.flags & TypeFlags.NumberLike)
    ) {
      ctx.stageResolutions.set(stage.span.start.offset, {
        module: "Number",
        method: fnName,
      });
      state.currentCompanion = "Number";
      state.currentType = ctx.checker.getNumberType();
      return;
    }
    if (ctx.tolerateUnresolvedStages) {
      state.currentCompanion = undefined;
      return;
    }
    const typeStr = ctx.checker.typeToString(state.currentType);
    throw new PipelineResolutionError(
      `${fnName} requires a proven Number receiver type (received ${typeStr}); write Number.${fnName}(...) explicitly or type the receiver.`,
      stage.span,
    );
  }

  // 2. String companion operations
  if (
    state.currentCompanion === "String" &&
    STRING_COMPANION_METHODS.has(fnName) &&
    !ES_TOOLKIT_STRING_METHODS.has(fnName)
  ) {
    const method = fnName === "lines" ? "linesIterator" : fnName;
    ctx.stageResolutions.set(stage.span.start.offset, {
      module: "String",
      method,
    });
    if (STRING_STAGE_OUTPUT.has(fnName)) {
      const nextCompanion = STRING_STAGE_OUTPUT.get(fnName);
      state.currentCompanion = nextCompanion;
      if (nextCompanion === "Number" || nextCompanion === "Boolean") {
        state.currentType = typeForCompanion(ctx.checker, nextCompanion);
      }
    } else {
      state.currentCompanion = "String";
    }
    return;
  }

  // 3. Duration operations
  if (DURATION_COMPANION_METHODS.has(fnName)) {
    if (
      state.currentCompanion === "Number" ||
      Boolean(state.currentType.flags & TypeFlags.NumberLike)
    ) {
      ctx.stageResolutions.set(stage.span.start.offset, {
        module: "Duration",
        method: fnName,
      });
      state.currentCompanion = "Duration";
      return;
    }
    if (ctx.tolerateUnresolvedStages) {
      state.currentCompanion = undefined;
      return;
    }
    const typeStr = ctx.checker.typeToString(state.currentType);
    throw new PipelineResolutionError(
      `${fnName} requires a proven Number receiver type (received ${typeStr}); write Duration.${fnName}(...) explicitly or type the receiver.`,
      stage.span,
    );
  }

  // 3b. Struct filtering operations (pick, omit)
  if (STRUCT_COMPANION_METHODS.has(fnName)) {
    if (
      state.currentCompanion === "Struct" ||
      ctx.isRecordOrStructType(state.currentType)
    ) {
      ctx.stageInputCompanions.set(stage.span.start.offset, "Struct");
      state.currentCompanion = "Struct";
      return;
    }
    if (ctx.tolerateUnresolvedStages) {
      state.currentCompanion = undefined;
      return;
    }
    const typeStr = ctx.checker.typeToString(state.currentType);
    throw new PipelineResolutionError(
      `${fnName} requires a proven record or Struct receiver type (received ${typeStr}); write Struct.${fnName}(...) explicitly or type the receiver.`,
      stage.span,
    );
  }

  // 4. Catalog module operations (Array, Option, Effect, etc.)
  if (resolveCatalogStage(stage, fnName, state, ctx)) return;

  // 4b. es-toolkit operations (pure string, math data-last, timing)
  if (
    ES_TOOLKIT_METHODS.has(fnName) &&
    resolveEsToolkitStage(stage, fnName, state, ctx)
  ) {
    return;
  }

  // 5. Custom Abstractions (e.g. HttpClient, HttpResponse)
  if (state.currentCompanion) {
    const prop = resolveCompanionMember(
      ctx.checker,
      ctx.sourceFile,
      state.currentCompanion,
      fnName,
      { allowTypeSymbol: true },
    );
    if (prop) {
      ctx.stageResolutions.set(stage.span.start.offset, {
        module: state.currentCompanion,
        method: fnName,
      });
      const ret = ctx.stageReturnType(prop);
      if (ret) {
        state.currentType = ret;
        state.currentCompanion = ctx.companionForType(ret);
      }
      return;
    }
    if (ctx.tolerateUnresolvedStages) {
      state.currentCompanion = undefined;
      return;
    }
    throw new PipelineResolutionError(
      `${fnName} cannot be resolved for ${state.currentCompanion}. Explicit Module.${fnName} qualification is available.`,
      stage.span,
    );
  }

  // 6. Undefined companion: check candidate ambiguity
  resolveUndefinedCompanionStage(stage, fnName, state, ctx);
}

export function inferStages(
  pipelines: readonly PipelineExpression[],
  scopes: ReturnType<typeof analyzePipelineScopes>,
  nodes: ReturnType<typeof indexProbe>,
  result: ReturnType<typeof createResult>,
  checker: Checker,
  sourceFile: ts.SourceFile,
  tolerateUnresolvedStages: boolean,
) {
  const { schemaNames, isShadowed, lookupBindingCompanion, recordBinding } =
    scopes;
  const { pipelineSourceNodes, pipelineStageNodes } = nodes;
  const {
    pipelineCompanions: companions,
    stageResolutions,
    stageInputCompanions,
    bareStageResolutions,
  } = result;
  const {
    isDateTimeType,
    companionForType,
    isSchemaType,
    isFunctionType,
    isRecordOrStructType,
  } = classifyTypes(checker, sourceFile);
  let pendingDiagnostic: PipelineResolutionError | undefined;

  function stageReturnType(prop: TypeScriptSymbol) {
    const type = checker.getTypeOfSymbolAtLocation(prop, sourceFile);
    const resultType = type.getCallSignatures()[0]?.getReturnType();
    // A data-last method returns a function waiting for the piped value.
    return resultType?.getCallSignatures()[0]?.getReturnType() ?? resultType;
  }

  const moduleReturnCache = new Map<
    string,
    { type: Type; companion: string | undefined } | undefined
  >();
  function resolveModuleReturnCompanion(
    moduleName: string,
    methodName: string,
  ): { type: Type; companion: string | undefined } | undefined {
    const key = `${moduleName}\0${methodName}`;
    if (moduleReturnCache.has(key)) return moduleReturnCache.get(key);
    const prop = resolveCompanionMember(
      checker,
      sourceFile,
      moduleName,
      methodName,
      { allowTypeSymbol: true, ignoreLib: true },
    );
    if (!prop) {
      moduleReturnCache.set(key, undefined);
      return undefined;
    }
    const ret = stageReturnType(prop);
    const res = ret
      ? { type: ret, companion: companionForType(ret) }
      : undefined;
    moduleReturnCache.set(key, res);
    return res;
  }

  // Batch-fetch all pipeline source & stage input types in a single IPC call.
  const prefetchNodes: ts.Node[] = [];
  for (const node of pipelineSourceNodes.values()) {
    if (node.arguments[1]) prefetchNodes.push(node.arguments[1]);
  }
  for (const node of pipelineStageNodes.values()) {
    if (node.arguments[2]) prefetchNodes.push(node.arguments[2]);
  }
  const prefetchedTypes = new Map<ts.Node, Type>();
  if (prefetchNodes.length > 0) {
    const fetched = checker.getTypeAtLocation(prefetchNodes);
    for (let i = 0; i < prefetchNodes.length; i++) {
      prefetchedTypes.set(prefetchNodes[i]!, fetched[i]!);
    }
  }

  const ctx: StageContext = {
    checker,
    sourceFile,
    tolerateUnresolvedStages,
    isShadowed,
    pipelineStageNodes,
    stageResolutions,
    stageInputCompanions,
    bareStageResolutions,
    isDateTimeType,
    companionForType,
    isFunctionType,
    isRecordOrStructType,
    stageReturnType,
    resolveModuleReturnCompanion,
    prefetchedTypes,
  };

  for (const pipeline of pipelines) {
    const stages = unrollPipeline(pipeline);
    const deferredStages = new Set<number>();
    let pipeNode: Expression = pipeline;
    while (pipeNode.kind === "PipelineExpression") {
      if (pipeNode.deferred) {
        deferredStages.add(pipeNode.right.span.start.offset);
      }
      pipeNode = pipeNode.left;
    }
    const s0 = stages[0];
    if (!s0) continue;
    const sourceNode = pipelineSourceNodes.get(s0.span.start.offset);
    const sourceArg = sourceNode?.arguments[1];
    if (!sourceNode || !sourceArg) continue;

    const initialType =
      prefetchedTypes.get(sourceArg) ?? checker.getTypeAtLocation(sourceArg);
    const state: StageState = {
      currentType: initialType,
      currentCompanion: inferInitialCompanion(
        s0,
        pipeline,
        sourceNode,
        initialType,
        ctx,
        schemaNames,
        lookupBindingCompanion,
        isSchemaType,
      ),
    };

    if (
      state.currentCompanion &&
      state.currentCompanion in PIPELINE_COMPANION_CATALOG
    ) {
      companions.set(
        s0.span.start.offset,
        state.currentCompanion as PipelineCompanionModule,
      );
    }

    for (let i = 1; i < stages.length; i++) {
      const stage = stages[i];
      if (!stage) continue;
      try {
        resolveSingleStage(stage, state, deferredStages, ctx);
      } catch (err) {
        if (
          err instanceof PipelineResolutionError &&
          !tolerateUnresolvedStages
        ) {
          pendingDiagnostic ??= err;
          break;
        }
        throw err;
      }
    }

    recordBinding(pipeline, state.currentCompanion);
  }

  return pendingDiagnostic;
}
