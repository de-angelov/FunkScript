import * as Effect from "effect/Effect";
import type { SourceMap } from "magic-string";
export type { SourceMap };
import * as fs from "node:fs";
import * as path from "node:path";
import {
  type BindingTarget,
  type MemberExpression,
  type Pattern,
  type Program,
  type Span,
} from "./ast/types.js";
import { walkAst } from "./ast/walk.js";
import { collectImportedSchemaFacts } from "./compiler/schemas/analysis.js";
import { resolveImportedSchemas } from "./compiler/schemas/imported-schemas.js";
import { applyJsInteropNullability } from "./compiler/js-interop-nullability.js";
import { applyEffectScopeElision } from "./compiler/effect-scope.js";
import { applyEffectFnFlattening } from "./compiler/effect-fn-flatten.js";
import { validateBooleanOperators } from "./compiler/boolean-operators.js";
import { validateNumericComparisons } from "./compiler/numeric-comparisons.js";
import { validateStringConversions } from "./compiler/string-conversions.js";
import { resolveOptionalArguments } from "./compiler/optional-arguments.js";
import { inferPipelineCompanions } from "./compiler/pipelines/companions.js";
import { collectProbeImportSources } from "./compiler/modules/probe-sources.js";
import {
  DEFAULT_MAX_MATCH_DEPTH,
  isPathPolicyEnabled,
} from "./compiler/project-config.js";
import {
  checkMatchDepth,
  EFFECT_RETURN_BIND_ACTION,
  EFFECT_RETURN_BIND_MESSAGE,
} from "./compiler/rules/control-flow.js";
import { generateSourceMap } from "./compiler/source-map.js";
import { TypeScriptCompilationContext } from "./compiler/typescript-context.js";
import type { TypeScriptProbeContext } from "./compiler/typescript7-probe.js";
import { prepareAssemblyScript } from "./emitter/assemblyscript.js";
import { Emitter, type EmitterOptions } from "./emitter/emitter.js";
import { PIPELINE_COMPANION_CATALOG } from "./compiler/pipelines/catalog.js";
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

export interface CompileOptions {
  sourcemap?: boolean;
  /** Reject raw TypeScript escapes in FunkScript source. */
  noTs?: boolean;
  /** Reject authored references to globalThis. */
  noGlobalThis?: boolean;
  /** Enforce bare pipeline stages for known companions instead of redundant Module.method prefixes. */
  barePipelines?: boolean;
  /** Reject deeply nested destructuring patterns exceeding maxDestructureDepth (defaults to 2). */
  noDeepDestructure?: boolean;
  /** Directories governed by the noDeepDestructure policy, relative to policyRoot. */
  noDeepDestructurePaths?: string[];
  /** Maximum destructuring depth allowed (defaults to 2 when noDeepDestructure is active). */
  maxDestructureDepth?: number;
  /** Maximum match nesting in arm bodies. Zero disables the depth limit. */
  maxMatchDepth?: number;
  /** Restrict authored source to Effect ecosystem imports and explicit Effect APIs. */
  effectOnly?: boolean;
  /** Directories governed by the Effect-only policy, relative to policyRoot. */
  effectOnlyDirectories?: string[];
  /** Allow unfinished typed holes ('???') during compilation (defaults to false; holes fail build by default). */
  allowHoles?: boolean;
  /** Allow early returns ('when (...) =>') during compilation (defaults to false). */
  allowEarlyReturns?: boolean;
  allowEarlyReturnsPaths?: string[];
  /** Allow the final-effect shorthand `=> name <- operation()` (defaults to true). */
  allowEffectReturnBind?: boolean;
  policyRoot?: string;
  outputFile?: string;
  context?: TypeScriptCompilationContext;
  /** In-memory source files, keyed by absolute path, for cross-module analysis. */
  virtualSources?: ReadonlyMap<string, string>;
  /** Return compiler pipeline metadata without emitting a TypeScript program. @internal */
  pipelineAnalysisOnly?: boolean;
  /** Absolute source path when the displayed filename is project-relative. */
  sourcePath?: string;
  /** Emit modular subpath imports (e.g. 'effect/Effect', 'effect/Option') instead of barrel imports from 'effect'. */
  modularEffectImports?: boolean;
  /** Export compatibility decoders even without local references (default true). */
  exportFromUnknown?: boolean;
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

/** Reject authored raw TypeScript escapes and banned legacy/unsafe types. */
function validateNoBannedTypes(ast: Program): void {
  walkAst(ast, (node) => {
    if (
      (node.kind === "SchemaDeclaration" ||
        node.kind === "ErrorDeclaration" ||
        node.kind === "ServiceDeclaration") &&
      node.id.name === "JSNullish"
    ) {
      throw new FunkScriptError(
        "'JSNullish' is a built-in interop type and cannot be redeclared",
        node.span,
      );
    }
    if (node.kind === "ImportDeclaration") {
      if (
        node.defaultBinding?.name === "JSNullish" ||
        node.namespaceBinding?.name === "JSNullish" ||
        node.specifiers.some(
          (specifier) => specifier.local.name === "JSNullish",
        )
      ) {
        throw new FunkScriptError(
          "'JSNullish' is a built-in interop type and cannot be imported as a local name",
          node.span,
        );
      }
    }
    if (node.kind === "TypeReferenceNode") {
      const typeName = node.name.name;
      if (typeName === "Any") {
        throw new FunkScriptError(
          "The 'Any' type is disabled in FunkScript; use 'Unknown' and decode with Schema, or specify a concrete type",
          node.span,
        );
      }
      if (typeName === "Unit") {
        throw new FunkScriptError(
          "The 'Unit' type has been unified to 'Void' in FunkScript; use 'Void' instead",
          node.span,
        );
      }
      if (typeName === "Null") {
        throw new FunkScriptError(
          "The 'Null' type is disabled in FunkScript; model absence using 'Option<T>' instead",
          node.span,
        );
      }
      if (typeName === "Undefined") {
        throw new FunkScriptError(
          "The 'Undefined' type is disabled in FunkScript; model absence using 'Option<T>' instead",
          node.span,
        );
      }
    }
  });
}

/** Reject unfinished typed holes ('???') unless allowHoles is explicitly enabled. */
function validateNoHoles(ast: Program): void {
  walkAst(ast, (node) => {
    if (node.kind === "TypedHole") {
      const label = node.label || "???";
      throw new FunkScriptError(
        `Typed hole '${label}' is unfinished code. Implement this expression before building or type-checking.`,
        node.span,
      );
    }
  });
}

function validateSourcePolicies(
  ast: Program,
  filename: string,
  options?: CompileOptions,
) {
  validateNoBannedTypes(ast);
  validateMatchDepth(ast, options?.maxMatchDepth);
  if (!options?.allowHoles) validateNoHoles(ast);
  const allowEarlyReturns =
    options?.allowEarlyReturns ||
    isPathPolicyEnabled(
      options?.allowEarlyReturnsPaths,
      options?.policyRoot ?? process.cwd(),
      filename,
    );
  if (!allowEarlyReturns) validateNoEarlyReturns(ast);
  if (options?.allowEffectReturnBind === false) {
    walkAst(ast, (node) => {
      if (node.kind === "EffectBlockExpression" && node.hasReturnBind) {
        throw new FunkScriptError(
          `${EFFECT_RETURN_BIND_MESSAGE} ${EFFECT_RETURN_BIND_ACTION}`,
          node.body.at(-1)?.span ?? node.span,
        );
      }
    });
  }
  if (options?.effectOnly) validateEffectOnly(ast, options, filename);
  else if (options?.noTs) validateNoTs(ast);
  if (options?.noGlobalThis) validateNoGlobalThis(ast);
  if (options?.barePipelines) validateBarePipelines(ast);
  const isDeepDestructureRestricted =
    options?.noDeepDestructure ||
    isPathPolicyEnabled(
      options?.noDeepDestructurePaths,
      options?.policyRoot ?? process.cwd(),
      filename,
    );
  const effectiveMaxDepth =
    options?.maxDestructureDepth ??
    (isDeepDestructureRestricted ? 2 : undefined);
  if (effectiveMaxDepth !== undefined) {
    validateMaxDestructureDepth(ast, effectiveMaxDepth);
  }
}

function validateMatchDepth(ast: Program, max = DEFAULT_MAX_MATCH_DEPTH) {
  checkMatchDepth(
    ast,
    max,
    (span, _code, message, _category, _explanation, action) => {
      throw new FunkScriptError([message, action].join(" "), span ?? ast.span);
    },
  );
}

/** Reject early returns ('when (...) =>') unless allowEarlyReturns is explicitly enabled. */
function validateNoEarlyReturns(ast: Program): void {
  walkAst(ast, (node) => {
    if (node.kind === "WhenStatement" && node.isEarlyReturn) {
      throw new FunkScriptError(
        "Early returns ('when (...) =>') are disabled by default; use 'match' for conditional branching or 'effect' blocks for sequential workflows, or enable 'allowEarlyReturns' in funkscript.config.fun",
        node.span,
      );
    }
  });
}

function validateNoTs(ast: Program): void {
  walkAst(ast, (node) => {
    if (
      node.kind === "TsEscapeDeclaration" ||
      node.kind === "TsEscapeExpression" ||
      node.kind === "TsEscapeTypeNode"
    ) {
      throw new FunkScriptError(
        "TypeScript escapes are disabled by --no-ts; write this code in FunkScript",
        node.span,
      );
    }
    if (node.kind === "AsDeclaration") {
      throw new FunkScriptError(
        "AssemblyScript blocks are disabled by --no-ts; write this code in FunkScript",
        node.span,
      );
    }
  });
}

/** Block globalThis references in authored AST, without matching property names or strings. */
function validateNoGlobalThis(ast: Program): void {
  walkAst(ast, (node, parent, property) => {
    if (
      (node.kind === "MemberExpression" || node.kind === "IndexExpression") &&
      (node.object.kind === "Identifier" ||
        node.object.kind === "UpperIdentifier") &&
      ["window", "self", "global"].includes(node.object.name)
    ) {
      const member =
        node.kind === "MemberExpression"
          ? node.property.name
          : node.index.kind === "StringLiteral"
            ? node.index.parts
                .map((part) =>
                  part.kind === "StringRawPart" ? part.value : "",
                )
                .join("")
            : undefined;
      if (member === "globalThis")
        throw new FunkScriptError(
          "globalThis is disabled by project policy; use explicit FunkScript imports and interop",
          node.span,
        );
    }
    const isPropertyName =
      (parent?.kind === "MemberExpression" && property === "property") ||
      (parent?.kind === "FieldEntry" && property === "key") ||
      (parent?.kind === "RecordTypeField" && property === "name") ||
      (parent?.kind === "RecordFieldSchema" && property === "name") ||
      (parent?.kind === "RecordPatternField" &&
        property === "key" &&
        Boolean(parent.pattern));
    if (
      node.kind === "Identifier" &&
      node.name === "globalThis" &&
      !isPropertyName
    ) {
      throw new FunkScriptError(
        "globalThis is disabled by project policy; use explicit FunkScript imports and interop",
        node.span,
      );
    }
  });
}

/** Calculate the structural destructuring depth of a pattern or binding target. */
export function getPatternDepth(
  pattern: Pattern | BindingTarget | undefined | null,
): number {
  if (!pattern) return 0;
  switch (pattern.kind) {
    case "Identifier":
    case "UpperIdentifier":
    case "WildcardPattern":
    case "LiteralPattern":
    case "VariablePattern":
      return 0;
    case "RestPattern":
      return getPatternDepth(pattern.argument);
    case "OrPattern":
      return pattern.patterns.reduce(
        (max, p) => Math.max(max, getPatternDepth(p)),
        0,
      );
    case "ArrayPattern": {
      if (pattern.elements.length === 0) return 0;
      let maxChild = 0;
      for (const el of pattern.elements) {
        if (el) maxChild = Math.max(maxChild, getPatternDepth(el));
      }
      return 1 + maxChild;
    }
    case "RecordPattern": {
      if (pattern.fields.length === 0) return 0;
      let maxChild = 0;
      for (const field of pattern.fields) {
        if (field.pattern) {
          maxChild = Math.max(maxChild, getPatternDepth(field.pattern));
        }
      }
      return 1 + maxChild;
    }
    case "ConstructorPattern": {
      if (pattern.args.length === 0) return 0;
      let maxChild = 0;
      for (const arg of pattern.args) {
        maxChild = Math.max(maxChild, getPatternDepth(arg));
      }
      return 1 + maxChild;
    }
    default:
      return 0;
  }
}

/** Block deeply nested destructuring patterns when noDeepDestructure or maxDestructureDepth is active. */
function validateMaxDestructureDepth(ast: Program, maxDepth: number): void {
  const checkDepth = (
    pattern: Pattern | BindingTarget | undefined | null,
    span?: Span,
  ) => {
    if (!pattern) return;
    const depth = getPatternDepth(pattern);
    if (depth > maxDepth) {
      throw new FunkScriptError(
        `Destructuring depth of ${depth} exceeds the maximum allowed depth of ${maxDepth} (configured via 'maxDestructureDepth' / 'noDeepDestructure')`,
        span ?? pattern.span,
      );
    }
  };

  walkAst(ast, (node) => {
    if (node.kind === "BindingDeclaration") {
      checkDepth(node.id, node.id.span);
    } else if (node.kind === "Parameter") {
      checkDepth(node.name, node.name.span);
    } else if (node.kind === "MatchArm") {
      checkDepth(node.pattern, node.pattern.span);
    } else if (node.kind === "EffectBindStatement") {
      checkDepth(node.id, node.id.span);
    }
  });
}

/** Block redundant companion prefixes in pipeline stages when barePipelines policy is active. */
function validateBarePipelines(ast: Program): void {
  walkAst(ast, (node) => {
    if (node.kind === "PipelineExpression") {
      const stage = node.right;
      let target: MemberExpression | null = null;
      if (stage.kind === "MemberExpression") {
        target = stage;
      } else if (
        stage.kind === "CallExpression" &&
        stage.callee.kind === "MemberExpression"
      ) {
        target = stage.callee;
      }
      if (
        target &&
        target.object.kind === "UpperIdentifier" &&
        target.property.kind === "Identifier"
      ) {
        const modName = target.object.name;
        const methodName = target.property.name;
        const catalogEntries = (
          PIPELINE_COMPANION_CATALOG as Record<string, readonly string[]>
        )[modName];
        if (catalogEntries && catalogEntries.includes(methodName)) {
          throw new FunkScriptError(
            `Redundant pipeline prefix '${modName}.${methodName}'. FunkScript infers the piped companion automatically; use '|> ${methodName}' instead to reduce noise`,
            target.span,
          );
        }
      }
    }
  });
}

/** Conservative source-level Effect ecosystem boundary; this is not a purity proof. */
function validateEffectOnly(
  ast: Program,
  options?: CompileOptions,
  filename = "<anonymous>",
): void {
  const forbiddenGlobals = new Set([
    "globalThis",
    "global",
    "window",
    "self",
    "process",
    "console",
    "fetch",
    "require",
    "eval",
    "Function",
    "Date",
    "setTimeout",
    "setInterval",
    "clearTimeout",
    "clearInterval",
    "queueMicrotask",
    "WebSocket",
    "XMLHttpRequest",
    "Bun",
    "Deno",
  ]);
  validateNoTs(ast);
  walkAst(ast, (node, parent, property) => {
    if (
      node.kind === "ImportDeclaration" ||
      node.kind === "ExportFromDeclaration"
    ) {
      const parts = node.source.parts;
      const name = parts
        .map((part) => (part.kind === "StringRawPart" ? part.value : ""))
        .join("");
      if (
        !name.startsWith("./") &&
        !name.startsWith("../") &&
        name !== "effect" &&
        !name.startsWith("effect/") &&
        !name.startsWith("@effect/")
      ) {
        throw new FunkScriptError(
          `Effect-only policy disallows import '${name}'; use an Effect ecosystem package or a local module`,
          node.span,
        );
      }
      if (
        (name.startsWith("./") || name.startsWith("../")) &&
        options?.effectOnlyDirectories
      ) {
        const root = options.policyRoot ?? process.cwd();
        const source = options.sourcePath ?? filename;
        const target = path.resolve(
          path.dirname(path.resolve(root, source)),
          name,
        );
        const stem = target.replace(/\.(?:js|jsx|ts|tsx|fun|funx)$/, "");
        if (!isPathPolicyEnabled(options.effectOnlyDirectories, root, target)) {
          throw new FunkScriptError(
            `Effect-only local import '${name}' must remain within an Effect-only directory`,
            node.span,
          );
        }
        const nonFunSources = [
          target,
          `${stem}.js`,
          `${stem}.jsx`,
          `${stem}.ts`,
          `${stem}.tsx`,
          `${stem}.mjs`,
          `${stem}.cjs`,
        ].filter((file) => /\.(?:[cm]?[jt]s|[jt]sx)$/i.test(file));
        if (
          nonFunSources.some(
            (file) => fs.existsSync(file) || options.virtualSources?.has(file),
          )
        ) {
          throw new FunkScriptError(
            `Effect-only local import '${name}' resolves to a JavaScript or TypeScript file`,
            node.span,
          );
        }
        const funSources = [
          target,
          `${stem}.fun`,
          `${stem}.funx`,
          path.join(target, "index.fun"),
          path.join(target, "index.funx"),
        ].filter((file) => /\.funx?$/.test(file));
        const resolved = funSources.find(
          (file) => fs.existsSync(file) || options.virtualSources?.has(file),
        );
        if (!resolved)
          throw new FunkScriptError(
            `Effect-only local import '${name}' must resolve to a FunkScript source file`,
            node.span,
          );
        if (fs.existsSync(resolved)) {
          const real = fs.realpathSync(resolved);
          const realDirs = options.effectOnlyDirectories.map((directory) => {
            const absolute = path.resolve(root, directory);
            return fs.existsSync(absolute)
              ? fs.realpathSync(absolute)
              : absolute;
          });
          if (
            !/\.funx?$/.test(real) ||
            !isPathPolicyEnabled(realDirs, root, real)
          ) {
            throw new FunkScriptError(
              `Effect-only local import '${name}' must resolve to FunkScript inside an Effect-only directory`,
              node.span,
            );
          }
        }
      }
    }
    if (
      node.kind === "JsExpression" ||
      (node.kind === "BindingDeclaration" && node.isJs)
    )
      throw new FunkScriptError(
        "Effect-only policy disallows 'js' interop; use Effect ecosystem APIs",
        node.span,
      );
    if (
      node.kind === "SchemaDeclaration" &&
      node.body.kind === "ImportedTsSchema"
    )
      throw new FunkScriptError(
        "Effect-only policy disallows TypeScript-derived schemas",
        node.span,
      );
    const isPropertyName =
      (parent?.kind === "MemberExpression" && property === "property") ||
      (parent?.kind === "FieldEntry" && property === "key") ||
      (parent?.kind === "RecordTypeField" && property === "name") ||
      (parent?.kind === "RecordFieldSchema" && property === "name") ||
      (parent?.kind === "RecordPatternField" &&
        property === "key" &&
        Boolean(parent.pattern));
    if (
      (node.kind === "Identifier" || node.kind === "UpperIdentifier") &&
      forbiddenGlobals.has(node.name) &&
      !isPropertyName
    ) {
      throw new FunkScriptError(
        `Effect-only policy disallows '${node.name}'; use an Effect ecosystem API`,
        node.span,
      );
    }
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
  Effect.flatMap(
    /\bas[ \t]*\{/.test(source)
      ? Effect.flatMap(
          Effect.try({
            try: () => {
              const ast = new Parser(
                new Lexer(source, filename).tokenize(),
                filename,
                source,
              ).parse();
              if (options?.effectOnly)
                validateEffectOnly(ast, options, filename);
              else if (options?.noTs) validateNoTs(ast);
              return ast;
            },
            catch: (error: unknown) =>
              new CompilerError(
                toErrorMessage(error),
                error instanceof Error ? error : new Error(String(error)),
              ),
          }),
          (ast) => {
            const blocks = ast.body.filter(
              (decl) => decl.kind === "AsDeclaration",
            );
            return blocks.length === 0 || options?.noTs || options?.effectOnly
              ? Effect.succeed(ast)
              : Effect.tryPromise({
                  try: async () => {
                    for (const decl of blocks)
                      await prepareAssemblyScript(
                        decl,
                        options?.sourcePath ?? filename,
                      );
                    return ast;
                  },
                  catch: (error: unknown) =>
                    new CompilerError(
                      toErrorMessage(error),
                      error instanceof Error ? error : new Error(String(error)),
                    ),
                });
          },
        )
      : Effect.succeed(undefined),
    (preparedAst) =>
      Effect.try({
        try: () => {
          // Reuse the AST already parsed while preparing AssemblyScript blocks.
          const ast =
            preparedAst ??
            new Parser(
              new Lexer(source, filename).tokenize(),
              filename,
              source,
            ).parse();

          validateSourcePolicies(ast, filename, options);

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
          const {
            importedRecordContracts,
            importedIdentitySchemas,
            importedGenericDataSchemas,
            importedDataSchemas,
            importedNullishSchemas,
            importedTaggedUnionVariants,
            importedSchemaFields,
            importedGenericContracts,
            importedRecordFunctions,
          } = collectImportedSchemaFacts(
            ast,
            options?.sourcePath ?? filename,
            context,
            virtualSources,
          );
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
          } = inferPipelineCompanions(
            ast,
            context,
            importedRecordFunctions,
            importedRecordContracts,
            importedGenericDataSchemas,
            importedIdentitySchemas,
            importedDataSchemas,
            options?.pipelineAnalysisOnly,
            importedNullishSchemas,
            importedTaggedUnionVariants,
            importedSchemaFields,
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
          const pipelineFacts = {
            importedSchemaFields,
            pipelineCompanions,
            pipelineStageInputCompanions: stageInputCompanions,
            stageResolutions,
            directCallResolutions,
            constructorCalls,
          };
          validateStringConversions(
            ast,
            source,
            context,
            importedRecordFunctions,
            importedRecordContracts,
            importedGenericDataSchemas,
            importedIdentitySchemas,
            importedDataSchemas,
            importedNullishSchemas,
            importedTaggedUnionVariants,
            pipelineFacts,
          );
          validateNumericComparisons(
            ast,
            source,
            context,
            importedRecordFunctions,
            importedRecordContracts,
            importedGenericDataSchemas,
            importedIdentitySchemas,
            importedDataSchemas,
            importedNullishSchemas,
            importedTaggedUnionVariants,
            pipelineFacts,
          );
          validateBooleanOperators(
            ast,
            source,
            context,
            importedRecordFunctions,
            importedRecordContracts,
            importedGenericDataSchemas,
            importedIdentitySchemas,
            importedDataSchemas,
            importedNullishSchemas,
            importedTaggedUnionVariants,
            pipelineFacts,
          );
          const importedSchemas = resolveImportedSchemas(ast, context);
          const emitterOptions: EmitterOptions = {
            pipelineCompanions,
            pipelineStageInputCompanions: stageInputCompanions,
            stageResolutions,
            directCallResolutions,
            constructorCalls,
            importedSchemas,
            importedRecordFunctions,
            importedRecordContracts,
            importedIdentitySchemas,
            importedGenericDataSchemas,
            importedDataSchemas,
            importedNullishSchemas,
            importedTaggedUnionVariants,
            importedSchemaFields,
            importedGenericContracts,
            validateImportedGenericSchemas: true,
            modularEffectImports: options?.modularEffectImports,
            exportFromUnknown: options?.exportFromUnknown,
            preserveFunImports: options?.preserveFunImports,
            context,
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
          emitterOptions.forwardOptionalArguments =
            optionalResolutions.arguments;
          emitterOptions.forwardNullArguments =
            optionalResolutions.nullArguments;
          emitterOptions.forwardOptionalProperties =
            optionalResolutions.properties;
          emitterOptions.forwardNullProperties =
            optionalResolutions.nullProperties;
          const emitter = new Emitter(ast, undefined, emitterOptions);
          const emitted = applyEffectFnFlattening(
            applyEffectScopeElision(
              applyJsInteropNullability(emitter.emit(), context),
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
        catch: (error: unknown) =>
          new CompilerError(
            toErrorMessage(error),
            error instanceof Error ? error : new Error(String(error)),
            source,
          ),
      }),
  );

/**
 * Parses and checks a FunkScript source string.
 */
export const checkString = (
  source: string,
  filename: string = "<anonymous>",
  options?: Pick<
    CompileOptions,
    | "noTs"
    | "noGlobalThis"
    | "barePipelines"
    | "noDeepDestructure"
    | "noDeepDestructurePaths"
    | "maxDestructureDepth"
    | "maxMatchDepth"
    | "policyRoot"
    | "effectOnly"
    | "allowHoles"
    | "allowEarlyReturns"
    | "allowEarlyReturnsPaths"
    | "allowEffectReturnBind"
  >,
): Effect.Effect<Program, CompilerError> =>
  Effect.try({
    try: () => {
      const lexer = new Lexer(source, filename);
      const tokens = lexer.tokenize();
      const parser = new Parser(tokens, filename, source);
      const ast = parser.parse();
      validateSourcePolicies(ast, filename, options);
      return ast;
    },
    catch: (error: unknown) =>
      new CompilerError(
        toErrorMessage(error),
        error instanceof Error ? error : new Error(String(error)),
        source,
      ),
  });
