import { resolveSchemaUnions } from "./semantic/runtime-unions.js";
import * as Effect from "effect/Effect";
import type { SourceMap } from "magic-string";
export type { SourceMap };
import type { Program, Span } from "./ast/types.js";
import { validateSourcePolicies } from "./compiler/source-policies.js";
export { getPatternDepth } from "./compiler/rules/complexity.js";
import { collectImportedSchemaFacts } from "./compiler/schemas/analysis.js";
import { resolveImportedSchemas } from "./compiler/schemas/imported-schemas.js";
import { walkAst } from "./ast/walk.js";
import { resolveJsInteropNullabilityFlags } from "./compiler/js-interop-nullability.js";
import { collectElidedEffectScopeOffsets } from "./compiler/effect-scope.js";
import {
  applyTypeScriptTransformsWithDeclarations,
  type TransformName,
} from "./compiler/ts-transforms.js";
import { validateOperators } from "./compiler/operator-validation.js";
import { resolveOptionalArguments } from "./compiler/optional-arguments.js";
import { inferPipelineCompanions } from "./compiler/pipelines/companions.js";
import { collectProbeImportSources } from "./compiler/modules/probe-sources.js";
import type { CompilePolicy, DepthPaths } from "./compiler/project-config.js";
import { generateSourceMap } from "./compiler/source-map.js";
import { TypeScriptCompilationContext } from "./compiler/typescript-context.js";
import {
  collectNativeCategories,
  needsNativeCategoryProbe,
} from "./type-probes/native-categories.js";
import {
  runWithProbeSession,
  type TypeScriptProbeContext,
} from "./compiler/typescript7-probe.js";
import { prepareAssemblyScript } from "./compiler/assemblyscript/compilation.js";
import {
  emit,
  type EmitCheckedOptions,
  type EmitterOptions,
} from "./emitter/emitter.js";
import { createElaboratedEmitter } from "./compiler/elaborate.js";
import {
  createCheckedProgram,
  freezeProgramFacts,
  type CheckedProgram,
  type ParsedProgram,
} from "./semantic/checked-program.js";
import {
  bindProgram,
  type BindingTable,
  type BoundSymbol,
  type LexicalScope,
  type ScopeId,
  type ScopeKind,
  type SymbolId,
  type SymbolKind,
  type SymbolNamespace,
} from "./semantic/binder.js";
import { ProgramFacts } from "./semantic/program-facts.js";
import { FunkScriptError, toErrorMessage } from "./errors.js";
import { Lexer, type LexerError } from "./lexer/lexer.js";
import { Parser, type ParseError } from "./parser/parser.js";

export { TypeScriptCompilationContext } from "./compiler/typescript-context.js";
export { TYPE_FEST_DECLARATION } from "./compiler/typescript-intrinsics.js";
export { emit, type EmitCheckedOptions };
export type { TransformName };
export { bindProgram };
export {
  evaluateCoreProgram,
  InterpreterError,
  runCoreExport,
  type CoreEffect,
  type CoreExit,
  type CoreFunction,
  type CoreLayer,
  type CoreService,
  type CoreValue,
} from "./semantic/interpreter.js";
export type {
  BindingTable,
  BoundSymbol,
  LexicalScope,
  ScopeId,
  ScopeKind,
  SymbolId,
  SymbolKind,
  SymbolNamespace,
};
export type {
  CallSemantics,
  CheckedProgram,
  GeneratedCode,
  ImmutableProgramFacts,
  ParsedProgram,
  PipelineSemantics,
  SchemaSemantics,
} from "./semantic/checked-program.js";

export interface CompilerPassTiming {
  schemaFactsMs: number;
  pipelineInferenceMs: number;
  optionalArgumentsMs: number;
}

export interface CompileOptions extends CompilePolicy, DepthPaths {
  sourcemap?: boolean | undefined;
  /** Restrict authored source to Effect ecosystem imports and explicit Effect APIs. */
  effectOnly?: boolean | undefined;
  /** Directories governed by the Effect-only policy, relative to policyRoot. */
  effectOnlyDirectories?: string[] | undefined;
  allowEarlyReturnsPaths?: string[] | undefined;
  policyRoot?: string | undefined;
  outputFile?: string | undefined;
  context?: TypeScriptCompilationContext | undefined;
  /** In-memory source files, keyed by absolute path, for cross-module analysis. */
  virtualSources?: ReadonlyMap<string, string> | undefined;
  /** Return compiler pipeline metadata without emitting a TypeScript program. @internal */
  pipelineAnalysisOnly?: boolean | undefined;
  /** Absolute source path when the displayed filename is project-relative. */
  sourcePath?: string | undefined;
  /** Preserve direct FunkScript specifiers for runtime loaders. @internal */
  preserveFunImports?: boolean | undefined;
  /** Accumulate compiler pass timings for diagnostic benchmarks. @internal */
  passTiming?: CompilerPassTiming | undefined;
  /** Reuse already collected imports for editor probes. @internal */
  probeSources?:
    | {
        virtualSources: ReadonlyMap<string, string>;
        auxiliary: ReadonlyMap<string, string>;
      }
    | undefined;
  /** Enable post-emit optimization passes (scope elision, Effect.fn flattening). Defaults to true. */
  optimize?: boolean | undefined;
  /** Disable specific post-emit transforms for differential verification. @internal */
  disableTransforms?: readonly TransformName[] | undefined;
  /** Supply a retained native project for optional-argument analysis. @internal */
  optionalArgumentContext?: TypeScriptProbeContext | undefined;
}

export interface CompileResult {
  source: string;
  ast: Program;
  typescript: string;
  targetExtension: string;
  /** Type-directed pipeline stage resolution produced by the compiler pass. */
  pipelineStageResolutions: ReadonlyMap<
    number,
    import("./emitter/emitter.js").StageResolution
  >;
  /** Inferred input companion for each pipeline stage offset. */
  pipelineStageInputCompanions: ReadonlyMap<number, string>;
  /** Qualified stages whose receiver type allows the equivalent bare form. */
  barePipelineStageResolutions: ReadonlyMap<
    number,
    import("./emitter/emitter.js").StageResolution
  >;
  /**
   * Callback-bearing contracts for which no checked decoder was generated.
   * @internal
   */
  checkedDecoderSkips?: ReadonlyMap<
    string,
    import("./semantic/record-contracts.js").CheckedDecoderSkip
  >;
  map?: SourceMap | undefined;
  sourcemap?: SourceMap | undefined;
}

export class CompilerError extends FunkScriptError {
  readonly _tag = "CompilerError";
  constructor(
    public override readonly message: string,
    public readonly error: LexerError | ParseError | Error,
    source?: string,
  ) {
    const span = "span" in error ? (error as { span?: Span }).span : undefined;
    super(message, span, source);
    this.name = "CompilerError";
  }
}

function compilerFailure(source: string, error: unknown): CompilerError {
  return new CompilerError(
    toErrorMessage(error),
    error instanceof Error ? error : new Error(String(error)),
    source,
  );
}

function parseSource(
  source: string,
  filename: string,
  options?: CompileOptions,
) {
  return Effect.try({
    try: () => {
      const tokens = new Lexer(source, filename).tokenize();
      const ast = new Parser(tokens, filename, source).parse();
      validateSourcePolicies(ast, filename, options);
      return ast;
    },
    catch: (error) => compilerFailure(source, error),
  });
}

/** Parse FunkScript source into a ParsedProgram ready for semantic analysis. */
export const parse = (
  source: string,
  filename: string = "<anonymous>",
  options?: CompileOptions,
): Effect.Effect<ParsedProgram, CompilerError> =>
  Effect.map(parseSource(source, filename, options), (ast) => ({
    ast,
    source,
    filename,
  }));

export type AnalyzeOptions = Pick<
  CompileOptions,
  | "sourcePath"
  | "context"
  | "virtualSources"
  | "probeSources"
  | "optionalArgumentContext"
  | "passTiming"
  | "optimize"
  | "disableTransforms"
>;

function resolveAnalysisContext(
  parsed: ParsedProgram,
  options?: AnalyzeOptions,
) {
  const effectivePath = options?.sourcePath ?? parsed.filename;
  const context =
    options?.context ?? new TypeScriptCompilationContext(effectivePath);
  context.setFilename(effectivePath);
  const probeSources =
    options?.probeSources ??
    collectProbeImportSources(
      effectivePath,
      parsed.source,
      options?.virtualSources,
      parsed.ast,
    );
  const auxiliarySources = new Map([
    ...probeSources.auxiliary,
    ...context.getAuxiliarySources(),
  ]);
  context.setAuxiliarySources(auxiliarySources);
  return {
    effectivePath,
    context,
    virtualSources: probeSources.virtualSources,
    auxiliarySources,
  };
}

function buildCheckedProgram(
  parsed: ParsedProgram,
  options?: AnalyzeOptions,
): { checked: CheckedProgram; context: TypeScriptCompilationContext } {
  const { effectivePath, context, virtualSources, auxiliarySources } =
    resolveAnalysisContext(parsed, options);
  const passTiming = options?.passTiming;

  const schemaFactsStart = passTiming ? performance.now() : 0;
  const schemaFacts = collectImportedSchemaFacts(
    parsed.ast,
    effectivePath,
    context,
    virtualSources,
  );
  const resolvedAst = resolveSchemaUnions(
    parsed.ast,
    schemaFacts.importedSchemaKinds,
  ).program;
  if (passTiming)
    passTiming.schemaFactsMs += performance.now() - schemaFactsStart;

  const pipelineStart = passTiming ? performance.now() : 0;
  const {
    pipelineCompanions,
    stageResolutions,
    stageInputCompanions,
    bareStageResolutions,
    directCallResolutions,
    constructorCalls,
    schemaCodecMembers,
  } = inferPipelineCompanions(resolvedAst, context, schemaFacts, false);
  if (passTiming)
    passTiming.pipelineInferenceMs += performance.now() - pipelineStart;

  const factsInput = {
    pipelineCompanions,
    pipelineStageInputCompanions: stageInputCompanions,
    stageResolutions,
    directCallResolutions,
    constructorCalls,
    schemaCodecMembers,
    ...schemaFacts,
  };
  validateOperators({
    ast: resolvedAst,
    source: parsed.source,
    context,
    facts: factsInput,
  });

  const importedSchemas = resolveImportedSchemas(resolvedAst, context);
  const currentSource = context.getCurrentSource();
  const nativeCategories =
    currentSource && needsNativeCategoryProbe(resolvedAst)
      ? collectNativeCategories(context, currentSource, resolvedAst)
      : undefined;

  const bindings = bindProgram(resolvedAst);
  const programFacts = freezeProgramFacts(
    new ProgramFacts(resolvedAst.body, {
      ...schemaFacts,
      validateImportedGenericSchemas: true,
    }),
  );

  const probeOptions: EmitterOptions = {
    ...factsInput,
    facts: programFacts,
    importedSchemas,
    validateImportedGenericSchemas: true,
    nativeCategories,
  };
  const optionalArgumentsStart = passTiming ? performance.now() : 0;
  const optionalResolutions = resolveOptionalArguments(
    resolvedAst,
    context,
    probeOptions,
    effectivePath,
    virtualSources,
    options?.optionalArgumentContext,
    auxiliarySources,
  );
  if (passTiming)
    passTiming.optionalArgumentsMs +=
      performance.now() - optionalArgumentsStart;

  const shouldCheckEffectScopeElision =
    options?.optimize !== false &&
    !options?.disableTransforms?.includes("effectScopeElision");
  let hasJsExpression = false;
  let hasScopedEffectBlock = false;
  walkAst(resolvedAst, (node) => {
    if (node.kind === "JsExpression") hasJsExpression = true;
    if (
      shouldCheckEffectScopeElision &&
      node.kind === "EffectBlockExpression" &&
      !node.unscoped
    ) {
      hasScopedEffectBlock = true;
    }
  });
  let jsInteropNullability:
    | ReadonlyMap<
        number,
        import("./semantic/checked-program.js").JsInteropNullabilityFlag
      >
    | undefined;
  let elidedEffectScopeOffsets: ReadonlySet<number> | undefined;
  if (hasJsExpression || hasScopedEffectBlock) {
    const probeEmitter = createElaboratedEmitter(resolvedAst, undefined, {
      ...probeOptions,
      bindingTable: bindings,
      markEffectScopes: hasScopedEffectBlock,
      forwardOptionalArguments: optionalResolutions.arguments,
      forwardNullArguments: optionalResolutions.nullArguments,
      forwardOptionalProperties: optionalResolutions.properties,
      forwardNullProperties: optionalResolutions.nullProperties,
    });
    const probeTs = probeEmitter.emit();
    if (hasJsExpression && probeEmitter.generatedJsInteropName) {
      jsInteropNullability = resolveJsInteropNullabilityFlags(
        probeTs,
        context,
        probeEmitter.generatedJsInteropName,
        probeEmitter.jsInteropOffsets,
      );
    }
    if (hasScopedEffectBlock) {
      elidedEffectScopeOffsets = collectElidedEffectScopeOffsets(
        probeTs,
        context,
      );
    }
  }

  const checked = createCheckedProgram({
    program: resolvedAst,
    source: parsed.source,
    filename: parsed.filename,
    bindings,
    facts: programFacts,
    pipelines: {
      companions: pipelineCompanions,
      stageResolutions,
      stageInputCompanions,
      bareStageResolutions,
      directCallResolutions,
    },
    calls: {
      constructorCalls,
      schemaCodecMembers,
      forwardOptionalArguments: optionalResolutions.arguments,
      forwardNullArguments: optionalResolutions.nullArguments,
      forwardOptionalProperties: optionalResolutions.properties,
      forwardNullProperties: optionalResolutions.nullProperties,
      jsInteropNullability,
      elidedEffectScopeOffsets,
    },
    schemas: {
      importedSchemas,
      importedRecordFunctions: schemaFacts.importedRecordFunctions,
      importedDataSchemas: schemaFacts.importedDataSchemas,
      importedSchemaKinds: schemaFacts.importedSchemaKinds,
      importedRecordContracts: schemaFacts.importedRecordContracts,
      importedIdentitySchemas: schemaFacts.importedIdentitySchemas,
      importedGenericDataSchemas: schemaFacts.importedGenericDataSchemas,
      importedGenericContracts: schemaFacts.importedGenericContracts,
      importedSchemaFields: schemaFacts.importedSchemaFields,
      importedNullishSchemas: schemaFacts.importedNullishSchemas,
      importedTaggedUnionVariants: schemaFacts.importedTaggedUnionVariants,
      importedServices: schemaFacts.importedServices,
    },
    nativeCategories,
  });

  return { checked, context };
}

/**
 * Run all semantic analysis and TypeScript probe passes on a ParsedProgram
 * to produce an immutable CheckedProgram contract.
 */
export const analyze = (
  parsed: ParsedProgram,
  options?: AnalyzeOptions,
): Effect.Effect<CheckedProgram, CompilerError> =>
  Effect.try({
    try: () =>
      runWithProbeSession(() => buildCheckedProgram(parsed, options).checked),
    catch: (error) => compilerFailure(parsed.source, error),
  });

function prepareKernels(ast: Program, filename: string, source: string) {
  const blocks = ast.body.filter((decl) => decl.kind === "AsDeclaration");
  if (!blocks.length) return Effect.void;
  return Effect.tryPromise({
    try: async () => {
      for (const block of blocks) await prepareAssemblyScript(block, filename);
    },
    catch: (error) => compilerFailure(source, error),
  });
}

/**
 * Compiles FunkScript source code directly to TypeScript code as an Effect.
 */
export const compileString = (
  source: string,
  filename: string = "<anonymous>",
  options?: CompileOptions,
): Effect.Effect<CompileResult, CompilerError> =>
  Effect.gen(function* () {
    const initialAst = yield* parseSource(source, filename, options);
    yield* prepareKernels(initialAst, options?.sourcePath ?? filename, source);
    return yield* Effect.try({
      try: () => {
        const parsed: ParsedProgram = { ast: initialAst, source, filename };
        if (options?.pipelineAnalysisOnly) {
          const { effectivePath, context, virtualSources } =
            resolveAnalysisContext(parsed, options);
          const passTiming = options?.passTiming;
          const schemaFactsStart = passTiming ? performance.now() : 0;
          const schemaFacts = collectImportedSchemaFacts(
            parsed.ast,
            effectivePath,
            context,
            virtualSources,
          );
          const resolvedAst = resolveSchemaUnions(
            parsed.ast,
            schemaFacts.importedSchemaKinds,
          ).program;
          if (passTiming)
            passTiming.schemaFactsMs += performance.now() - schemaFactsStart;
          const pipelineStart = passTiming ? performance.now() : 0;
          const {
            stageResolutions,
            stageInputCompanions,
            bareStageResolutions,
          } = inferPipelineCompanions(resolvedAst, context, schemaFacts, true);
          if (passTiming)
            passTiming.pipelineInferenceMs += performance.now() - pipelineStart;
          return {
            source,
            ast: resolvedAst,
            typescript: "",
            targetExtension: filename.endsWith(".funx") ? ".tsx" : ".ts",
            pipelineStageResolutions: stageResolutions,
            pipelineStageInputCompanions: stageInputCompanions,
            barePipelineStageResolutions: bareStageResolutions,
          };
        }

        return runWithProbeSession(() => {
          const { checked, context } = buildCheckedProgram(parsed, options);
          const emitOptions: EmitCheckedOptions = {
            modularEffectImports: options?.modularEffectImports,
            preserveFunImports: options?.preserveFunImports,
            optimize: options?.optimize,
            disableTransforms: options?.disableTransforms,
          };
          const generated = emit(checked, emitOptions);
          // When buildCheckedProgram already proved which effect blocks require a
          // Scope and the source contains no explicit `.scoped` calls, skip the
          // redundant post-emit effectScopeElision TS7 probe.
          const skipRedundantScopeTransform =
            checked.calls.elidedEffectScopeOffsets !== undefined &&
            !source.includes("scoped");
          const disableTransforms = skipRedundantScopeTransform
            ? [
                ...(options?.disableTransforms ?? []),
                "effectScopeElision" as const,
              ]
            : options?.disableTransforms;
          const transformed = applyTypeScriptTransformsWithDeclarations(
            generated.typescript,
            context,
            generated.declarationOutputs ?? [],
            {
              optimize: options?.optimize,
              disableTransforms,
            },
          );
          const emitted = transformed.typescript;
          const shebang = source.startsWith("#!")
            ? source.includes("\n")
              ? source.slice(0, source.indexOf("\n") + 1)
              : `${source}\n`
            : "";
          const typescript = shebang ? shebang + emitted : emitted;
          const targetExtension = generated.targetExtension;

          const map =
            (options?.sourcemap ?? true)
              ? generateSourceMap(
                  source,
                  filename,
                  typescript,
                  checked.program,
                  transformed.declarationOutputs,
                  options?.outputFile,
                )
              : undefined;

          return {
            source,
            ast: checked.program,
            typescript,
            targetExtension,
            pipelineStageResolutions: checked.pipelines.stageResolutions,
            pipelineStageInputCompanions:
              checked.pipelines.stageInputCompanions,
            barePipelineStageResolutions:
              checked.pipelines.bareStageResolutions,
            checkedDecoderSkips: generated.checkedDecoderSkips,
            map,
            sourcemap: map,
          };
        });
      },
      catch: (error) => compilerFailure(source, error),
    });
  });

/**
 * Parses and checks a FunkScript source string.
 */
export const checkString = (
  source: string,
  filename: string = "<anonymous>",
  options?: CompilePolicy &
    Pick<
      CompileOptions,
      keyof DepthPaths | "policyRoot" | "effectOnly" | "allowEarlyReturnsPaths"
    >,
): Effect.Effect<Program, CompilerError> =>
  parseSource(source, filename, options);
