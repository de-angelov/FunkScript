import { resolveSchemaUnions } from "./compiler/schemas/runtime-unions.js";
import * as Effect from "effect/Effect";
import type { SourceMap } from "magic-string";
export type { SourceMap };
import type { Program, Span } from "./ast/types.js";
import { validateSourcePolicies } from "./compiler/source-policies.js";
export { getPatternDepth } from "./compiler/rules/complexity.js";
import { collectImportedSchemaFacts } from "./compiler/schemas/analysis.js";
import { resolveImportedSchemas } from "./compiler/schemas/imported-schemas.js";
import { applyJsInteropNullability } from "./compiler/js-interop-nullability.js";
import { applyEffectScopeElision } from "./compiler/effect-scope.js";
import { applyEffectFnFlattening } from "./compiler/effect-fn-flatten.js";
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
import type { TypeScriptProbeContext } from "./compiler/typescript7-probe.js";
import { prepareAssemblyScript } from "./compiler/assemblyscript/compilation.js";
import { Emitter, type EmitterOptions } from "./emitter/emitter.js";
import { FunkScriptError, toErrorMessage } from "./errors.js";
import { Lexer, type LexerError } from "./lexer/lexer.js";
import { Parser, type ParseError } from "./parser/parser.js";

export { TypeScriptCompilationContext } from "./compiler/typescript-context.js";
export { TYPE_FEST_DECLARATION } from "./compiler/typescript-intrinsics.js";

export interface CompilerPassTiming {
  schemaFactsMs: number;
  pipelineInferenceMs: number;
  optionalArgumentsMs: number;
}

export interface CompileOptions extends CompilePolicy, DepthPaths {
  sourcemap?: boolean;
  /** Restrict authored source to Effect ecosystem imports and explicit Effect APIs. */
  effectOnly?: boolean;
  /** Directories governed by the Effect-only policy, relative to policyRoot. */
  effectOnlyDirectories?: string[];
  allowEarlyReturnsPaths?: string[];
  policyRoot?: string;
  outputFile?: string;
  context?: TypeScriptCompilationContext;
  /** In-memory source files, keyed by absolute path, for cross-module analysis. */
  virtualSources?: ReadonlyMap<string, string>;
  /** Return compiler pipeline metadata without emitting a TypeScript program. @internal */
  pipelineAnalysisOnly?: boolean;
  /** Absolute source path when the displayed filename is project-relative. */
  sourcePath?: string;
  /** Preserve direct FunkScript specifiers for runtime loaders. @internal */
  preserveFunImports?: boolean;
  /** Accumulate compiler pass timings for diagnostic benchmarks. @internal */
  passTiming?: CompilerPassTiming;
  /** Reuse already collected imports for editor probes. @internal */
  probeSources?: {
    virtualSources: ReadonlyMap<string, string>;
    auxiliary: ReadonlyMap<string, string>;
  };
  /** Supply a retained native project for optional-argument analysis. @internal */
  optionalArgumentContext?: TypeScriptProbeContext;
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
    import("./compiler/record-contracts.js").CheckedDecoderSkip
  >;
  map?: SourceMap;
  sourcemap?: SourceMap;
}

export class CompilerError extends FunkScriptError {
  readonly _tag = "CompilerError";
  constructor(
    public readonly message: string,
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
    let ast = yield* parseSource(source, filename, options);
    yield* prepareKernels(ast, options?.sourcePath ?? filename, source);
    return yield* Effect.try({
      try: () => {
        // 3. Emit TypeScript
        const context =
          options?.context ??
          new TypeScriptCompilationContext(options?.sourcePath ?? filename);
        context.setFilename(options?.sourcePath ?? filename);
        const probeSources =
          options?.probeSources ??
          collectProbeImportSources(
            options?.sourcePath ?? filename,
            source,
            options?.virtualSources,
            ast,
          );
        const auxiliarySources = new Map([
          ...probeSources.auxiliary,
          ...context.getAuxiliarySources(),
        ]);
        context.setAuxiliarySources(auxiliarySources);
        const virtualSources = probeSources.virtualSources;
        const passTiming = options?.passTiming;
        const schemaFactsStart = passTiming ? performance.now() : 0;
        const schemaFacts = collectImportedSchemaFacts(
          ast,
          options?.sourcePath ?? filename,
          context,
          virtualSources,
        );
        ast = resolveSchemaUnions(ast, schemaFacts.importedSchemaKinds).program;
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
        } = inferPipelineCompanions(
          ast,
          context,
          schemaFacts,
          options?.pipelineAnalysisOnly,
        );
        if (passTiming)
          passTiming.pipelineInferenceMs += performance.now() - pipelineStart;
        if (options?.pipelineAnalysisOnly) {
          return {
            source,
            ast,
            typescript: "",
            targetExtension: filename.endsWith(".funx") ? ".tsx" : ".ts",
            pipelineStageResolutions: stageResolutions,
            pipelineStageInputCompanions: stageInputCompanions,
            barePipelineStageResolutions: bareStageResolutions,
          };
        }
        const facts = {
          pipelineCompanions,
          pipelineStageInputCompanions: stageInputCompanions,
          stageResolutions,
          directCallResolutions,
          constructorCalls,
          schemaCodecMembers,
          ...schemaFacts,
        };
        validateOperators({ ast, source, context, facts });
        const importedSchemas = resolveImportedSchemas(ast, context);
        const currentSource = context.getCurrentSource();
        const emitterOptions: EmitterOptions = {
          ...facts,
          importedSchemas,
          validateImportedGenericSchemas: true,
          modularEffectImports: options?.modularEffectImports,
          preserveFunImports: options?.preserveFunImports,
          nativeCategories:
            currentSource && needsNativeCategoryProbe(ast)
              ? collectNativeCategories(context, currentSource)
              : undefined,
        };
        const optionalArgumentsStart = passTiming ? performance.now() : 0;
        const optionalResolutions = resolveOptionalArguments(
          ast,
          context,
          emitterOptions,
          options?.sourcePath ?? filename,
          virtualSources,
          options?.optionalArgumentContext,
          auxiliarySources,
        );
        if (passTiming)
          passTiming.optionalArgumentsMs +=
            performance.now() - optionalArgumentsStart;
        emitterOptions.forwardOptionalArguments = optionalResolutions.arguments;
        emitterOptions.forwardNullArguments = optionalResolutions.nullArguments;
        emitterOptions.forwardOptionalProperties =
          optionalResolutions.properties;
        emitterOptions.forwardNullProperties =
          optionalResolutions.nullProperties;
        const emitter = new Emitter(ast, undefined, emitterOptions);
        const generated = emitter.emit();
        const emitted = applyEffectFnFlattening(
          applyEffectScopeElision(
            applyJsInteropNullability(
              generated,
              context,
              emitter.generatedJsInteropName,
            ),
            context,
          ),
          context,
        );
        const shebang = source.startsWith("#!")
          ? source.includes("\n")
            ? source.slice(0, source.indexOf("\n") + 1)
            : `${source}\n`
          : "";
        const typescript = shebang ? shebang + emitted : emitted;
        const targetExtension = filename.endsWith(".funx") ? ".tsx" : ".ts";

        const map =
          (options?.sourcemap ?? true)
            ? generateSourceMap(
                source,
                filename,
                typescript,
                ast,
                emitterOptions,
                options?.outputFile,
              )
            : undefined;

        return {
          source,
          ast,
          typescript,
          targetExtension,
          pipelineStageResolutions: stageResolutions,
          pipelineStageInputCompanions: stageInputCompanions,
          barePipelineStageResolutions: bareStageResolutions,
          checkedDecoderSkips: emitter.checkedDecoderSkips,
          map,
          sourcemap: map,
        };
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
