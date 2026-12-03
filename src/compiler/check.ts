import { checkControlFlowRules } from "./rules/control-flow.js";
import { checkUnreachableMatchArms } from "./rules/match-arms.js";
import { syntaxGuidance } from "./syntax-guidance.js";
import { effectTypesInDiagnostic } from "./effect-diagnostic.js";
import { extractNonExhaustiveArms } from "./diagnostics-json.js";
import { checkModuleScopeRefs } from "./rules/module-scope-refs.js";
import { checkDuplicateServiceTags } from "./rules/service-tags.js";
import { collectFileAstInfo } from "./rules/ast-info.js";
import { checkNativeAndHiddenApiRules } from "./rules/native-and-hidden-apis.js";
import { checkEffectPitOfSuccessRules } from "./rules/effect-pit-of-success.js";
import { checkTypeScriptNullabilityAndAny } from "./rules/nullability.js";
import { isEntryModule } from "./entry-rules.js";
export { isEntryModule } from "./entry-rules.js";
import { checkCapturedMutInEffect } from "./effect-mutation-rule.js";
import type { ASTNode } from "../ast/types.js";
import { isAstNode } from "../ast/walk.js";
import {
  isEffectOnlyFile,
  isPathPolicyEnabled,
  loadProjectConfig,
} from "./project-config.js";
import ts from "typescript";
import * as path from "node:path";
import * as syncFs from "node:fs";
import * as fs from "node:fs/promises";
import { resolveFunModule } from "./modules/resolution.js";
import { collectFunSourceGraph } from "./modules/source-graph.js";
import * as Effect from "effect/Effect";
import { TraceMap } from "@jridgewell/trace-mapping";
import { mapDiagnosticLocation, formatDiagnostics } from "./diagnostics.js";
export { mapDiagnosticLocation, formatDiagnostics } from "./diagnostics.js";
import { compileString, CompilerError, type SourceMap } from "../compiler.js";
import { incrementalDependencyKeys } from "./incremental-dependencies.js";
import { ImportedSchemaError } from "./schemas/imported-schemas.js";
import { safeCodeFrame, toErrorMessage } from "../errors.js";
import type { Program } from "../ast/types.js";
import {
  DEFAULT_COMPILER_OPTIONS,
  createVirtualFunProgram,
  loadTsCompilerOptions,
} from "./ts-host.js";
export { DEFAULT_COMPILER_OPTIONS };

export type DiagnosticCategory = "error" | "warning" | "suggestion" | "message";

export interface DiagnosticLocation {
  file: string;
  line: number;
  column: number;
  endLine?: number;
  endColumn?: number;
}

export interface TypeCheckDiagnostic {
  file: string;
  line: number;
  column: number;
  endLine?: number;
  endColumn?: number;
  message: string;
  /** Stable FunkScript diagnostic identifier; TypeScript codes remain available in `code`. */
  diagnosticCode?: string;
  explanation?: string;
  suggestedAction?: string;
  related?: DiagnosticLocation;
  category: DiagnosticCategory;
  code?: number | string;
  frame?: string;
  formatted: string;
}

export interface TypeCheckResult {
  success: boolean;
  diagnostics: TypeCheckDiagnostic[];
  errorCount: number;
  warningCount: number;
  formattedOutput: string;
}

export interface CachedSourceFile {
  mtime?: number;
  stamp?: string;
  sourceFile: ts.SourceFile;
}

export interface TypeCheckCache {
  oldProgram?: ts.Program;
  sourceFiles: Map<string, CachedSourceFile>;
  compiledFiles: Map<
    string,
    {
      source: string;
      dependencyKey?: string;
      compiled: {
        typescript: string;
        map?: SourceMap;
        ast: Program;
        pipelineStageInputCompanions?: ReadonlyMap<number, string>;
      };
    }
  >;
  clear(): void;
}

export function createTypeCheckCache(): TypeCheckCache {
  return {
    sourceFiles: new Map(),
    compiledFiles: new Map(),
    clear() {
      this.oldProgram = undefined;
      this.sourceFiles.clear();
      this.compiledFiles.clear();
    },
  };
}

export interface CheckOptions {
  /** Reject raw TypeScript escapes in all checked FunkScript files. */
  noTs?: boolean;
  noGlobalThis?: boolean;
  barePipelines?: boolean;
  noDeepDestructure?: boolean;
  maxDestructureDepth?: number;
  effectOnly?: string[];
  noTsPaths?: string[];
  noGlobalThisPaths?: string[];
  barePipelinesPaths?: string[];
  noDeepDestructurePaths?: string[];
  /** Allow unfinished typed holes ('???') during type-checking (defaults to false; holes fail check by default). */
  allowHoles?: boolean;
  allowHolesPaths?: string[];
  /** Allow early returns ('when (...) =>') during type-checking (defaults to false). */
  allowEarlyReturns?: boolean;
  allowEarlyReturnsPaths?: string[];
  compilerOptions?: ts.CompilerOptions;
  cwd?: string;
  highlightCode?: boolean;
  cache?: TypeCheckCache;
  /**
   * Reject missing explicit `.fun`/`.funx` imports and ambiguous local
   * FunkScript candidates while expanding the module graph. CLI/disk checks
   * enable this; editor diagnostics leave it off so incomplete edits still
   * publish diagnostics.
   */
  strictImports?: boolean;
}

interface ResolvedFilePolicy {
  effectOnly: boolean;
  noTs: boolean;
  noGlobalThis: boolean;
  barePipelines: boolean;
  noDeepDestructure: boolean;
  maxDestructureDepth: number | undefined;
  allowHoles: boolean;
  allowEarlyReturns: boolean;
}

function resolveFilePolicy(
  options: CheckOptions | undefined,
  cwd: string,
  fullFunPath: string,
): ResolvedFilePolicy {
  return {
    effectOnly: isEffectOnlyFile(
      { effectOnly: options?.effectOnly },
      cwd,
      fullFunPath,
    ),
    noTs:
      !!options?.noTs ||
      isPathPolicyEnabled(options?.noTsPaths, cwd, fullFunPath),
    noGlobalThis:
      !!options?.noGlobalThis ||
      isPathPolicyEnabled(options?.noGlobalThisPaths, cwd, fullFunPath),
    barePipelines:
      !!options?.barePipelines ||
      isPathPolicyEnabled(options?.barePipelinesPaths, cwd, fullFunPath),
    noDeepDestructure:
      !!options?.noDeepDestructure ||
      isPathPolicyEnabled(options?.noDeepDestructurePaths, cwd, fullFunPath),
    maxDestructureDepth: options?.maxDestructureDepth,
    allowHoles:
      !!options?.allowHoles ||
      isPathPolicyEnabled(options?.allowHolesPaths, cwd, fullFunPath),
    allowEarlyReturns:
      !!options?.allowEarlyReturns ||
      isPathPolicyEnabled(options?.allowEarlyReturnsPaths, cwd, fullFunPath),
  };
}

function buildTypeCheckDiagnostic(params: {
  file: string;
  source: string;
  line: number;
  column: number;
  endLine?: number;
  endColumn?: number;
  frameEnd?: { line: number; column: number };
  message: string;
  category: DiagnosticCategory;
  code: number | string;
  diagnosticCode: string;
  explanation?: string;
  suggestedAction?: string;
  related?: DiagnosticLocation;
  highlightCode?: boolean;
  headerCodeLabel?: string;
  relatedText?: string;
  includeHelpInFormatted?: boolean;
}): TypeCheckDiagnostic {
  const frame = safeCodeFrame(
    params.source,
    {
      start: { line: params.line, column: params.column },
      end: params.frameEnd,
    },
    {
      message: params.message,
      highlightCode: params.highlightCode ?? false,
    },
  );
  const label = params.headerCodeLabel ? ` ${params.headerCodeLabel}` : "";
  const header = `${params.file}:${params.line}:${params.column} - ${params.category}${label}: ${params.message}`;
  const helpSuffix =
    params.includeHelpInFormatted && params.suggestedAction
      ? `\n  help: ${params.suggestedAction}`
      : "";
  const formatted = `${frame ? `${header}\n${frame}` : header}${params.relatedText ?? ""}${helpSuffix}`;

  return {
    file: params.file,
    line: params.line,
    column: params.column,
    ...(params.endLine !== undefined ? { endLine: params.endLine } : {}),
    ...(params.endColumn !== undefined ? { endColumn: params.endColumn } : {}),
    message: params.message,
    diagnosticCode: params.diagnosticCode,
    ...(params.explanation !== undefined
      ? { explanation: params.explanation }
      : {}),
    ...(params.suggestedAction !== undefined
      ? { suggestedAction: params.suggestedAction }
      : {}),
    ...(params.related !== undefined ? { related: params.related } : {}),
    category: params.category,
    code: params.code,
    frame,
    formatted,
  };
}

function mapCategory(category: ts.DiagnosticCategory): DiagnosticCategory {
  switch (category) {
    case ts.DiagnosticCategory.Error:
      return "error";
    case ts.DiagnosticCategory.Warning:
      return "warning";
    case ts.DiagnosticCategory.Suggestion:
      return "suggestion";
    case ts.DiagnosticCategory.Message:
      return "message";
    default:
      return "error";
  }
}

/**
 * Type-check virtual FunkScript files and their transitive local imports.
 *
 * Supplied virtual sources take precedence over disk contents, so editor
 * buffers can be checked without saving. Local imports that are not supplied
 * are loaded from disk, matching `funkscript check`.
 */
export const typeCheckVirtualFiles = (
  virtualInputFiles: Record<string, string>,
  options?: CheckOptions,
): Effect.Effect<TypeCheckResult, Error> =>
  Effect.tryPromise({
    try: async () => {
      const cwd = options?.cwd ? path.resolve(options.cwd) : process.cwd();
      const projectConfig = loadProjectConfig(cwd);
      const compilerOptions = loadTsCompilerOptions(
        cwd,
        options?.compilerOptions,
      );

      const virtualTsFiles = new Map<string, string>();
      const virtualSourceMap = new Map<
        string,
        {
          funPath: string;
          funSource: string;
          traceMap: TraceMap;
          tsCode: string;
          ast?: Program;
        }
      >();

      const earlyDiagnostics: TypeCheckDiagnostic[] = [];
      const providedSources = new Map<string, string>();
      const requestedDisplay = new Map<string, string>();
      for (const [file, content] of Object.entries(virtualInputFiles)) {
        const fullPath = path.resolve(cwd, file);
        providedSources.set(fullPath, content);
        requestedDisplay.set(fullPath, file);
      }
      const allVirtualFiles: Record<string, string> = {};
      const graph = collectFunSourceGraph(Object.keys(virtualInputFiles), {
        cwd,
        sources: providedSources,
        strict: options?.strictImports === true,
      });
      const inputIsAbsolute = Object.keys(virtualInputFiles).some((file) =>
        path.isAbsolute(file),
      );
      for (const entry of graph) {
        const displayPath =
          requestedDisplay.get(path.normalize(entry.file)) ??
          (inputIsAbsolute
            ? entry.file
            : path.relative(cwd, entry.file) || path.basename(entry.file));
        allVirtualFiles[displayPath] = entry.source;
      }
      const virtualSources = new Map(
        Object.entries(allVirtualFiles).map(([file, content]) => [
          path.resolve(cwd, file),
          content,
        ]),
      );

      const cache = options?.cache;
      const dependencyKeys = cache
        ? incrementalDependencyKeys(virtualSources, cwd)
        : undefined;

      for (const [filePath, source] of Object.entries(allVirtualFiles)) {
        const fullFunPath = path.isAbsolute(filePath)
          ? path.normalize(filePath)
          : path.normalize(path.join(cwd, filePath));
        const ext = fullFunPath.endsWith(".funx") ? ".tsx" : ".ts";
        const virtualTsPath = fullFunPath + ext;

        let compiled;
        const policy = resolveFilePolicy(options, cwd, fullFunPath);
        const {
          effectOnly,
          noTs,
          noGlobalThis,
          barePipelines,
          noDeepDestructure,
          maxDestructureDepth,
          allowHoles,
          allowEarlyReturns,
        } = policy;
        const graphKey = dependencyKeys?.get(fullFunPath);
        const dependencyKey =
          graphKey &&
          JSON.stringify([
            graphKey,
            noTs,
            noGlobalThis,
            barePipelines,
            effectOnly,
            options?.effectOnly ?? [],
            compilerOptions,
            noDeepDestructure,
            maxDestructureDepth,
            allowHoles,
            allowEarlyReturns,
          ]);
        const existing = cache?.compiledFiles.get(fullFunPath);
        if (
          cache &&
          existing &&
          existing.source === source &&
          existing.dependencyKey !== dependencyKey
        ) {
          // TypeScript's old program can retain module-resolution and package
          // metadata after a dependency changes. Recreate it before checking.
          cache.oldProgram = undefined;
          cache.sourceFiles.clear();
        }
        const cachedCompiled = !dependencyKey ? undefined : existing;
        if (
          cachedCompiled &&
          cachedCompiled.source === source &&
          cachedCompiled.dependencyKey === dependencyKey
        ) {
          compiled = cachedCompiled.compiled;
        } else {
          try {
            compiled = await Effect.runPromise(
              compileString(source, filePath, {
                sourcemap: true,
                preserveFunImports: true,
                sourcePath: fullFunPath,
                virtualSources,
                noTs,
                noGlobalThis,
                barePipelines,
                noDeepDestructure,
                maxDestructureDepth,
                allowHoles,
                allowEarlyReturns,
                effectOnly,
                effectOnlyDirectories: options?.effectOnly,
                policyRoot: cwd,
              }),
            );
            if (cache && dependencyKey) {
              cache.compiledFiles.set(fullFunPath, {
                source,
                dependencyKey,
                compiled,
              });
            } else {
              cache?.compiledFiles.delete(fullFunPath);
            }
          } catch (err: unknown) {
            if (cache) {
              cache.compiledFiles.delete(fullFunPath);
              cache.sourceFiles.delete(virtualTsPath);
            }
            const compErr =
              err instanceof CompilerError
                ? err
                : new CompilerError(
                    toErrorMessage(err),
                    err instanceof Error ? err : new Error(toErrorMessage(err)),
                  );
            let errLine = 1;
            let errCol = 1;
            if ("span" in compErr.error && compErr.error.span?.start) {
              errLine = compErr.error.span.start.line;
              errCol = compErr.error.span.start.column;
            }

            const schemaError =
              compErr.error instanceof ImportedSchemaError
                ? compErr.error
                : undefined;
            const guidance = syntaxGuidance(compErr.message);
            let code = schemaError ? "IMPORTED_SCHEMA" : "SYNTAX";
            let diagnosticCode = schemaError?.code ?? "FS_SYNTAX";
            let explanation =
              schemaError?.explanation ??
              guidance?.explanation ??
              "The FunkScript source could not be parsed.";
            let suggestedAction =
              schemaError?.suggestedAction ??
              guidance?.suggestedAction ??
              "Fix the syntax at the highlighted location and run `funkscript check` again.";

            if (compErr.message.includes("Typed hole")) {
              code = "TYPED_HOLE";
              diagnosticCode = "FS_TYPED_HOLE";
              explanation =
                "Typed holes are placeholders for incomplete code during drafting. They throw at runtime and are prohibited by default in completed builds and type-checking.";
              suggestedAction =
                "Implement this expression before building or type-checking.";
            } else if (
              compErr.message.includes("FunkScript has no 'throw'") ||
              compErr.message.includes("is unsafe because it throws")
            ) {
              code = "THROW";
              diagnosticCode = "FS_THROW";
              explanation =
                "FunkScript has no 'throw' and bans throwing APIs. Recoverable failures must be modeled using typed errors in the Effect E channel, and unrecoverable bugs should use 'Effect.die'.";
              suggestedAction =
                "Replace throwing code with Effect typed errors or schema decoding.";
            } else if (
              compErr.message.includes("is banned by the Effect style guide") ||
              compErr.message.includes("In-place mutation") ||
              compErr.message.includes("quarantined")
            ) {
              code = "INPLACE_MUTATION";
              diagnosticCode = "FS_INPLACE_MUTATION";
              explanation =
                "In-place mutation is quarantined in FunkScript. Arrays and records are immutable by default outside 'mut (draft) =>' blocks.";
              suggestedAction =
                "Use immutable functional alternatives (e.g. 'Array.append', 'Array.modify') or wrap local mutations in 'mut (draft) => { ... }'.";
            } else if (
              compErr.message.includes(
                "TypeScript escapes are disabled by --no-ts",
              ) ||
              compErr.message.includes(
                "AssemblyScript blocks are disabled by --no-ts",
              ) ||
              compErr.message.includes(
                "globalThis is disabled by project policy",
              ) ||
              compErr.message.includes("Redundant pipeline prefix") ||
              compErr.message.includes(
                "exceeds the maximum allowed depth of",
              ) ||
              compErr.message.includes(
                "Early returns ('when (...) =>') are disabled by default",
              ) ||
              compErr.message.includes("Effect-only policy disallows") ||
              compErr.message.includes("Effect-only local import")
            ) {
              code = "POLICY";
              diagnosticCode = "FS_POLICY";
              explanation =
                "A configured project policy disallowed this construct.";
              suggestedAction =
                "Update the code to comply with the active project policy or adjust the policy in funscript.config.fun.";
            }

            const related = schemaError?.related;
            const relatedLocation = related
              ? {
                  file: related.file,
                  line: related.line + 1,
                  column: related.column + 1,
                  endLine: related.endLine + 1,
                  endColumn: related.endColumn + 1,
                }
              : undefined;
            const relatedText = related
              ? `\n  TypeScript declaration: ${related.file}:${related.line + 1}:${related.column + 1}`
              : "";

            earlyDiagnostics.push(
              buildTypeCheckDiagnostic({
                file: filePath,
                source,
                line: errLine,
                column: errCol,
                message: compErr.message,
                diagnosticCode,
                explanation,
                suggestedAction,
                related: relatedLocation,
                relatedText,
                category: "error",
                code,
                highlightCode: options?.highlightCode,
                includeHelpInFormatted: true,
              }),
            );
            continue;
          }
        }

        virtualTsFiles.set(virtualTsPath, compiled.typescript);
        virtualSourceMap.set(virtualTsPath, {
          funPath: filePath,
          funSource: source,
          traceMap: new TraceMap(compiled.map!.toString()),
          tsCode: compiled.typescript,
          ast: compiled.ast,
        });
      }

      if (cache) {
        for (const key of cache.compiledFiles.keys()) {
          if (!(key in virtualInputFiles) && !virtualSources.has(key)) {
            cache.compiledFiles.delete(key);
            const ext = key.endsWith(".funx") ? ".tsx" : ".ts";
            cache.sourceFiles.delete(key + ext);
          }
        }
      }

      const tsDiagnostics: TypeCheckDiagnostic[] = [...earlyDiagnostics];

      if (virtualTsFiles.size > 0) {
        const program = createVirtualFunProgram({
          cwd,
          virtualTsFiles,
          compilerOptions,
          cache,
        });

        const preEmit = ts.getPreEmitDiagnostics(program);

        for (const diag of preEmit) {
          if (!diag.file) continue;
          const normFile = path.normalize(diag.file.fileName);
          const meta = virtualSourceMap.get(normFile);
          if (!meta) continue;

          const loc = mapDiagnosticLocation(
            diag,
            meta.funPath,
            meta.funSource,
            meta.traceMap,
            meta.tsCode,
          );
          const category = mapCategory(diag.category);
          let message = ts.flattenDiagnosticMessageText(diag.messageText, "\n");
          let code: number | string = diag.code;

          // Only customize unresolved names: TypeScript has already accounted for
          // local shadowing and imported bindings, so valid user functions are untouched.
          if (
            diag.code === 2304 &&
            diag.start !== undefined &&
            diag.length !== undefined
          ) {
            const identifier = diag.file.text.slice(
              diag.start,
              diag.start + diag.length,
            );
            if (identifier.endsWith("DecodeChecked")) {
              const contract = identifier.slice(0, -"DecodeChecked".length);
              if (
                meta.tsCode.includes(
                  `declare const $funscriptRecordContract$${contract}: unique symbol;`,
                )
              ) {
                code = "CHECKED_DECODER_UNSUPPORTED";
                message = `${contract} has no generated checked decoder for this signature. Only required callbacks with supported primitive or local data-schema arguments and results are supported; use explicit callback adapters for other shapes.`;
              }
            }
            if (identifier.endsWith("FromUnknown")) {
              const contract = identifier.slice(0, -"FromUnknown".length);
              if (
                meta.tsCode.includes(
                  `declare const $funscriptRecordContract$${contract}: unique symbol;`,
                )
              ) {
                code = "CONTRACT_DECODER";
                message = `${contract} is a compile-time record contract and has no generated FromUnknown decoder. Use its DecodeChecked function when supported, or validate data separately and use an explicit checked callback boundary.`;
              }
            }
          }

          let explanation =
            typeof code === "number"
              ? `TypeScript reported diagnostic TS${code} for the generated source.`
              : message;
          let suggestedAction: string | undefined;

          if (
            (diag.code === 2488 || diag.code === 2461) &&
            /Promise/.test(message)
          ) {
            code = "PROMISE_BIND";
            message =
              "Cannot bind raw Promise in effect block. External asynchronous calls must be explicitly lifted using the 'js' operator (e.g. '<- js <expr>') or wrapped in 'Effect.tryPromise'.";
            explanation = message;
            suggestedAction =
              "Use '<- js <expr>' to lift foreign asynchronous calls into the effect block.";
          }

          const missingField =
            diag.code === 2741
              ? message.match(
                  /^Property '([^']+)' is missing in type .+ but required in type /,
                )
              : null;
          if (missingField) {
            const field = missingField[1];
            message = `This value is missing the required field '${field}'.`;
            explanation =
              "The value does not contain a field required by its declared type.";
            suggestedAction = `Add the '${field}' field with a value of the expected type.`;
          }
          const missingFields =
            diag.code === 2739
              ? message.match(
                  / is missing the following properties from type .+: (.+)$/,
                )?.[1]
              : undefined;
          if (
            missingFields &&
            /^[A-Za-z_$][\w$]*(?:, [A-Za-z_$][\w$]*)*$/.test(missingFields)
          ) {
            const fields = missingFields
              .split(", ")
              .map((field) => `'${field}'`)
              .join(", ");
            message = `This value is missing required fields: ${fields}.`;
            explanation =
              "The value does not contain fields required by its declared type.";
            suggestedAction = `Add the missing fields ${fields} with values of the expected types.`;
          }

          if (
            diag.code === 2339 &&
            /Option<|Option\.|\bOption\b/.test(message) &&
            /Property 'fromNullishOr'/.test(message) &&
            !diag.file.text
              .slice(
                Math.max(0, (diag.start ?? 0) - 100),
                (diag.start ?? 0) + (diag.length ?? 0),
              )
              .includes("Option.fromNullishOr") &&
            diag.file.text
              .slice(
                Math.max(0, (diag.start ?? 0) - 100),
                (diag.start ?? 0) + (diag.length ?? 0),
              )
              .includes("fromNullishOr")
          ) {
            continue;
          }

          // Map Effect error-channel mismatches to a clearer FunkScript diagnostic.
          const effectMatches = effectTypesInDiagnostic(message);
          if (
            (diag.code === 2322 || diag.code === 2345) &&
            /^(?:Type|Argument of type) 'Effect(?:\.Effect)?\s*</.test(
              message,
            ) &&
            /is not assignable to (?:parameter of )?type 'Effect(?:\.Effect)?\s*</.test(
              message,
            ) &&
            effectMatches.length >= 2
          ) {
            const [actual, expected] = effectMatches;
            if (
              actual[2] === expected[2] &&
              actual[1] !== expected[1] &&
              (actual[0] === "never" || actual[0] === expected[0])
            ) {
              const errorNames = new Set(
                (meta.ast?.body ?? []).flatMap((entry) => {
                  const decl =
                    entry.kind === "ExportDeclaration"
                      ? entry.declaration
                      : entry;
                  return decl.kind === "ErrorDeclaration" ? [decl.id.name] : [];
                }),
              );
              for (const entry of meta.ast?.body ?? []) {
                if (
                  entry.kind !== "ImportDeclaration" ||
                  entry.source.parts.some(
                    (part) => part.kind !== "StringRawPart",
                  )
                )
                  continue;
                const specifier = entry.source.parts
                  .map((part) =>
                    part.kind === "StringRawPart" ? part.value : "",
                  )
                  .join("");
                const target = resolveFunModule(
                  path.resolve(cwd, meta.funPath),
                  specifier,
                  (file) => virtualSources.has(file) || syncFs.existsSync(file),
                  { directories: true },
                );
                if (!target) continue;
                const imported = virtualSourceMap.get(
                  target + (target.endsWith(".funx") ? ".tsx" : ".ts"),
                )?.ast;
                if (!imported) continue;
                for (const declaration of imported.body) {
                  if (
                    declaration.kind === "ExportDeclaration" &&
                    declaration.declaration.kind === "ErrorDeclaration"
                  ) {
                    const name = declaration.declaration.id.name;
                    if (
                      entry.specifiers.some(
                        (spec) => spec.imported.name === name,
                      )
                    )
                      errorNames.add(name);
                  }
                }
              }
              const displayErrorType = (type: string) =>
                type.replace(
                  /\b([A-Za-z_][\w]*)\$Class\b/g,
                  (generated, name: string) =>
                    errorNames.has(name) ? name : generated,
                );
              code = "UNHANDLED_ERROR";
              explanation =
                "An Effect's typed error channel does not match the expected failure type.";
              suggestedAction =
                "Handle the failing error with Effect.catchTag/Effect.catch, or update the declared error type.";
              message = `Effect error channel mismatch: expected ${displayErrorType(expected[1])}, got ${displayErrorType(actual[1])}.`;
            }
          }

          if (diag.code === 2349 && message.includes("NonExhaustiveError")) {
            code = "NON_EXHAUSTIVE_MATCH";
            const tagMatch = message.match(/_tag:\s*["']([^"']+)["']/);
            const booleanMatch = message.match(
              /NonExhaustiveError<(true|false)>/,
            );
            const missingArms = extractNonExhaustiveArms(message);
            const knownArms =
              missingArms.length > 1 &&
              missingArms.every((arm) => arm !== "| _ => ???")
                ? missingArms
                    .map((arm) => arm.replace(/\?\?\?$/, "..."))
                    .join(", ")
                : undefined;
            const missingInfo = knownArms
              ? ` Missing cases: ${knownArms}`
              : tagMatch
                ? ` Missing variant: '${tagMatch[1]}'.`
                : booleanMatch
                  ? ` Missing case: '${booleanMatch[1]}'.`
                  : "";
            explanation =
              "The pattern match expression does not handle all possible variants of the scrutinee type.";
            suggestedAction = knownArms
              ? `Add arms ${knownArms}, or use wildcard '| _ => ...' to handle remaining cases.`
              : tagMatch
                ? `Add arm '| ${tagMatch[1]} => ...' or use wildcard '| _ => ...' to handle remaining cases.`
                : booleanMatch
                  ? `Add arm '| ${booleanMatch[1]} => ...' or use wildcard '| _ => ...' to handle remaining cases.`
                  : "Add arms for the missing variants or use a wildcard '| _ => ...'.";
            message = `Pattern match is not exhaustive.${missingInfo} In FunkScript, all variants must be handled or guarded with a fallback '| _ =>'.`;
          }

          const codePrefix = typeof code === "number" ? `TS${code}` : code;
          tsDiagnostics.push(
            buildTypeCheckDiagnostic({
              file: loc.file,
              source: meta.funSource,
              line: loc.line,
              column: loc.column,
              endLine: loc.endLine,
              endColumn: loc.endColumn,
              frameEnd: loc.endColumn
                ? { line: loc.line, column: loc.endColumn }
                : undefined,
              message,
              diagnosticCode:
                typeof code === "number" ? `TS${code}` : `FS_${code}`,
              explanation,
              suggestedAction,
              category,
              code,
              highlightCode: options?.highlightCode,
              headerCodeLabel: String(codePrefix),
              includeHelpInFormatted: true,
            }),
          );
        }

        const pushAstDiag = (
          filePath: string,
          fileSource: string,
          span:
            | {
                start: { line: number; column: number };
                end: { line: number; column: number };
              }
            | undefined,
          code: string,
          customMsg: string,
          category: DiagnosticCategory = "error",
          explanation?: string,
          suggestedAction?: string,
          related?: DiagnosticLocation,
        ) => {
          if (!span || !span.start || !span.end) return;
          tsDiagnostics.push(
            buildTypeCheckDiagnostic({
              file: filePath,
              source: fileSource,
              line: span.start.line,
              column: span.start.column,
              endLine: span.end.line,
              endColumn: span.end.column,
              frameEnd: { line: span.end.line, column: span.end.column },
              message: customMsg,
              diagnosticCode: `FS_${code}`,
              explanation,
              suggestedAction,
              related,
              category,
              code,
              highlightCode: options?.highlightCode,
              headerCodeLabel: code,
            }),
          );
        };

        const metasByFunPath = new Map(
          Array.from(virtualSourceMap.values()).map((m) => [m.funPath, m]),
        );
        checkDuplicateServiceTags(
          Array.from(virtualSourceMap.values()),
          (
            file,
            span,
            code,
            message,
            category,
            explanation,
            suggestedAction,
            related,
          ) => {
            const targetMeta = metasByFunPath.get(file);
            if (!targetMeta) return;
            pushAstDiag(
              file,
              targetMeta.funSource,
              span,
              code,
              message,
              category,
              explanation,
              suggestedAction,
              related,
            );
          },
        );

        const checker = program.getTypeChecker();
        const programs = new Map<string, Program>();
        for (const entry of virtualSourceMap.values()) {
          if (entry.ast) {
            programs.set(path.resolve(cwd, entry.funPath), entry.ast);
          }
        }

        for (const [normFile, meta] of virtualSourceMap) {
          const sf = program.getSourceFile(normFile);
          if (!sf) continue;

          const {
            unannotatedBindings,
            memberAccesses,
            tsEscapeRanges,
            hasUserProcessBinding,
          } = collectFileAstInfo(meta.ast, meta.tsCode);

          const addCustomDiag = (
            targetNode: ts.Node,
            code: string,
            customMsg: string,
            explanation?: string,
            suggestedAction?: string,
          ) => {
            const loc = mapDiagnosticLocation(
              {
                file: sf,
                start: targetNode.getStart(sf),
                length: targetNode.getWidth(sf),
                messageText: customMsg,
                category: ts.DiagnosticCategory.Error,
                code: 9999,
              },
              meta.funPath,
              meta.funSource,
              meta.traceMap,
              meta.tsCode,
            );
            tsDiagnostics.push(
              buildTypeCheckDiagnostic({
                file: loc.file,
                source: meta.funSource,
                line: loc.line,
                column: loc.column,
                endLine: loc.endLine,
                endColumn: loc.endColumn,
                frameEnd: loc.endColumn
                  ? { line: loc.line, column: loc.endColumn }
                  : undefined,
                message: customMsg,
                diagnosticCode: `FS_${code}`,
                explanation,
                suggestedAction,
                category: "error",
                code,
                highlightCode: options?.highlightCode,
                headerCodeLabel: code,
              }),
            );
          };

          const reportedSpans = new Set<string>();
          const addAstDiag = (
            span:
              | {
                  start: { line: number; column: number };
                  end: { line: number; column: number };
                }
              | undefined,
            code: string,
            customMsg: string,
            category: DiagnosticCategory = "error",
            explanation?: string,
            suggestedAction?: string,
          ) => {
            if (!span || !span.start || !span.end) return;
            const key = `${span.start.line}:${span.start.column}:${code}`;
            if (reportedSpans.has(key)) return;
            reportedSpans.add(key);

            pushAstDiag(
              meta.funPath,
              meta.funSource,
              span,
              code,
              customMsg,
              category,
              explanation,
              suggestedAction,
            );
          };

          if (meta.ast) {
            const rootAst = meta.ast;
            const isEntry = isEntryModule(
              meta.funPath,
              rootAst,
              cwd,
              projectConfig,
            );
            const filePolicy = resolveFilePolicy(options, cwd, meta.funPath);
            const controlFlowPolicy = {
              allowHoles: filePolicy.allowHoles,
              allowEarlyReturns: filePolicy.allowEarlyReturns,
            };

            checkModuleScopeRefs(rootAst, addAstDiag);

            const visitNode = (
              node: ASTNode,
              parent?: ASTNode | null,
              inMutBlock = false,
              inMatchArm = false,
            ) => {
              if (
                node.kind === "TsEscapeDeclaration" ||
                node.kind === "TsEscapeExpression" ||
                node.kind === "JsExpression"
              ) {
                return;
              }

              const currentInMut =
                inMutBlock || node.kind === "MutBlockExpression";
              const currentInMatchArm =
                node.kind === "FunctionExpression" ? false : inMatchArm;

              checkControlFlowRules(
                node,
                currentInMatchArm,
                controlFlowPolicy,
                addAstDiag,
              );
              checkUnreachableMatchArms(node, addAstDiag);
              checkNativeAndHiddenApiRules({
                node,
                parent,
                currentInMut,
                isEntry,
                hasUserProcessBinding,
                addAstDiag,
              });
              checkEffectPitOfSuccessRules({
                node,
                parent,
                isEntry,
                hasUserProcessBinding,
                rootAst,
                funPath: meta.funPath,
                cwd,
                sf,
                checker,
                virtualSources,
                programs,
                addAstDiag,
              });

              for (const [k, child] of Object.entries(node)) {
                if (k === "span") continue;
                const nextInMatchArm =
                  node.kind === "MatchArm" && k === "body"
                    ? true
                    : currentInMatchArm;
                if (Array.isArray(child)) {
                  for (const c of child) {
                    if (isAstNode(c)) {
                      visitNode(c, node, currentInMut, nextInMatchArm);
                    }
                  }
                } else if (isAstNode(child)) {
                  visitNode(child, node, currentInMut, nextInMatchArm);
                }
              }
            };
            visitNode(rootAst);
            checkCapturedMutInEffect(rootAst, addAstDiag);
          }

          checkTypeScriptNullabilityAndAny({
            sf,
            checker,
            unannotatedBindings,
            memberAccesses,
            tsEscapeRanges,
            addCustomDiag,
          });
        }
      }

      const errorCount = tsDiagnostics.filter(
        (d) => d.category === "error",
      ).length;
      const warningCount = tsDiagnostics.filter(
        (d) => d.category === "warning",
      ).length;
      const success = errorCount === 0;
      const formattedOutput = formatDiagnostics(tsDiagnostics);

      return {
        success,
        diagnostics: tsDiagnostics,
        errorCount,
        warningCount,
        formattedOutput,
      };
    },
    catch: (error: unknown) =>
      new Error(`Type-checking failed: ${toErrorMessage(error)}`),
  });

export const typeCheckSource = (
  source: string,
  filename: string = "source.fun",
  options?: CheckOptions,
): Effect.Effect<TypeCheckResult, Error> =>
  typeCheckVirtualFiles({ [filename]: source }, options);

/**
 * Read FunkScript files from disk and type-check them together with their
 * transitive local imports.
 */
export const typeCheckFiles = (
  filePaths: string[],
  options?: CheckOptions,
): Effect.Effect<TypeCheckResult, Error> =>
  Effect.gen(function* () {
    const cwd = options?.cwd ? path.resolve(options.cwd) : process.cwd();
    const virtualFiles: Record<string, string> = {};

    for (const filePath of filePaths) {
      const fullPath = path.isAbsolute(filePath)
        ? filePath
        : path.resolve(cwd, filePath);
      const content = yield* Effect.tryPromise({
        try: () => fs.readFile(fullPath, "utf-8"),
        catch: (err: unknown) =>
          new Error(
            `Failed to read file '${filePath}': ${toErrorMessage(err)}`,
          ),
      });
      virtualFiles[filePath] = content;
    }

    return yield* typeCheckVirtualFiles(virtualFiles, {
      ...options,
      strictImports: true,
    });
  });
