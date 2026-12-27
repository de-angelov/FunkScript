import type { RuleSettings } from "./rule-settings.js";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import * as Effect from "effect/Effect";
import type { RawCompilerOptions, TimingInfo } from "typescript71/sync";
import type { CompilerPassTiming, SourceMap } from "../compiler.js";
import type { Program } from "../ast/types.js";
import { toErrorMessage } from "../errors.js";
import { typeCheckVirtualFiles7 } from "./typescript7-result.js";
import type { TypeScript7CheckSession } from "./typescript7-check-session.js";

export { formatDiagnostics } from "./diagnostics.js";
export { isEntryModule } from "./entry-rules.js";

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

export interface TypeCheckCache {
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
        checkedDecoderSkips?: ReadonlyMap<
          string,
          import("./record-contracts.js").CheckedDecoderSkip
        >;
      };
    }
  >;
  clear(): void;
}

export function createTypeCheckCache(): TypeCheckCache {
  return {
    compiledFiles: new Map(),
    clear() {
      this.compiledFiles.clear();
    },
  };
}

export interface CheckSourceTiming extends CompilerPassTiming {
  dependencyMs: number;
  compileMs: number;
  compiledFiles: number;
  reusedCompilations: number;
}

export interface TypeScriptCheckTiming extends CheckSourceTiming {
  preparationMs: number;
  checkMs: number;
  snapshotMs: number;
  reusedSnapshot: boolean;
  native: TimingInfo;
}

export interface CheckOptions {
  ruleSettings?: RuleSettings;
  /** Reject raw TypeScript escapes in all checked FunkScript files. */
  noTs?: boolean;
  noGlobalThis?: boolean;
  barePipelines?: boolean;
  noDeepDestructure?: boolean;
  maxDestructureDepth?: number;
  /** Maximum match depth within a function. Defaults to 2. Use 0 for unlimited depth. */
  maxMatchDepth?: number;
  effectOnly?: string[];
  modularEffectImports?: boolean;
  /** Export compatibility decoders even without local references (default true). */
  exportFromUnknown?: boolean;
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
  /** Allow the final-effect shorthand `=> name <- operation()` (defaults to true). */
  allowEffectReturnBind?: boolean;
  compilerOptions?: RawCompilerOptions;
  cwd?: string;
  highlightCode?: boolean;
  /** Expand and reject broken local FunkScript imports before checking. */
  strictImports?: boolean;
  cache?: TypeCheckCache;
  typeScriptSession?: TypeScript7CheckSession;
  /** Receives native diagnostic checker timings for an editor session. */
  onTypeScriptTiming?: (timing: TypeScriptCheckTiming) => void;
}

export const typeCheckVirtualFiles = typeCheckVirtualFiles7;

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

    return yield* typeCheckVirtualFiles(virtualFiles, {
      ...options,
      strictImports: true,
    });
  });
