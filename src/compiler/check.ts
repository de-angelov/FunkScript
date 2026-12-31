import { readSourceFiles } from "./read-source-files.js";
import type {
  CompilePolicy,
  ScopedPolicy,
  DepthPaths,
} from "./project-config.js";
import type { RuleSettings } from "./rule-settings.js";
import * as Effect from "effect/Effect";
import type { RawCompilerOptions, TimingInfo } from "typescript71/sync";
import type { CompilerPassTiming, SourceMap } from "../compiler.js";
import type { Program } from "../ast/types.js";
import { typeCheckVirtualFiles7 } from "./typescript7-result.js";
import type { TypeScript7CheckSession } from "./typescript7-check-session.js";

export { formatDiagnostics } from "./diagnostics.js";
export { isEntryModule } from "./entry-rules.js";

export type DiagnosticCategory = "error" | "warning" | "suggestion" | "message";

export interface DiagnosticLocation {
  file: string;
  line: number;
  column: number;
  endLine?: number | undefined;
  endColumn?: number | undefined;
}

export interface TypeCheckDiagnostic {
  file: string;
  line: number;
  column: number;
  endLine?: number | undefined;
  endColumn?: number | undefined;
  message: string;
  /** Stable FunkScript diagnostic identifier; TypeScript codes remain available in `code`. */
  diagnosticCode?: string | undefined;
  explanation?: string | undefined;
  suggestedAction?: string | undefined;
  related?: DiagnosticLocation | undefined;
  category: DiagnosticCategory;
  code?: number | string | undefined;
  frame?: string | undefined;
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
      dependencyKey?: string | undefined;
      compiled: {
        typescript: string;
        map?: SourceMap | undefined;
        ast?: Program | undefined;
        pipelineStageInputCompanions?: ReadonlyMap<number, string> | undefined;
        checkedDecoderSkips?:
          | ReadonlyMap<
              string,
              import("../semantic/record-contracts.js").CheckedDecoderSkip
            >
          | undefined;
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

export interface CheckOptions
  extends
    CompilePolicy,
    DepthPaths,
    Partial<Record<`${ScopedPolicy}Paths`, string[] | undefined>> {
  ruleSettings?: RuleSettings | undefined;
  effectOnly?: string[] | undefined;
  compilerOptions?: RawCompilerOptions | undefined;
  cwd?: string | undefined;
  highlightCode?: boolean | undefined;
  /** Expand and reject broken local FunkScript imports before checking. */
  strictImports?: boolean | undefined;
  cache?: TypeCheckCache | undefined;
  typeScriptSession?: TypeScript7CheckSession | undefined;
  /** Receives native diagnostic checker timings for an editor session. */
  onTypeScriptTiming?: ((timing: TypeScriptCheckTiming) => void) | undefined;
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
    const virtualFiles = yield* readSourceFiles(
      filePaths,
      options?.cwd ?? process.cwd(),
    );
    return yield* typeCheckVirtualFiles(virtualFiles, {
      ...options,
      strictImports: true,
    });
  });
