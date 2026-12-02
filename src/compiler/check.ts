import { checkControlFlowRules } from "./rules/control-flow.js";
import { checkUnreachableMatchArms } from "./rules/match-arms.js";
import { syntaxGuidance } from "./syntax-guidance.js";
import { effectTypesInDiagnostic } from "./effect-diagnostic.js";
import { extractNonExhaustiveArms } from "./diagnostics-json.js";
import { checkModuleScopeRefs } from "./rules/module-scope-refs.js";
import { checkDuplicateServiceTags } from "./rules/service-tags.js";
import { findScopedResourceEscape } from "./rules/resource-escape.js";
import {
  createResourceProviderResolver,
  effectImportNames,
} from "./rules/resource-providers.js";
import { isEntryModule, getEffectRunnerName } from "./entry-rules.js";
export { isEntryModule } from "./entry-rules.js";
import { checkCapturedMutInEffect } from "./effect-mutation-rule.js";
import {
  asRecord,
  isAstNode,
  astChild,
  astChildren,
  astString,
  astBool,
  astName,
  getMemberNames,
  collectPatternVars,
  type AstInspectNode,
} from "./ast-inspection.js";
import {
  isEffectOnlyFile,
  isPathPolicyEnabled,
  loadProjectConfig,
} from "./project-config.js";
import ts from "typescript";
import * as path from "node:path";
import * as fs from "node:fs/promises";
import * as syncFs from "node:fs";
import * as Effect from "effect/Effect";
import { TraceMap } from "@jridgewell/trace-mapping";
import { mapDiagnosticLocation, formatDiagnostics } from "./diagnostics.js";
export { mapDiagnosticLocation, formatDiagnostics } from "./diagnostics.js";
import { compileString, CompilerError, type SourceMap } from "../compiler.js";
import { incrementalDependencyKeys } from "./incremental-dependencies.js";
import { ImportedSchemaError } from "./schemas/imported-schemas.js";
import { resolveFunModule } from "./modules/resolution.js";
import {
  isFileNotFoundError,
  safeCodeFrame,
  toErrorMessage,
} from "../errors.js";
import type { Program, Span } from "../ast/types.js";
import {
  TS_RESET_DECLARATION,
  JSX_INTRINSICS_DECLARATION,
  TYPE_FEST_DECLARATION,
} from "./typescript-context.js";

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
        ast?: Program;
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
}

export const DEFAULT_COMPILER_OPTIONS: ts.CompilerOptions = {
  noEmit: true,
  strict: true,
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.NodeNext,
  moduleResolution: ts.ModuleResolutionKind.NodeNext,
  esModuleInterop: true,
  skipLibCheck: true,
  allowSyntheticDefaultImports: true,
  jsx: ts.JsxEmit.Preserve,
};

function getCompilerOptions(
  cwd: string,
  userOptions?: ts.CompilerOptions,
): ts.CompilerOptions {
  let baseOptions = { ...DEFAULT_COMPILER_OPTIONS };
  const configPath = ts.findConfigFile(cwd, ts.sys.fileExists, "tsconfig.json");
  if (configPath) {
    const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
    if (!configFile.error && configFile.config) {
      const parsed = ts.parseJsonConfigFileContent(
        configFile.config,
        ts.sys,
        path.dirname(configPath),
      );
      baseOptions = { ...baseOptions, ...parsed.options };
    }
  }
  return {
    ...baseOptions,
    noEmit: true,
    allowImportingTsExtensions: true,
    ...userOptions,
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

export const typeCheckVirtualFiles = (
  virtualInputFiles: Record<string, string>,
  options?: CheckOptions,
): Effect.Effect<TypeCheckResult, Error> =>
  Effect.tryPromise({
    try: async () => {
      const cwd = options?.cwd ? path.resolve(options.cwd) : process.cwd();
      const projectConfig = loadProjectConfig(cwd);
      const compilerOptions = getCompilerOptions(cwd, options?.compilerOptions);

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
      const virtualSources = new Map(
        Object.entries(virtualInputFiles).map(([file, content]) => [
          path.resolve(cwd, file),
          content,
        ]),
      );

      const cache = options?.cache;
      const dependencyKeys = cache
        ? incrementalDependencyKeys(virtualSources, cwd)
        : undefined;

      for (const [filePath, source] of Object.entries(virtualInputFiles)) {
        const fullFunPath = path.isAbsolute(filePath)
          ? path.normalize(filePath)
          : path.normalize(path.join(cwd, filePath));
        const ext = fullFunPath.endsWith(".funx") ? ".tsx" : ".ts";
        const virtualTsPath = fullFunPath + ext;

        let compiled;
        const effectOnly = isEffectOnlyFile(
          { effectOnly: options?.effectOnly },
          cwd,
          fullFunPath,
        );
        const noTs =
          !!options?.noTs ||
          isPathPolicyEnabled(options?.noTsPaths, cwd, fullFunPath);
        const noGlobalThis =
          !!options?.noGlobalThis ||
          isPathPolicyEnabled(options?.noGlobalThisPaths, cwd, fullFunPath);
        const barePipelines =
          !!options?.barePipelines ||
          isPathPolicyEnabled(options?.barePipelinesPaths, cwd, fullFunPath);
        const noDeepDestructure =
          !!options?.noDeepDestructure ||
          isPathPolicyEnabled(
            options?.noDeepDestructurePaths,
            cwd,
            fullFunPath,
          );
        const maxDestructureDepth = options?.maxDestructureDepth;
        const allowHoles =
          !!options?.allowHoles ||
          isPathPolicyEnabled(options?.allowHolesPaths, cwd, fullFunPath);
        const allowEarlyReturns =
          !!options?.allowEarlyReturns ||
          isPathPolicyEnabled(
            options?.allowEarlyReturnsPaths,
            cwd,
            fullFunPath,
          );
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

            const frame = safeCodeFrame(
              source,
              { start: { line: errLine, column: errCol } },
              {
                message: compErr.message,
                highlightCode: options?.highlightCode ?? false,
              },
            );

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

            const header = `${filePath}:${errLine}:${errCol} - error: ${compErr.message}`;
            const related = schemaError?.related;
            const relatedText = related
              ? `\n  TypeScript declaration: ${related.file}:${related.line + 1}:${related.column + 1}`
              : "";
            const formatted = `${frame ? `${header}\n${frame}` : header}${relatedText}\n  help: ${suggestedAction}`;

            earlyDiagnostics.push({
              file: filePath,
              line: errLine,
              column: errCol,
              message: compErr.message,
              diagnosticCode,
              explanation,
              suggestedAction,
              ...(related
                ? {
                    related: {
                      file: related.file,
                      line: related.line + 1,
                      column: related.column + 1,
                      endLine: related.endLine + 1,
                      endColumn: related.endColumn + 1,
                    },
                  }
                : {}),
              category: "error",
              code,
              frame,
              formatted,
            });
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

      const hasTsx = Array.from(virtualTsFiles.keys()).some((fileName) =>
        fileName.endsWith(".tsx"),
      );
      const hasJsxIntrinsicTypes = Array.from(virtualTsFiles.values()).some(
        (source) => /namespace\s+JSX[\s\S]*?IntrinsicElements/.test(source),
      );
      if (hasTsx && !hasJsxIntrinsicTypes) {
        const jsxTypesPath = path.join(
          cwd,
          "__funscript_jsx_intrinsics__.d.ts",
        );
        virtualTsFiles.set(jsxTypesPath, JSX_INTRINSICS_DECLARATION);
      }

      const resetPath = path.join(cwd, "__funscript_ts_reset__.d.ts");
      virtualTsFiles.set(resetPath, TS_RESET_DECLARATION);

      const typeFestPath = path.join(cwd, "__funscript_type_fest__.d.ts");
      virtualTsFiles.set(typeFestPath, TYPE_FEST_DECLARATION);

      const defaultHost = ts.createCompilerHost(compilerOptions);

      const resolveVirtualContent = (fileName: string): string | undefined => {
        const norm = path.normalize(fileName);
        const content = virtualTsFiles.get(norm);
        if (content !== undefined) return content;
        if (virtualTsFiles.has(norm + ".ts"))
          return virtualTsFiles.get(norm + ".ts");
        if (virtualTsFiles.has(norm + ".tsx"))
          return virtualTsFiles.get(norm + ".tsx");
        if (
          norm.endsWith(".js") &&
          virtualTsFiles.has(norm.slice(0, -3) + ".ts")
        ) {
          return virtualTsFiles.get(norm.slice(0, -3) + ".ts");
        }
        if (
          norm.endsWith(".jsx") &&
          virtualTsFiles.has(norm.slice(0, -4) + ".tsx")
        ) {
          return virtualTsFiles.get(norm.slice(0, -4) + ".tsx");
        }
        if (path.basename(fileName) === "__funscript_type_fest__.d.ts") {
          return TYPE_FEST_DECLARATION;
        }
        if (path.basename(fileName) === "__funscript_ts_reset__.d.ts") {
          return TS_RESET_DECLARATION;
        }
        if (path.basename(fileName) === "__funscript_jsx_intrinsics__.d.ts") {
          return JSX_INTRINSICS_DECLARATION;
        }
        return undefined;
      };

      const host: ts.CompilerHost = {
        ...defaultHost,
        getSourceFile: (
          fileName,
          languageVersion,
          onError,
          shouldCreateNewSourceFile,
        ) => {
          const content = resolveVirtualContent(fileName);
          const norm = path.normalize(fileName);

          if (content !== undefined) {
            if (cache) {
              const cached = cache.sourceFiles.get(norm);
              if (cached && cached.sourceFile.text === content) {
                return cached.sourceFile;
              }
              const sf = ts.createSourceFile(
                fileName,
                content,
                languageVersion,
                true,
              );
              cache.sourceFiles.set(norm, { sourceFile: sf });
              return sf;
            }
            return ts.createSourceFile(
              fileName,
              content,
              languageVersion,
              true,
            );
          }

          if (cache) {
            const cached = cache.sourceFiles.get(norm);
            if (cached) {
              try {
                const stat = syncFs.statSync(fileName, { bigint: true });
                const stamp = `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`;
                if (cached.stamp === stamp) return cached.sourceFile;
              } catch (error) {
                // A removed file must not reuse its old source.
                if (!isFileNotFoundError(error)) throw error;
              }
            }

            const sf = defaultHost.getSourceFile(
              fileName,
              languageVersion,
              onError,
              shouldCreateNewSourceFile,
            );
            if (sf) {
              let stamp: string | undefined;
              try {
                const stat = syncFs.statSync(fileName, { bigint: true });
                stamp = `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`;
              } catch (error) {
                /* Missing files are never reused. */
                if (!isFileNotFoundError(error)) throw error;
              }
              cache.sourceFiles.set(norm, { sourceFile: sf, stamp });
            }
            return sf;
          }

          return defaultHost.getSourceFile(
            fileName,
            languageVersion,
            onError,
            shouldCreateNewSourceFile,
          );
        },
        fileExists: (fileName) => {
          if (resolveVirtualContent(fileName) !== undefined) return true;
          return defaultHost.fileExists(fileName);
        },
        directoryExists: (dirName) => {
          const norm = path.normalize(dirName);
          for (const file of virtualTsFiles.keys()) {
            const dir = path.dirname(file);
            if (dir === norm || dir.startsWith(norm + path.sep)) return true;
          }
          return defaultHost.directoryExists?.(dirName) ?? true;
        },
        readFile: (fileName) => {
          const content = resolveVirtualContent(fileName);
          if (content !== undefined) return content;
          return defaultHost.readFile(fileName);
        },
        writeFile: () => {},
      };

      // Keep FunkScript sources at distinct virtual paths so an explicit .fun
      // import cannot accidentally bind to a same-named TypeScript module.
      host.resolveModuleNames = (names, containingFile) =>
        names.map((name) => {
          if (/^\.{1,2}\//.test(name)) {
            if (name.endsWith(".js")) {
              const regular = ts.resolveModuleName(
                name,
                containingFile,
                compilerOptions,
                defaultHost,
              ).resolvedModule;
              if (regular) return regular;
            }
            const source = resolveFunModule(
              containingFile,
              name,
              (file) =>
                /\.funx?$/.test(file) &&
                virtualTsFiles.has(
                  file + (file.endsWith(".funx") ? ".tsx" : ".ts"),
                ),
              { directories: true },
            );
            if (source)
              return {
                resolvedFileName:
                  source + (source.endsWith(".funx") ? ".tsx" : ".ts"),
                extension: source.endsWith(".funx")
                  ? ts.Extension.Tsx
                  : ts.Extension.Ts,
              };
            if (/\.funx?$/.test(name)) return undefined;
          }
          return ts.resolveModuleName(
            name,
            containingFile,
            compilerOptions,
            host,
          ).resolvedModule;
        });

      const tsDiagnostics: TypeCheckDiagnostic[] = [...earlyDiagnostics];

      if (virtualTsFiles.size > 0) {
        const rootNames = Array.from(virtualTsFiles.keys());
        const program = ts.createProgram({
          rootNames,
          options: compilerOptions,
          host,
          oldProgram: cache?.oldProgram,
        });

        if (cache) {
          cache.oldProgram = program;
        }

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

          const frame = safeCodeFrame(
            meta.funSource,
            {
              start: { line: loc.line, column: loc.column },
              end: loc.endColumn
                ? { line: loc.line, column: loc.endColumn }
                : undefined,
            },
            {
              message,
              highlightCode: options?.highlightCode ?? false,
            },
          );

          const codePrefix = typeof code === "number" ? `TS${code}` : code;
          const header = `${loc.file}:${loc.line}:${loc.column} - ${category} ${codePrefix}: ${message}`;
          const formatted = `${frame ? `${header}\n${frame}` : header}${suggestedAction ? `\n  help: ${suggestedAction}` : ""}`;

          tsDiagnostics.push({
            file: loc.file,
            line: loc.line,
            column: loc.column,
            endLine: loc.endLine,
            endColumn: loc.endColumn,
            message,
            diagnosticCode:
              typeof code === "number" ? `TS${code}` : `FS_${code}`,
            explanation,
            suggestedAction,
            category,
            code,
            frame,
            formatted,
          });
        }

        const collectBindingPatternNames = (
          target: unknown,
          names: Set<string>,
        ): void => {
          if (!target || typeof target !== "object") return;
          const node = target as Record<string, unknown>;
          if (
            (node.kind === "Identifier" || node.kind === "UpperIdentifier") &&
            typeof node.name === "string"
          ) {
            names.add(node.name);
            return;
          }
          if (node.kind === "VariablePattern") {
            collectBindingPatternNames(node.name, names);
            return;
          }
          if (node.kind === "RestPattern") {
            collectBindingPatternNames(node.argument, names);
            return;
          }
          if (node.kind === "RecordPattern" && Array.isArray(node.fields)) {
            for (const field of node.fields as Array<Record<string, unknown>>) {
              if (field.pattern) {
                collectBindingPatternNames(field.pattern, names);
              } else {
                collectBindingPatternNames(field.key, names);
              }
            }
            return;
          }
          if (node.kind === "ArrayPattern" && Array.isArray(node.elements)) {
            for (const elem of node.elements) {
              collectBindingPatternNames(elem, names);
            }
          }
        };

        const getFunScriptUnannotatedBindings = (
          ast?: Program,
        ): Set<string> => {
          const names = new Set<string>();
          const walk = (node: unknown) => {
            if (!node || typeof node !== "object") return;
            const n = node as Record<string, unknown>;
            if (
              n.kind === "TsEscapeDeclaration" ||
              n.kind === "TsEscapeExpression"
            )
              return;
            if (n.kind === "BindingDeclaration" && !n.typeAnnotation) {
              collectBindingPatternNames(n.id, names);
            }
            for (const key of Object.keys(n)) {
              if (key === "span") continue;
              const child = n[key];
              if (Array.isArray(child)) {
                for (const c of child) walk(c);
              } else if (child && typeof child === "object") {
                walk(child);
              }
            }
          };
          walk(ast);
          return names;
        };

        const getFunScriptMemberAccesses = (ast?: Program): Set<string> => {
          const names = new Set<string>();
          const walk = (node: unknown) => {
            if (!node || typeof node !== "object") return;
            const n = node as Record<string, unknown>;
            if (
              n.kind === "TsEscapeDeclaration" ||
              n.kind === "TsEscapeExpression"
            )
              return;
            if (n.kind === "MemberExpression") {
              const prop = n.property as { name?: string } | undefined;
              if (prop?.name) {
                names.add(prop.name);
              }
            }
            for (const key of Object.keys(n)) {
              if (key === "span") continue;
              const child = n[key];
              if (Array.isArray(child)) {
                for (const c of child) walk(c);
              } else if (child && typeof child === "object") {
                walk(child);
              }
            }
          };
          walk(ast);
          return names;
        };

        const getFunScriptTsEscapeRanges = (
          ast: Program | undefined,
          tsCode: string,
        ): Array<{ start: number; end: number }> => {
          const ranges: Array<{ start: number; end: number }> = [];
          let searchFrom = 0;
          const walk = (node: unknown) => {
            if (!node || typeof node !== "object") return;
            const n = node as Record<string, unknown>;
            if (
              (n.kind === "TsEscapeDeclaration" ||
                n.kind === "TsEscapeExpression") &&
              typeof n.code === "string"
            ) {
              const idx = tsCode.indexOf(n.code, searchFrom);
              if (idx !== -1) {
                ranges.push({ start: idx, end: idx + n.code.length });
                searchFrom = idx + n.code.length;
              }
              return;
            }
            for (const key of Object.keys(n)) {
              if (key === "span") continue;
              const child = n[key];
              if (Array.isArray(child)) {
                for (const c of child) walk(c);
              } else if (child && typeof child === "object") {
                walk(child);
              }
            }
          };
          walk(ast);
          return ranges;
        };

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
          const frame = safeCodeFrame(
            fileSource,
            {
              start: { line: span.start.line, column: span.start.column },
              end: { line: span.end.line, column: span.end.column },
            },
            {
              message: customMsg,
              highlightCode: options?.highlightCode ?? false,
            },
          );
          const header = `${filePath}:${span.start.line}:${span.start.column} - ${category} ${code}: ${customMsg}`;
          tsDiagnostics.push({
            file: filePath,
            line: span.start.line,
            column: span.start.column,
            endLine: span.end.line,
            endColumn: span.end.column,
            message: customMsg,
            diagnosticCode: `FS_${code}`,
            explanation,
            suggestedAction,
            related,
            category,
            code,
            frame,
            formatted: frame ? `${header}\n${frame}` : header,
          });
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
        for (const [normFile, meta] of virtualSourceMap) {
          const sf = program.getSourceFile(normFile);
          if (!sf) continue;

          const unannotatedBindings = getFunScriptUnannotatedBindings(meta.ast);
          const memberAccesses = getFunScriptMemberAccesses(meta.ast);
          const tsEscapeRanges = getFunScriptTsEscapeRanges(
            meta.ast,
            meta.tsCode,
          );

          const isOptionType = (t: ts.Type): boolean =>
            t.isUnion()
              ? t.types.length > 0 &&
                t.types.every((m) =>
                  Boolean(checker.getPropertyOfType(m, "~effect/Option")),
                )
              : Boolean(checker.getPropertyOfType(t, "~effect/Option"));

          const isNullishFlag = (t: ts.Type): boolean =>
            Boolean(t.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined));

          const hasDirectNullish = (t: ts.Type): boolean =>
            t.isUnion()
              ? !isOptionType(t) && t.types.some(isNullishFlag)
              : isNullishFlag(t);

          const hasNullishMember = (t: ts.Type): boolean => {
            if (hasDirectNullish(t)) return true;
            const awaited = checker.getAwaitedType(t);
            if (awaited && awaited !== t && hasDirectNullish(awaited)) {
              return true;
            }
            return false;
          };

          const isNodeInTsEscape = (targetNode: ts.Node): boolean => {
            if (tsEscapeRanges.length === 0) return false;
            const pos = targetNode.getStart(sf);
            return tsEscapeRanges.some((r) => pos >= r.start && pos < r.end);
          };

          const isEffectType = (type: ts.Type): boolean => {
            if (!type) return false;
            if (type.isUnion()) return type.types.some((t) => isEffectType(t));
            if (
              type.symbol?.name === "Effect" ||
              type.aliasSymbol?.name === "Effect"
            )
              return true;
            if (
              type.getProperties().some((p) => p.name.includes("effect/Effect"))
            )
              return true;
            const str = checker.typeToString(type);
            return str.startsWith("Effect<") || str.includes("Effect.Effect<");
          };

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
            const frame = safeCodeFrame(
              meta.funSource,
              {
                start: { line: loc.line, column: loc.column },
                end: loc.endColumn
                  ? { line: loc.line, column: loc.endColumn }
                  : undefined,
              },
              {
                message: customMsg,
                highlightCode: options?.highlightCode ?? false,
              },
            );
            const header = `${loc.file}:${loc.line}:${loc.column} - error ${code}: ${customMsg}`;
            tsDiagnostics.push({
              file: loc.file,
              line: loc.line,
              column: loc.column,
              endLine: loc.endLine,
              endColumn: loc.endColumn,
              message: customMsg,
              diagnosticCode: `FS_${code}`,
              explanation,
              suggestedAction,
              category: "error",
              code,
              frame,
              formatted: frame ? `${header}\n${frame}` : header,
            });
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
            const isEntry = isEntryModule(
              meta.funPath,
              meta.ast,
              cwd,
              projectConfig,
            );
            const controlFlowPolicy = {
              allowHoles:
                !!options?.allowHoles ||
                isPathPolicyEnabled(
                  options?.allowHolesPaths,
                  cwd,
                  meta.funPath,
                ),
              allowEarlyReturns:
                !!options?.allowEarlyReturns ||
                isPathPolicyEnabled(
                  options?.allowEarlyReturnsPaths,
                  cwd,
                  meta.funPath,
                ),
            };
            const INPLACE_MUTATING_METHODS = new Set([
              "push",
              "pop",
              "shift",
              "unshift",
              "splice",
              "sort",
              "reverse",
            ]);
            const ERROR_CONSTRUCTORS = new Set([
              "Error",
              "TypeError",
              "RangeError",
              "SyntaxError",
              "ReferenceError",
              "EvalError",
              "URIError",
            ]);

            checkModuleScopeRefs(meta.ast, addAstDiag);
            const processPropertySuggestion = (prop: string): string => {
              switch (prop) {
                case "argv":
                  return "Accept `args: Array<String>` explicitly in library functions and pass CLI args from the entrypoint (or use `@effect/cli`).";
                case "cwd":
                  return "Use the Effect `Path` / `FileSystem` service or pass the working directory explicitly as a parameter.";
                case "stdin":
                case "stdout":
                case "stderr":
                  return "Use Effect `Console` or `Terminal` from `@effect/platform-*`.";
                case "nextTick":
                  return "Use `Effect.yieldNow` or `Effect.forkScoped`.";
                default:
                  return "Use Effect services (`Config`, `Path`, `Terminal`, `Clock`) or isolate runtime-specific access inside an entry module or `ts { ... }` block.";
              }
            };
            const hasUserProcessBinding = (() => {
              let shadowed = false;
              const scan = (n: AstInspectNode | null | undefined) => {
                if (!n || typeof n !== "object" || shadowed) return;
                const nId = astChild(n, "id");
                if (
                  n.kind === "BindingDeclaration" &&
                  nId?.kind === "Identifier" &&
                  astName(nId) === "process"
                ) {
                  shadowed = true;
                  return;
                }
                if (
                  (n.kind === "VariablePattern" || n.kind === "Parameter") &&
                  (astName(astChild(n, "name")) === "process" ||
                    astName(nId) === "process")
                ) {
                  shadowed = true;
                  return;
                }
                if (
                  n.kind === "ImportDeclaration" &&
                  astString(astChild(n, "source"), "value") !== "node:process"
                ) {
                  const specs = [
                    ...astChildren(n, "specifiers"),
                    astChild(n, "defaultImport"),
                    astChild(n, "namespaceImport"),
                  ].filter((s): s is AstInspectNode => s !== null);
                  if (
                    specs.some(
                      (s) =>
                        astName(astChild(s, "local")) === "process" ||
                        astName(s) === "process",
                    )
                  ) {
                    shadowed = true;
                    return;
                  }
                }
                const rec = asRecord(n);
                for (const key of Object.keys(rec)) {
                  if (key === "span" || key === "kind") continue;
                  const val = rec[key];
                  if (Array.isArray(val)) {
                    for (const item of val) {
                      if (isAstNode(item)) scan(item);
                    }
                  } else if (isAstNode(val)) {
                    scan(val);
                  }
                }
              };
              scan(meta.ast);
              return shadowed;
            })();
            const walkAst = (
              node: AstInspectNode | null | undefined,
              parent?: AstInspectNode | null,
              inMutBlock = false,
              inMatchArm = false,
            ) => {
              if (!node || typeof node !== "object") return;
              if (
                node.kind === "TsEscapeDeclaration" ||
                node.kind === "TsEscapeExpression" ||
                node.kind === "JsExpression"
              )
                return;

              const currentInMut =
                inMutBlock || node.kind === "MutBlockExpression";
              const currentInMatchArm =
                node.kind === "FunctionExpression" ||
                node.kind === "ArrowFunction"
                  ? false
                  : inMatchArm;

              checkControlFlowRules(
                node,
                currentInMatchArm,
                controlFlowPolicy,
                addAstDiag,
              );
              checkUnreachableMatchArms(node, addAstDiag);

              if (node.kind === "CallExpression") {
                const callee = astChild(node, "callee");
                const calleeMember = getMemberNames(callee);
                const calleeName = astName(callee);
                const nodeArgs = astChildren(node, "args");
                if (
                  !currentInMut &&
                  calleeMember?.property &&
                  INPLACE_MUTATING_METHODS.has(calleeMember.property)
                ) {
                  addAstDiag(
                    node.span,
                    "INPLACE_MUTATION",
                    `In-place mutation '.${calleeMember.property}()' is quarantined in FunkScript. Arrays are immutable by default outside 'mut (draft) =>' blocks.`,
                    "error",
                    "Direct array mutation outside draft proxy blocks causes accidental state pollution.",
                    `Use immutable functional alternatives (e.g. 'Array.append', 'Array.modify') or wrap local mutations in 'mut (draft) => { ... }'.`,
                  );
                } else if (
                  (callee?.kind === "UpperIdentifier" ||
                    callee?.kind === "Identifier") &&
                  calleeName &&
                  ERROR_CONSTRUCTORS.has(calleeName)
                ) {
                  addAstDiag(
                    node.span,
                    "THROW",
                    `\`${calleeName}(...)\` constructs an unmanaged JavaScript exception. In FunkScript, declare domain failures with 'error Name { ... }' or fail within Effect using 'Effect.fail' or 'Effect.die'.`,
                    "error",
                    "FunkScript avoids raw JavaScript Error exceptions in favor of typed errors or explicit defects.",
                    "Declare a typed error using `error Name { ... }` or use `Effect.dieMessage(...)`.",
                  );
                } else if (
                  callee?.kind === "Identifier" &&
                  calleeName === "fetch"
                ) {
                  addAstDiag(
                    node.span,
                    "NATIVE_API",
                    "`fetch` is an unmanaged native HTTP client returning an untyped Promise. In FunkScript, use '@effect/platform' HttpClient or lift with 'js fetch(...)'.",
                    "error",
                    "Bare fetch returns an unmanaged Promise without typed errors or retry policies.",
                    "Use '@effect/platform' HttpClient or lift with `js fetch(...)`.",
                  );
                } else if (
                  callee?.kind === "Identifier" &&
                  (calleeName === "setTimeout" ||
                    calleeName === "setInterval" ||
                    calleeName === "clearTimeout" ||
                    calleeName === "clearInterval")
                ) {
                  addAstDiag(
                    node.span,
                    "NATIVE_API",
                    `\`${calleeName}\` is an unmanaged native timer. Time and scheduling are Effect services; use 'Effect.sleep' or 'Schedule.spaced' to ensure fibers can be interrupted and tested deterministically.`,
                    "error",
                    "Native timers run outside Effect's fiber scheduler, leak when tasks are cancelled, and cannot be controlled with TestClock.",
                    "Replace with `Effect.sleep(...)` or `Schedule.spaced(...)`.",
                  );
                } else if (
                  callee?.kind === "Identifier" &&
                  (calleeName === "getOrThrow" ||
                    calleeName === "getOrThrowWith")
                ) {
                  addAstDiag(
                    node.span,
                    "THROW",
                    `\`${calleeName}\` throws an unhandled exception at runtime. In FunkScript, handle absence or failure safely using 'getOrElse', pattern matching ('match'), or lift with 'Effect.fromOption'.`,
                    "error",
                    "FunkScript disallows runtime throwing methods.",
                    "Use `Option.getOrElse`, `Option.match`, or `Effect.fromOption`.",
                  );
                } else if (
                  callee?.kind === "UpperIdentifier" &&
                  calleeName === "Date"
                ) {
                  addAstDiag(
                    node.span,
                    "HIDDEN_INPUT",
                    "`Date()` is a hidden input. Time is an Effect service; use 'Clock.currentTimeMillis' or 'DateTime.now' to make code testable.",
                    "error",
                    "Time and randomness are Effect services; reading global non-deterministic constructors creates flaky tests.",
                    "Replace `Date()` with `now <- Clock.currentTimeMillis` or `DateTime.now`.",
                  );
                } else if (calleeMember) {
                  const o = calleeMember.object;
                  const p = calleeMember.property;
                  if (
                    (o === "Semaphore" || (o && /semaphore|sem/i.test(o))) &&
                    (p === "take" || p === "release")
                  ) {
                    addAstDiag(
                      node.span,
                      "MANUAL_SEMAPHORE",
                      `Manual semaphore permit management leaks permits on fiber interruption. Use 'withPermits' instead.`,
                      "error",
                      "Manually calling take and release on a semaphore leaks permits if the fiber is interrupted or fails between take and release.",
                      "Wrap the critical section in 'semaphore.withPermits(n)(effect)' for guaranteed permit acquisition and release.",
                    );
                  } else if (o === "Queue" && p === "unbounded") {
                    addAstDiag(
                      node.span,
                      "UNBOUNDED_QUEUE",
                      `Queue created with infinite capacity. High-volume producers can exhaust memory without backpressure. Prefer 'Queue.bounded(capacity)' or 'Queue.make({ capacity })'.`,
                      "warning",
                      "Unbounded queues buffer work indefinitely without limit. If producers outpace consumers, the queue will grow until memory is exhausted.",
                      "Specify a bounded capacity with 'Queue.bounded(capacity)' or 'Queue.make({ capacity })'.",
                    );
                  } else if (
                    o === "Queue" &&
                    p === "make" &&
                    nodeArgs.length === 0
                  ) {
                    addAstDiag(
                      node.span,
                      "UNBOUNDED_QUEUE",
                      `Queue created with infinite capacity. High-volume producers can exhaust memory without backpressure. Prefer 'Queue.bounded(capacity)' or specify '{ capacity: 1024 }'.`,
                      "warning",
                      "Queue.make() defaults to unbounded capacity in Effect v4.",
                      "Specify a bounded capacity with 'Queue.bounded(capacity)' or 'Queue.make({ capacity })'.",
                    );
                  } else if (o === "Date" && p === "now") {
                    addAstDiag(
                      node.span,
                      "HIDDEN_INPUT",
                      "`Date.now()` is a hidden input. Time is an Effect service; use 'Clock.currentTimeMillis' or 'DateTime.now' to make code testable.",
                      "error",
                      "Time and randomness are Effect services; reading global non-deterministic APIs creates flaky tests.",
                      "Replace `Date.now()` with `now <- Clock.currentTimeMillis` or `DateTime.now`.",
                    );
                  } else if (o === "Math" && p === "random") {
                    addAstDiag(
                      node.span,
                      "HIDDEN_INPUT",
                      "`Math.random()` is a hidden input. Randomness is an Effect service; use 'Random.nextInt', 'Random.next', or 'Random.nextIntBetween' to make code testable.",
                      "error",
                      "Randomness is an Effect service; reading global non-deterministic Math.random creates non-reproducible bugs.",
                      "Replace `Math.random()` with `Random.nextInt` or `Random.next` from the Effect Random service.",
                    );
                  } else if (o === "performance" && p === "now") {
                    addAstDiag(
                      node.span,
                      "HIDDEN_INPUT",
                      "`performance.now()` is a hidden input. Time is an Effect service; use 'Clock.currentTimeNanos' or 'Clock.currentTimeMillis' to make code testable.",
                      "error",
                      "Time is an Effect service; use Clock to measure duration deterministically.",
                      "Replace `performance.now()` with `Clock.currentTimeNanos`.",
                    );
                  } else if (o === "crypto" && p === "randomUUID") {
                    addAstDiag(
                      node.span,
                      "HIDDEN_INPUT",
                      "`crypto.randomUUID()` is a hidden input. Randomness is an Effect service; use 'Random' or 'UUID' schemas to make code testable.",
                      "error",
                      "Randomness is an Effect service; reading crypto directly creates non-reproducible states in tests.",
                      "Use Effect's Random service or validated UUID schemas.",
                    );
                  } else if (o === "crypto" && p === "getRandomValues") {
                    addAstDiag(
                      node.span,
                      "HIDDEN_INPUT",
                      "`crypto.getRandomValues()` is a hidden input. Randomness is an Effect service; use 'Random' to make code testable.",
                      "error",
                      "Randomness is an Effect service; reading crypto directly creates non-reproducible states in tests.",
                      "Use Effect's Random service.",
                    );
                  } else if (o === "JSON" && p === "parse") {
                    addAstDiag(
                      node.span,
                      "THROW",
                      "`JSON.parse` is an unmanaged API that throws SyntaxError on invalid input. In FunkScript, decode JSON safely using Effect's 'Schema.parseJson' or 'Schema.decodeUnknown'.",
                      "error",
                      "JSON.parse throws raw exceptions on malformed input.",
                      "Use `Schema.parseJson(MySchema)` or `Schema.decodeUnknown(MySchema)`.",
                    );
                  } else if (
                    (o === "Option" || o === "Either") &&
                    (p === "getOrThrow" || p === "getOrThrowWith")
                  ) {
                    addAstDiag(
                      node.span,
                      "THROW",
                      `\`${o}.${p}\` throws an unhandled exception at runtime. In FunkScript, handle absence or failure safely using '${o}.getOrElse', pattern matching ('match'), or lift with 'Effect.from${o}'.`,
                      "error",
                      "FunkScript disallows runtime throwing methods.",
                      `Use \`${o}.getOrElse\`, \`${o}.match\`, or \`Effect.from${o}\`.`,
                    );
                  } else if (
                    (o === "globalThis" || o === "window") &&
                    (p === "setTimeout" ||
                      p === "setInterval" ||
                      p === "clearTimeout" ||
                      p === "clearInterval" ||
                      p === "fetch")
                  ) {
                    addAstDiag(
                      node.span,
                      "NATIVE_API",
                      `\`${o}.${p}\` is an unmanaged native API. In FunkScript, use Effect services instead.`,
                      "error",
                      "Unmanaged native APIs bypass Effect cancellation and tracing.",
                      "Use Effect services ('Effect.sleep', '@effect/platform' HttpClient).",
                    );
                  } else if (o === "Reflect") {
                    addAstDiag(
                      node.span,
                      "UNSAFE_REFLECT",
                      `\`Reflect.${p}\` is an unsafe reflection escape hatch that bypasses static type safety.`,
                      "warning",
                      "Reflective property access and dynamic invocation bypass FunkScript's static type and schema guarantees.",
                      "Use `Schema.decodeUnknownOption`, `Record.*`, or type-guard narrowing in `match` instead.",
                    );
                  } else if (
                    !isEntry &&
                    o === "console" &&
                    (p === "log" ||
                      p === "error" ||
                      p === "warn" ||
                      p === "info")
                  ) {
                    addAstDiag(
                      node.span,
                      "NATIVE_API",
                      `\`console.${p}\` writes unmanaged output to global stream. In FunkScript library code, use Effect's 'Console.${p}' service to keep logging contextual, traceable, and testable.`,
                      "error",
                      "Direct console logging in library code bypasses Effect's Logger services and cannot be intercepted or silenced in tests.",
                      `Use \`Console.${p}\` from 'effect'.`,
                    );
                  }
                }
              }

              if (
                node.kind === "Identifier" ||
                node.kind === "UpperIdentifier"
              ) {
                const isProp =
                  parent?.kind === "MemberExpression" &&
                  astChild(parent, "property") === node;
                const isCallee =
                  parent?.kind === "CallExpression" &&
                  astChild(parent, "callee") === node;
                const isBinding =
                  (parent?.kind === "BindingDeclaration" &&
                    astChild(parent, "id") === node) ||
                  parent?.kind === "FunctionDeclaration" ||
                  parent?.kind === "VariablePattern";
                const isImport =
                  parent?.kind === "ImportSpecifier" ||
                  parent?.kind === "ImportDeclaration";
                const isType =
                  parent?.kind === "TypeReferenceNode" ||
                  parent?.kind === "QualifiedTypeReferenceNode";

                const nodeName = astName(node);
                if (
                  !isProp &&
                  !isCallee &&
                  !isBinding &&
                  !isImport &&
                  !isType &&
                  nodeName
                ) {
                  if (nodeName === "fetch") {
                    addAstDiag(
                      node.span,
                      "NATIVE_API",
                      "`fetch` is an unmanaged native HTTP client returning an untyped Promise. In FunkScript, use '@effect/platform' HttpClient or lift with 'js fetch(...)'.",
                      "error",
                      "Bare fetch returns an unmanaged Promise without typed errors or retry policies.",
                      "Use '@effect/platform' HttpClient or lift with `js fetch(...)`.",
                    );
                  } else if (
                    nodeName === "setTimeout" ||
                    nodeName === "setInterval" ||
                    nodeName === "clearTimeout" ||
                    nodeName === "clearInterval"
                  ) {
                    addAstDiag(
                      node.span,
                      "NATIVE_API",
                      `\`${nodeName}\` is an unmanaged native timer. Time and scheduling are Effect services; use 'Effect.sleep' or 'Schedule.spaced'.`,
                      "error",
                      "Native timers run outside Effect's fiber scheduler and cannot be controlled with TestClock.",
                      "Replace with `Effect.sleep(...)` or `Schedule.spaced(...)`.",
                    );
                  } else if (ERROR_CONSTRUCTORS.has(nodeName)) {
                    addAstDiag(
                      node.span,
                      "THROW",
                      `\`${nodeName}\` is an unmanaged JavaScript exception constructor. In FunkScript, declare domain failures with 'error Name { ... }' or fail within Effect using 'Effect.fail' or 'Effect.die'.`,
                      "error",
                      "FunkScript avoids raw JavaScript Error exceptions in favor of typed errors or explicit defects.",
                      "Declare a typed error using `error Name { ... }` or use `Effect.dieMessage(...)`.",
                    );
                  }
                }
              } else if (node.kind === "PipelineExpression") {
                const r = astChild(node, "right");
                const rMember = getMemberNames(r);
                const rName = astName(r);
                if (
                  (rMember &&
                    (rMember.object === "Option" ||
                      rMember.object === "Either") &&
                    (rMember.property === "getOrThrow" ||
                      rMember.property === "getOrThrowWith")) ||
                  (r?.kind === "Identifier" &&
                    (rName === "getOrThrow" || rName === "getOrThrowWith"))
                ) {
                  const targetName = rMember
                    ? `${rMember.object}.${rMember.property}`
                    : rName;
                  const o = rMember?.object ?? "Option";
                  addAstDiag(
                    r?.span || node.span,
                    "THROW",
                    `\`${targetName}\` throws an unhandled exception at runtime. In FunkScript, handle absence or failure safely using 'getOrElse', pattern matching ('match'), or lift to Effect.`,
                    "error",
                    "FunkScript disallows runtime throwing methods.",
                    `Use \`${o}.getOrElse\`, \`${o}.match\`, or \`Effect.from${o}\`.`,
                  );
                } else if (r?.kind === "CallExpression") {
                  const c = astChild(r, "callee");
                  const cMember = getMemberNames(c);
                  const cName = astName(c);
                  if (
                    (cMember &&
                      (cMember.object === "Option" ||
                        cMember.object === "Either") &&
                      (cMember.property === "getOrThrow" ||
                        cMember.property === "getOrThrowWith")) ||
                    (c?.kind === "Identifier" &&
                      (cName === "getOrThrow" || cName === "getOrThrowWith"))
                  ) {
                    const targetName = cMember
                      ? `${cMember.object}.${cMember.property}`
                      : cName;
                    const o = cMember?.object ?? "Option";
                    addAstDiag(
                      c?.span || r.span,
                      "THROW",
                      `\`${targetName}\` throws an unhandled exception at runtime. In FunkScript, handle absence or failure safely using 'getOrElse', pattern matching ('match'), or lift to Effect.`,
                      "error",
                      "FunkScript disallows runtime throwing methods.",
                      `Use \`${o}.getOrElse\`, \`${o}.match\`, or \`Effect.from${o}\`.`,
                    );
                  }
                }
              } else if (node.kind === "MemberExpression") {
                const nodeObj = astChild(node, "object");
                const nodeProp = astChild(node, "property");
                if (
                  nodeObj?.kind === "IndexExpression" &&
                  astChild(nodeObj, "index")?.kind !== "StringLiteral"
                ) {
                  addAstDiag(
                    node.span,
                    "INDEX_OPTION_PROPERTY",
                    "Array indexing returns an Option<T>. Unwrap with match, Option.map, or Option.getOrElse before accessing properties.",
                    "error",
                    "In FunkScript's Pit of Success, array indexing returns an Option<T> to prevent runtime undefined errors. Direct property access on an Option reads undefined at runtime.",
                    "Unwrap with match, Option.map, or Option.getOrElse before accessing properties.",
                  );
                }
                const o = astName(nodeObj);
                const p = astName(nodeProp);
                if (parent?.kind !== "CallExpression") {
                  if (o === "Date" && p === "now") {
                    addAstDiag(
                      node.span,
                      "HIDDEN_INPUT",
                      "`Date.now` is a hidden input. Time is an Effect service; use 'Clock.currentTimeMillis' or 'DateTime.now' to make code testable.",
                      "error",
                    );
                  } else if (o === "Math" && p === "random") {
                    addAstDiag(
                      node.span,
                      "HIDDEN_INPUT",
                      "`Math.random` is a hidden input. Randomness is an Effect service; use 'Random.nextInt', 'Random.next', or 'Random.nextIntBetween' to make code testable.",
                      "error",
                    );
                  } else if (o === "performance" && p === "now") {
                    addAstDiag(
                      node.span,
                      "HIDDEN_INPUT",
                      "`performance.now` is a hidden input. Time is an Effect service; use 'Clock.currentTimeNanos' or 'Clock.currentTimeMillis' to make code testable.",
                      "error",
                    );
                  }
                }
                if (
                  nodeObj?.kind === "Identifier" &&
                  (o === "process" || o === "Bun" || o === "Deno") &&
                  p === "exit" &&
                  !(o === "process" && hasUserProcessBinding)
                ) {
                  addAstDiag(
                    node.span,
                    "PROCESS_EXIT",
                    `\`${o}.exit\` aborts the runtime immediately and skips Effect Scope finalizers.`,
                    "error",
                    "Calling `.exit()` bypasses structured concurrency cleanup and resource finalizers.",
                    "Return a typed failure (`Effect.fail(...)`) and run the root program with `BunRuntime.runMain` or `NodeRuntime.runMain`.",
                  );
                }
              }

              if (!isEntry) {
                // §1.10: Running Effects mid-program
                let runnerName: string | null = null;
                let runnerSpan: Span | null = null;

                if (node.kind === "CallExpression") {
                  const callee = astChild(node, "callee");
                  runnerName = getEffectRunnerName(callee);
                  runnerSpan = callee?.span || node.span || null;
                } else if (node.kind === "PipelineExpression") {
                  const r = astChild(node, "right");
                  if (r?.kind === "CallExpression") {
                    const rCallee = astChild(r, "callee");
                    runnerName = getEffectRunnerName(rCallee);
                    runnerSpan = rCallee?.span || r.span || null;
                  } else {
                    runnerName = getEffectRunnerName(r);
                    runnerSpan = r?.span || node.span || null;
                  }
                }

                if (runnerName && runnerSpan) {
                  addAstDiag(
                    runnerSpan,
                    "EFFECT_RUN",
                    `\`${runnerName}\` executes an Effect mid-program. In FunkScript, library code must compose and return Effects. Only entry modules (e.g. 'main.fun', or modules exporting 'main') may run effects.`,
                    "error",
                    "Running effects mid-program breaks composability, defeats dependency injection with Layer/Context, and prevents the caller from controlling execution or handling errors.",
                    "Return the `Effect` directly from this function and allow the entry module (or main) to execute it.",
                  );
                }

                // §1.11: Reading globals for configuration and ambient process state
                if (node.kind === "MemberExpression") {
                  const obj = astChild(node, "object");
                  const prop = astChild(node, "property");
                  const objName = astName(obj);
                  const propName = astName(prop);
                  if (
                    obj?.kind === "Identifier" &&
                    (objName === "process" ||
                      objName === "Deno" ||
                      objName === "Bun") &&
                    propName === "env" &&
                    !(objName === "process" && hasUserProcessBinding)
                  ) {
                    const fullName = `${objName}.env`;
                    addAstDiag(
                      node.span,
                      "ENV_GLOBAL",
                      `\`${fullName}\` reads environment configuration directly from global state. In FunkScript, library code should declare configuration dependencies using Effect's 'Config' service, or receive configuration as parameters.`,
                      "error",
                      "Reading global environment variables in library code couples modules to ambient state and makes testing and re-configuration difficult.",
                      "Use Effect 'Config' (e.g. `Config.string('VAR')`) or pass configuration explicitly as arguments.",
                    );
                  } else if (
                    obj?.kind === "Identifier" &&
                    objName === "process" &&
                    !hasUserProcessBinding &&
                    propName &&
                    propName !== "env" &&
                    propName !== "exit"
                  ) {
                    addAstDiag(
                      node.span,
                      "PROCESS_GLOBAL",
                      `\`process.${propName}\` reads ambient Node/Bun process state directly. In FunkScript, library code should depend on Effect services instead of global \`process\`.`,
                      "error",
                      "Direct `process` access in library code couples modules to ambient runtime state and makes testing difficult.",
                      processPropertySuggestion(propName),
                    );
                  }
                } else if (
                  node.kind === "Identifier" &&
                  astName(node) === "process" &&
                  !hasUserProcessBinding &&
                  !(
                    parent?.kind === "MemberExpression" &&
                    (astChild(parent, "object") === node ||
                      astChild(parent, "property") === node)
                  ) &&
                  !(
                    parent?.kind === "CallExpression" &&
                    astChild(parent, "callee") === node
                  ) &&
                  !(
                    (parent?.kind === "BindingDeclaration" &&
                      astChild(parent, "id") === node) ||
                    parent?.kind === "FunctionDeclaration" ||
                    parent?.kind === "VariablePattern"
                  ) &&
                  !(
                    parent?.kind === "ImportSpecifier" ||
                    parent?.kind === "ImportDeclaration"
                  ) &&
                  !(
                    parent?.kind === "TypeReferenceNode" ||
                    parent?.kind === "QualifiedTypeReferenceNode"
                  ) &&
                  !(
                    parent?.kind === "FieldEntry" &&
                    astChild(parent, "key") === node
                  ) &&
                  !(
                    parent?.kind === "Parameter" &&
                    astChild(parent, "name") === node
                  )
                ) {
                  addAstDiag(
                    node.span,
                    "PROCESS_GLOBAL",
                    "`process` accesses ambient Node/Bun runtime global state. In FunkScript, library code should use Effect services (`Config`, `Console`, `Terminal`, `Path`, `FileSystem`) instead of passing or reflecting on global `process`.",
                    "error",
                    "Passing or reflecting on global `process` (e.g. `Reflect.get(process, ...)`) bypasses dependency injection and breaks testability.",
                    "Use Effect services (`Config`, `Path`, `Terminal`, `Clock`) or isolate runtime access in an entry module / `ts { ... }` block.",
                  );
                }

                // §1.13: Detached fibers
                if (node.kind === "CallExpression") {
                  const c = astChild(node, "callee");
                  const cMember = getMemberNames(c);
                  if (
                    (cMember?.object === "Effect" &&
                      cMember.property === "forkDetach") ||
                    (c?.kind === "Identifier" && astName(c) === "forkDetach")
                  ) {
                    addAstDiag(
                      c?.span || node.span,
                      "DETACHED_FIBER",
                      "`Effect.forkDetach` creates a detached fiber nobody owns. It keeps running after its caller is interrupted. Use 'Effect.forkScoped' (tied to Scope) or 'Effect.forkChild' (tied to parent fiber) to ensure structured concurrency.",
                      "error",
                      "Detached fibers leak beyond the lifetime of the caller with no owner.",
                      "Use `Effect.forkScoped` (tied to Scope) or `Effect.forkChild` (tied to parent fiber), or long-lived background work in `Layer.effectDiscard(Effect.forkScoped(...))`.",
                    );
                  }
                } else if (node.kind === "PipelineExpression") {
                  const r = astChild(node, "right");
                  const rMember = getMemberNames(r);
                  if (
                    (rMember?.object === "Effect" &&
                      rMember.property === "forkDetach") ||
                    (r?.kind === "Identifier" && astName(r) === "forkDetach")
                  ) {
                    addAstDiag(
                      r?.span || node.span,
                      "DETACHED_FIBER",
                      "`Effect.forkDetach` creates a detached fiber nobody owns. It keeps running after its caller is interrupted. Use 'Effect.forkScoped' (tied to Scope) or 'Effect.forkChild' (tied to parent fiber) to ensure structured concurrency.",
                      "error",
                      "Detached fibers leak beyond the lifetime of the caller with no owner.",
                      "Use `Effect.forkScoped` (tied to Scope) or `Effect.forkChild` (tied to parent fiber), or long-lived background work in `Layer.effectDiscard(Effect.forkScoped(...))`.",
                    );
                  } else if (r?.kind === "CallExpression") {
                    const c = astChild(r, "callee");
                    const cMember = getMemberNames(c);
                    if (
                      (cMember?.object === "Effect" &&
                        cMember.property === "forkDetach") ||
                      (c?.kind === "Identifier" && astName(c) === "forkDetach")
                    ) {
                      addAstDiag(
                        c?.span || r.span,
                        "DETACHED_FIBER",
                        "`Effect.forkDetach` creates a detached fiber nobody owns. It keeps running after its caller is interrupted. Use 'Effect.forkScoped' (tied to Scope) or 'Effect.forkChild' (tied to parent fiber) to ensure structured concurrency.",
                        "error",
                        "Detached fibers leak beyond the lifetime of the caller with no owner.",
                        "Use `Effect.forkScoped` (tied to Scope) or `Effect.forkChild` (tied to parent fiber), or long-lived background work in `Layer.effectDiscard(Effect.forkScoped(...))`.",
                      );
                    }
                  }
                }

                // § Pit of Success: Untyped literal error in Effect.fail
                if (node.kind === "CallExpression") {
                  const callee = astChild(node, "callee");
                  const calleeMember = getMemberNames(callee);
                  const isFail =
                    (calleeMember?.object === "Effect" &&
                      calleeMember.property === "fail") ||
                    (callee?.kind === "Identifier" &&
                      astName(callee) === "fail");
                  const args = astChildren(node, "args");
                  if (isFail && args.length > 0) {
                    const arg = args[0];
                    if (
                      arg.kind === "StringLiteral" ||
                      arg.kind === "NumberLiteral"
                    ) {
                      addAstDiag(
                        arg.span || node.span,
                        "UNTYPED_ERROR",
                        "`Effect.fail` with untyped literal. In FunkScript, library domain errors should be tagged (using Schema.TaggedError or Data.TaggedError) to enable type-safe error discrimination with 'catchTag'.",
                        "warning",
                        "Failing with raw strings or numbers prevents callers from discriminating errors with catchTag or pattern matching.",
                        "Define a tagged error schema or use `Data.TaggedError` to represent expected failures.",
                      );
                    }
                  }
                } else if (node.kind === "PipelineExpression") {
                  const r = astChild(node, "right");
                  const rMember = getMemberNames(r);
                  const isFail =
                    (rMember?.object === "Effect" &&
                      rMember.property === "fail") ||
                    (r?.kind === "Identifier" && astName(r) === "fail");
                  const left = astChild(node, "left");
                  if (
                    isFail &&
                    (left?.kind === "StringLiteral" ||
                      left?.kind === "NumberLiteral")
                  ) {
                    addAstDiag(
                      left.span || node.span,
                      "UNTYPED_ERROR",
                      "`Effect.fail` with untyped literal. In FunkScript, library domain errors should be tagged (using Schema.TaggedError or Data.TaggedError) to enable type-safe error discrimination with 'catchTag'.",
                      "warning",
                      "Failing with raw strings or numbers prevents callers from discriminating errors with catchTag or pattern matching.",
                      "Define a tagged error schema or use `Data.TaggedError` to represent expected failures.",
                    );
                  }
                }
              }

              if (node.kind === "RecordExpression") {
                for (const entry of astChildren(node, "entries")) {
                  if (entry.kind === "FieldEntry") {
                    const key = astName(astChild(entry, "key"));
                    const entryVal = astChild(entry, "value");
                    const val =
                      astString(entryVal, "raw") ||
                      astString(astChildren(entryVal, "parts")[0], "value");
                    if (
                      key === "concurrency" &&
                      (val === '"unbounded"' || val === "unbounded")
                    ) {
                      addAstDiag(
                        entry.span || node.span,
                        "UNBOUNDED_CONCURRENCY",
                        '`concurrency: "unbounded"` can overwhelm system resources. Specify an explicit concurrency limit (e.g. `{ concurrency: 10 }`).',
                        "warning",
                        "Unbounded concurrency can exhaust sockets, file handles, or memory under burst traffic.",
                        "Specify a bounded concurrency number, e.g. `{ concurrency: 10 }`.",
                      );
                    }
                  }
                }
              }

              // § Pit of Success: Eager evaluation in Effect.succeed
              const isPureDataConstructor = (expr: unknown): boolean => {
                if (!expr || typeof expr !== "object") return false;
                const e = expr as Record<string, unknown>;
                if (e.kind !== "CallExpression") return false;
                const c = e.callee as Record<string, unknown> | undefined;
                if (c?.kind === "MemberExpression") {
                  const obj = (c.object as { name?: string } | undefined)?.name;
                  const prop = (c.property as { name?: string } | undefined)
                    ?.name;
                  if (obj === "Option" && (prop === "some" || prop === "none"))
                    return true;
                  if (obj === "Chunk" && (prop === "empty" || prop === "make"))
                    return true;
                  if (
                    obj === "HashMap" &&
                    (prop === "empty" || prop === "make")
                  )
                    return true;
                  if (
                    obj === "HashSet" &&
                    (prop === "empty" || prop === "make")
                  )
                    return true;
                }
                return false;
              };

              let succeedCallee: AstInspectNode | null = null;
              let succeedValue: AstInspectNode | null = null;
              if (node.kind === "CallExpression") {
                succeedCallee = astChild(node, "callee");
                succeedValue = astChildren(node, "args")[0] ?? null;
              } else if (node.kind === "PipelineExpression") {
                succeedCallee = astChild(node, "right");
                succeedValue = astChild(node, "left");
              }
              const succeedMember = getMemberNames(succeedCallee);
              const isSucceed =
                (succeedMember?.object === "Effect" &&
                  succeedMember.property === "succeed") ||
                (succeedCallee?.kind === "Identifier" &&
                  astName(succeedCallee) === "succeed");
              if (
                isSucceed &&
                succeedValue &&
                ((succeedValue.kind === "CallExpression" &&
                  !isPureDataConstructor(succeedValue)) ||
                  succeedValue.kind === "NewExpression")
              ) {
                addAstDiag(
                  succeedValue.span || node.span,
                  "EAGER_SUCCEED",
                  "`Effect.succeed` evaluates its argument eagerly at construction time. If the expression contains function calls or side effects, use `Effect.sync(() => ...)` for deferred evaluation.",
                  "warning",
                  "Passing a function call or constructor to Effect.succeed executes it immediately upon effect construction, not when the effect runs.",
                  "Use `Effect.sync(() => ...)` or `Effect.try(...)` to defer evaluation until the effect is executed.",
                );
              }

              if (
                node.kind === "EffectBlockExpression" ||
                node.kind === "ParBlockExpression"
              ) {
                const readRefs = new Set<string>();
                const getRefOp = (
                  expr: unknown,
                ): { type: "get" | "set"; refName: string } | null => {
                  if (!expr || typeof expr !== "object") return null;
                  const e = expr as Record<string, unknown>;
                  if (e.kind !== "CallExpression") return null;
                  const c = e.callee as Record<string, unknown> | undefined;
                  if (!c || c.kind !== "MemberExpression") return null;
                  const obj = c.object as Record<string, unknown> | undefined;
                  const prop = (c.property as { name?: string } | undefined)
                    ?.name;
                  if (
                    (obj as { name?: string } | undefined)?.name === "Ref" &&
                    (prop === "get" || prop === "set")
                  ) {
                    const args = e.args as unknown[] | undefined;
                    const firstArg = args?.[0] as
                      Record<string, unknown> | undefined;
                    if (
                      firstArg &&
                      (firstArg.kind === "Identifier" ||
                        firstArg.kind === "UpperIdentifier")
                    ) {
                      return { type: prop, refName: firstArg.name as string };
                    }
                  } else if (
                    (prop === "get" || prop === "set") &&
                    (obj?.kind === "Identifier" ||
                      obj?.kind === "UpperIdentifier")
                  ) {
                    return { type: prop, refName: obj.name as string };
                  }
                  return null;
                };

                for (const stmt of astChildren(node, "body")) {
                  const effExpr =
                    stmt.kind === "EffectBindStatement" ||
                    stmt.kind === "EffectDiscardStatement"
                      ? astChild(stmt, "effect")
                      : null;
                  if (effExpr) {
                    const op = getRefOp(effExpr);
                    if (op) {
                      if (op.type === "get") {
                        readRefs.add(op.refName);
                      } else if (
                        op.type === "set" &&
                        readRefs.has(op.refName)
                      ) {
                        addAstDiag(
                          stmt.span,
                          "REF_RACE",
                          `Insecure non-atomic Ref mutation. Consecutive 'Ref.get' and 'Ref.set' on '${op.refName}' creates a concurrency race condition. Use 'Ref.update(${op.refName}, ...)' or 'Ref.modify' for atomic updates.`,
                          "error",
                          "Reading a Ref and subsequently writing to it in separate effect steps allows concurrent fibers to interleave and overwrite state updates.",
                          `Use 'Ref.update(${op.refName}, ...)' or 'Ref.modify' for atomic updates.`,
                        );
                      }
                    }
                  }
                }
              }

              if (
                node.kind === "EffectBlockExpression" &&
                !astBool(node, "unscoped")
              ) {
                const finalExpr = astChild(node, "finalExpression");
                const isUnit =
                  (finalExpr?.kind === "Identifier" ||
                    finalExpr?.kind === "UpperIdentifier") &&
                  astName(finalExpr) === "Void";
                const isIndependentLiteral = (
                  expr: AstInspectNode | null,
                ): boolean => {
                  if (!expr) return false;
                  if (
                    [
                      "NumberLiteral",
                      "StringLiteral",
                      "BooleanLiteral",
                      "TemplateLiteral",
                    ].includes(expr.kind)
                  )
                    return true;
                  if (expr.kind === "ArrayExpression")
                    return astChildren(expr, "elements").every(
                      isIndependentLiteral,
                    );
                  if (expr.kind === "RecordExpression")
                    return astChildren(expr, "entries").every(
                      (entry) =>
                        (entry.kind === "FieldEntry" ||
                          entry.kind === "DotPathEntry") &&
                        isIndependentLiteral(astChild(entry, "value")),
                    );
                  return false;
                };

                if (!isUnit && !isIndependentLiteral(finalExpr)) {
                  // Function parameters shadow module bindings, including
                  // inside nested functions. Never follow a shadowed name.
                  const shadowed = new Set<string>();
                  const collectEnclosingParams = (
                    candidate: AstInspectNode,
                  ): void => {
                    if (
                      !candidate.span ||
                      !node.span ||
                      candidate.span.start.offset > node.span.start.offset ||
                      candidate.span.end.offset < node.span.end.offset
                    )
                      return;
                    if (candidate.kind === "FunctionExpression") {
                      for (const param of astChildren(candidate, "params")) {
                        for (const name of collectPatternVars(
                          astChild(param, "name"),
                        ))
                          shadowed.add(name);
                      }
                    }
                    for (const [key, value] of Object.entries(
                      asRecord(candidate),
                    )) {
                      if (key === "span") continue;
                      if (Array.isArray(value)) {
                        for (const item of value)
                          if (isAstNode(item)) collectEnclosingParams(item);
                      } else if (isAstNode(value))
                        collectEnclosingParams(value);
                    }
                  };
                  if (meta.ast) collectEnclosingParams(meta.ast);
                  for (const statement of astChildren(node, "body")) {
                    if (
                      statement.kind === "BindingDeclaration" ||
                      statement.kind === "EffectBindStatement"
                    ) {
                      for (const name of collectPatternVars(
                        astChild(statement, "id"),
                      ))
                        shadowed.add(name);
                    }
                  }
                  const imports = effectImportNames(meta.ast);
                  for (const name of shadowed) {
                    imports.effect.delete(name);
                    imports.scope.delete(name);
                    imports.acquire.delete(name);
                    imports.finalizer.delete(name);
                  }
                  const findFinalizer = (
                    n: unknown,
                    allowAcquire: boolean,
                  ): { name: string; span: Span } | null => {
                    if (!n || typeof n !== "object") return null;
                    const objNode = n as Record<string, unknown>;
                    if (n !== node && objNode.kind === "EffectBlockExpression")
                      return null;
                    if (objNode.kind === "CallExpression") {
                      const callee = objNode.callee as
                        Record<string, unknown> | undefined;
                      if (callee?.kind === "MemberExpression") {
                        const obj = (
                          callee.object as { name?: string } | undefined
                        )?.name;
                        const prop = (
                          callee.property as { name?: string } | undefined
                        )?.name;
                        if (
                          !!obj &&
                          (imports.effect.has(obj) || imports.scope.has(obj)) &&
                          (prop === "addFinalizer" ||
                            (allowAcquire && prop === "acquireRelease"))
                        ) {
                          return {
                            name: `${obj}.${prop}`,
                            span: objNode.span as Span,
                          };
                        }
                      } else if (callee?.kind === "Identifier") {
                        const calleeName = (callee as { name?: string }).name;
                        if (
                          (!!calleeName && imports.finalizer.has(calleeName)) ||
                          (allowAcquire &&
                            !!calleeName &&
                            imports.acquire.has(calleeName))
                        ) {
                          return {
                            name: calleeName,
                            span: objNode.span as Span,
                          };
                        }
                      }
                    }
                    for (const k of Object.keys(objNode)) {
                      if (k === "span") continue;
                      const val = objNode[k];
                      if (Array.isArray(val)) {
                        for (const item of val) {
                          const res = findFinalizer(item, allowAcquire);
                          if (res) return res;
                        }
                      } else if (val && typeof val === "object") {
                        const res = findFinalizer(val, allowAcquire);
                        if (res) return res;
                      }
                    }
                    return null;
                  };

                  let detectedCall: { name: string; span: Span } | null = null;
                  for (const stmt of astChildren(node, "body")) {
                    const returnsBinding =
                      finalExpr?.kind === "Identifier" &&
                      stmt.kind === "EffectBindStatement" &&
                      astName(astChild(stmt, "id")) === astName(finalExpr);
                    const res = findFinalizer(stmt, returnsBinding);
                    if (res) {
                      detectedCall = res;
                      break;
                    }
                  }
                  if (!detectedCall && finalExpr) {
                    detectedCall = findFinalizer(finalExpr, false);
                  }

                  // Follow resources through aliases, returned containers and
                  // captured closures. An eagerly read property can be an
                  // independent value, but a closure reading it captures the
                  // resource itself for later use.
                  if (!detectedCall && finalExpr) {
                    const bindings = new Map<string, AstInspectNode>();
                    for (const item of meta.ast?.body ?? []) {
                      const decl =
                        item.kind === "ExportDeclaration"
                          ? item.declaration
                          : item;
                      if (
                        decl.kind === "BindingDeclaration" &&
                        decl.id.kind === "Identifier"
                      ) {
                        bindings.set(decl.id.name, decl.init);
                      }
                    }
                    for (const name of shadowed) bindings.delete(name);
                    for (const stmt of astChildren(node, "body")) {
                      if (stmt.kind === "BindingDeclaration") {
                        const name = astName(astChild(stmt, "id"));
                        const init = astChild(stmt, "init");
                        if (name && init) bindings.set(name, init);
                      }
                    }
                    const programs = new Map<string, Program>();
                    for (const entry of virtualSourceMap.values()) {
                      if (entry.ast)
                        programs.set(
                          path.resolve(cwd, entry.funPath),
                          entry.ast,
                        );
                    }
                    const followsAcquire = createResourceProviderResolver({
                      rootFile: path.resolve(cwd, meta.funPath),
                      rootAst: meta.ast!,
                      rootBindings: bindings,
                      rootImports: imports,
                      shadowed,
                      sources: virtualSources,
                      programs,
                    });
                    const source = findScopedResourceEscape(
                      node,
                      finalExpr,
                      sf,
                      checker,
                      followsAcquire,
                    );
                    if (source) {
                      detectedCall = {
                        name: "a scope-bound provider",
                        span: source.span ?? node.span!,
                      };
                    }
                  }

                  if (detectedCall) {
                    const callInfo: { name: string; span: Span } = detectedCall;
                    addAstDiag(
                      callInfo.span,
                      "PREMATURE_FINALIZER_CLOSE",
                      callInfo.name === "a scope-bound provider"
                        ? "A scope-bound resource escapes this effect through the returned value. Its scope closes before the caller can use it."
                        : `Finalizer registered with '${callInfo.name}' in a scoped effect block will execute immediately when this function returns, closing the returned resource or a resource it captures.`,
                      "error",
                      "By default, 'effect' blocks create a scoped boundary ('Effect.scoped'). Scope-bound resources are finalized as soon as the block returns, before the caller can use them.",
                      "Change 'effect' to 'effect (unscoped)' so the resource's lifetime is bound to the caller's scope, or finish using the resource inside this block and return an independent value.",
                    );
                  }
                }
              }

              const nodeRecord = asRecord(node);
              for (const k of Object.keys(nodeRecord)) {
                if (k === "span") continue;
                const child = nodeRecord[k];
                const nextInMatchArm =
                  node.kind === "MatchArm" && k === "body"
                    ? true
                    : currentInMatchArm;
                if (Array.isArray(child)) {
                  for (const c of child) {
                    if (isAstNode(c)) {
                      walkAst(c, node, currentInMut, nextInMatchArm);
                    }
                  }
                } else if (isAstNode(child)) {
                  walkAst(child, node, currentInMut, nextInMatchArm);
                }
              }
            };
            walkAst(meta.ast);
            checkCapturedMutInEffect(meta.ast, addAstDiag);
          }

          const reportUnhandledNullishReturn = (expr: ts.Expression) => {
            let value = expr;
            while (ts.isParenthesizedExpression(value))
              value = value.expression;
            // JSX syntax constructs an element even when a framework's broad
            // JSX.Element type also permits null or undefined children.
            if (
              ts.isJsxElement(value) ||
              ts.isJsxSelfClosingElement(value) ||
              ts.isJsxFragment(value)
            )
              return;
            const retType = checker.getTypeAtLocation(expr);
            if (hasNullishMember(retType)) {
              addCustomDiag(
                expr,
                "UNHANDLED_NULLISH",
                `Return value has nullable/optional type '${checker.typeToString(retType)}' from JS/TS interop.`,
                "Raw 'null' and 'undefined' values cannot flow out of FunkScript returns; absence must be lifted to Option<T> at the interop edge.",
                `Wrap the returned value at the edge with 'fromNullishOr(...)' or 'fromNullishOrElse(..., fallback)' (or '<- js ...' for Promises).`,
              );
            }
          };

          const hasExplicitTypeAnnotation = (expr: ts.Node): boolean => {
            let curr: ts.Node | undefined = expr;
            while (curr && curr.parent) {
              const p: ts.Node = curr.parent;
              if (ts.isParenthesizedExpression(p)) {
                curr = p;
                continue;
              }
              if (
                (ts.isVariableDeclaration(p) ||
                  ts.isParameter(p) ||
                  ts.isPropertyDeclaration(p)) &&
                p.initializer === curr &&
                Boolean(p.type)
              ) {
                return true;
              }
              if (
                ts.isAsExpression(p) ||
                ts.isTypeAssertionExpression(p) ||
                ts.isSatisfiesExpression(p)
              ) {
                return true;
              }
              break;
            }
            return false;
          };

          const isOptionBoundaryAdapter = (expr: ts.Expression): boolean => {
            if (!ts.isCallExpression(expr)) return false;
            const text = expr.expression.getText(sf);
            return (
              text === "Option.getOrNull" || text === "Option.getOrUndefined"
            );
          };

          const reportUnhandledNullishValue = (
            expr: ts.Node,
            type: ts.Type,
            contextDescription: string,
          ) => {
            addCustomDiag(
              expr,
              "UNHANDLED_NULLISH",
              `${contextDescription} has nullable/optional type '${checker.typeToString(type)}' from JS/TS interop.`,
              "Raw 'null' and 'undefined' values cannot flow through FunkScript values; absence must be lifted to Option<T> at the interop edge.",
              `Wrap the value at the edge with 'fromNullishOr(...)' or 'fromNullishOrElse(..., fallback)' (or '<- js ...' for Promises).`,
            );
          };

          const checkBindingTarget = (
            bindingName: ts.BindingName,
            hasInitializer: boolean,
          ): void => {
            if (ts.isIdentifier(bindingName)) {
              if (unannotatedBindings.has(bindingName.text)) {
                const type = checker.getTypeAtLocation(bindingName);
                if (type.flags & ts.TypeFlags.Any) {
                  addCustomDiag(
                    bindingName,
                    "ANY_BINDING",
                    `Cannot infer untyped 'any' for binding '${bindingName.text}'. Values from untyped foreign JavaScript or TypeScript must be explicitly typed as 'Unknown' (e.g. '${bindingName.text}: Unknown = ...') or validated with a schema.`,
                  );
                } else if (hasInitializer && hasNullishMember(type)) {
                  addCustomDiag(
                    bindingName,
                    "UNHANDLED_NULLISH",
                    `Binding '${bindingName.text}' has nullable/optional type '${checker.typeToString(type)}' from JS/TS interop.`,
                    "Raw 'null' and 'undefined' values cannot flow into FunkScript bindings; absence must be lifted to Option<T> at the interop edge.",
                    `Wrap the value at the edge with 'fromNullishOr(...)' or 'fromNullishOrElse(..., fallback)' (or '<- js ...' for Promises).`,
                  );
                }
              }
              return;
            }
            if (
              ts.isObjectBindingPattern(bindingName) ||
              ts.isArrayBindingPattern(bindingName)
            ) {
              for (const elem of bindingName.elements) {
                if (ts.isBindingElement(elem)) {
                  checkBindingTarget(elem.name, hasInitializer);
                }
              }
            }
          };

          const visit = (node: ts.Node): void => {
            if (
              ts.isFunctionDeclaration(node) &&
              (node.name?.text === "__funscriptJs" ||
                node.name?.text === "fromNullishOrElse" ||
                node.name?.text === "fromNullishOr" ||
                node.name?.text === "optionTry")
            )
              return;
            if (
              ts.isClassDeclaration(node) &&
              node.name?.text === "JsInteropError"
            )
              return;
            if (ts.isCallExpression(node) && node.arguments.length >= 1) {
              const calleeText = node.expression.getText(sf);
              if (
                calleeText === "fromNullishOr" ||
                calleeText === "fromNullishOrElse" ||
                calleeText === "Option.fromNullable" ||
                calleeText === "Option.fromNullishOr" ||
                calleeText === "Option.fromUndefinedOr"
              ) {
                const argType = checker.getTypeAtLocation(node.arguments[0]);
                const isOptionValue = isOptionType(argType);
                const argTypeStr = checker.typeToString(argType);
                if (
                  isOptionValue ||
                  ((!argType.isUnion() || !argType.types.some(isNullishFlag)) &&
                    (/^Option</.test(argTypeStr) ||
                      /^Option\.Option</.test(argTypeStr)))
                ) {
                  addCustomDiag(
                    node,
                    "REDUNDANT_OPTION_WRAP",
                    `Value is already an '${argTypeStr}'; calling '${calleeText}' again double-wraps it into 'Option<Option<...>>'.`,
                    "Wrapping an existing Option with fromNullishOr/fromNullishOrElse/Option.fromNullable/Option.fromUndefinedOr creates Option<Option<T>>, which breaks downstream Option.getOrElse and pattern matching.",
                    "Use the Option value directly without calling the Option wrapper again.",
                  );
                }
              } else if (
                (calleeText === "Option.some" ||
                  calleeText === "Effect.succeed") &&
                !isNodeInTsEscape(node) &&
                !hasExplicitTypeAnnotation(node) &&
                !node.typeArguments?.length
              ) {
                const argType = checker.getTypeAtLocation(node.arguments[0]);
                if (hasNullishMember(argType)) {
                  reportUnhandledNullishValue(
                    node.arguments[0],
                    argType,
                    `Argument to '${calleeText}'`,
                  );
                }
              }
            }
            if (
              ts.isObjectLiteralExpression(node) &&
              !isNodeInTsEscape(node) &&
              !hasExplicitTypeAnnotation(node)
            ) {
              for (const prop of node.properties) {
                if (
                  ts.isPropertyAssignment(prop) &&
                  !isOptionBoundaryAdapter(prop.initializer)
                ) {
                  const valType = checker.getTypeAtLocation(prop.initializer);
                  if (hasNullishMember(valType)) {
                    reportUnhandledNullishValue(
                      prop.initializer,
                      valType,
                      "Object property value",
                    );
                  }
                } else if (ts.isShorthandPropertyAssignment(prop)) {
                  const valType = checker.getTypeAtLocation(prop.name);
                  if (hasNullishMember(valType)) {
                    reportUnhandledNullishValue(
                      prop.name,
                      valType,
                      `Object property '${prop.name.text}'`,
                    );
                  }
                }
              }
            } else if (
              ts.isArrayLiteralExpression(node) &&
              !isNodeInTsEscape(node) &&
              !hasExplicitTypeAnnotation(node)
            ) {
              for (const elem of node.elements) {
                if (!ts.isSpreadElement(elem)) {
                  const elemType = checker.getTypeAtLocation(elem);
                  if (hasNullishMember(elemType)) {
                    reportUnhandledNullishValue(
                      elem,
                      elemType,
                      "Array element",
                    );
                  }
                }
              }
            }
            if (ts.isReturnStatement(node) && node.expression) {
              let enc: ts.Node | undefined = node.parent;
              while (
                enc &&
                !ts.isFunctionExpression(enc) &&
                !ts.isArrowFunction(enc) &&
                !ts.isFunctionDeclaration(enc) &&
                !ts.isMethodDeclaration(enc) &&
                !ts.isGetAccessorDeclaration(enc)
              ) {
                enc = enc.parent;
              }
              if (enc && ts.isFunctionExpression(enc) && enc.asteriskToken) {
                const parentCall = enc.parent;
                if (parentCall && ts.isCallExpression(parentCall)) {
                  const calleeText = parentCall.expression.getText(sf);
                  if (
                    calleeText === "Effect.gen" ||
                    calleeText.endsWith(".gen")
                  ) {
                    const retType = checker.getTypeAtLocation(node.expression);
                    if (isEffectType(retType)) {
                      addCustomDiag(
                        node.expression,
                        "NESTED_EFFECT",
                        "Returning an Effect from inside an 'effect' block creates a nested 'Effect<Effect<...>>' that will not be executed. Use '<-' to bind and execute the effect (e.g. 'result <- <effect>; => result').",
                        "An 'effect' block automatically wraps its final value in an Effect. Returning an Effect without binding it means the inner effect is returned as unexecuted data.",
                        "Bind the effect with `<-` before returning it, or return a non-Effect value.",
                      );
                    }
                  }
                }
              }
              const hasExplicitReturnType =
                Boolean(enc?.type) ||
                Boolean(
                  enc &&
                  ts.isFunctionExpression(enc) &&
                  enc.asteriskToken &&
                  enc.parent &&
                  ts.isCallExpression(enc.parent) &&
                  enc.parent.parent &&
                  (ts.isArrowFunction(enc.parent.parent) ||
                    ts.isFunctionExpression(enc.parent.parent) ||
                    ts.isFunctionDeclaration(enc.parent.parent) ||
                    ts.isMethodDeclaration(enc.parent.parent) ||
                    ts.isGetAccessorDeclaration(enc.parent.parent)) &&
                  enc.parent.parent.type,
                );
              if (enc && !hasExplicitReturnType && !isNodeInTsEscape(node)) {
                reportUnhandledNullishReturn(node.expression);
              }
            } else if (
              ts.isArrowFunction(node) &&
              !ts.isBlock(node.body) &&
              !node.type &&
              !(
                node.parent &&
                ts.isCallExpression(node.parent) &&
                ts.isIdentifier(node.parent.expression) &&
                node.parent.expression.text === "__funscriptJs"
              ) &&
              !isNodeInTsEscape(node.body)
            ) {
              reportUnhandledNullishReturn(node.body);
            } else if (
              ts.isYieldExpression(node) &&
              node.asteriskToken &&
              node.expression
            ) {
              const isJsInterop =
                ts.isCallExpression(node.expression) &&
                ts.isIdentifier(node.expression.expression) &&
                node.expression.expression.text === "__funscriptJs";

              if (!isJsInterop) {
                const type = checker.getTypeAtLocation(node.expression);
                const isAny = Boolean(type.flags & ts.TypeFlags.Any);
                if (isAny) {
                  addCustomDiag(
                    node.expression,
                    "ANY_BIND",
                    "Cannot bind untyped 'any' expression in effect block. External asynchronous calls must be explicitly lifted using the 'js' operator (e.g. '<- js <expr>') or validated with a schema.",
                  );
                }
              }
            } else if (ts.isVariableDeclaration(node) && !node.type) {
              checkBindingTarget(node.name, Boolean(node.initializer));
            } else if (ts.isPropertyAccessExpression(node)) {
              if (memberAccesses.has(node.name.text)) {
                const targetType = checker.getTypeAtLocation(node.expression);
                if (targetType.flags & ts.TypeFlags.Any) {
                  if (
                    !ts.isPropertyAccessExpression(node.expression) &&
                    !ts.isElementAccessExpression(node.expression)
                  ) {
                    addCustomDiag(
                      node.name,
                      "ANY_ACCESS",
                      `Cannot access property '${node.name.text}' on untyped 'any' value. External values must be typed as 'Unknown' and validated with a schema before accessing properties.`,
                    );
                  }
                }
              }
            } else if (ts.isElementAccessExpression(node)) {
              const targetType = checker.getTypeAtLocation(node.expression);
              if (targetType.flags & ts.TypeFlags.Any) {
                if (
                  !ts.isPropertyAccessExpression(node.expression) &&
                  !ts.isElementAccessExpression(node.expression)
                ) {
                  addCustomDiag(
                    node.argumentExpression,
                    "ANY_ACCESS",
                    "Cannot access index on untyped 'any' value. External values must be typed as 'Unknown' and validated with a schema.",
                  );
                }
              }
            } else if (ts.isCallExpression(node)) {
              const calleeType = checker.getTypeAtLocation(node.expression);
              if (calleeType.flags & ts.TypeFlags.Any) {
                if (
                  !ts.isPropertyAccessExpression(node.expression) &&
                  !ts.isElementAccessExpression(node.expression)
                ) {
                  addCustomDiag(
                    node.expression,
                    "ANY_CALL",
                    "Cannot call untyped 'any' value as a function. External functions must have typed signatures or be adapted with an explicit signature.",
                  );
                }
              }
            }
            ts.forEachChild(node, visit);
          };
          visit(sf);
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

    return yield* typeCheckVirtualFiles(virtualFiles, options);
  });
