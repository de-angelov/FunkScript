import * as path from "node:path";
import type { SourceFile } from "typescript71/ast";
import { API, type Checker, type Program } from "typescript71/sync";
import {
  JSX_INTRINSICS_DECLARATION,
  TS_RESET_DECLARATION,
  TYPE_FEST_DECLARATION,
} from "./typescript-intrinsics.js";
import { TypeScript7Context } from "./typescript7-context.js";

// Compiler passes are synchronous and can share one unref'ed native process.
// Each probe still owns and disposes its own isolated project snapshot.
let api: API | undefined;

/** The generated root and unsaved auxiliary sources needed by compiler probes. */
export interface TypeScriptProbeSources {
  getNormalizedFilename(): string;
  getAuxiliarySources(): ReadonlyMap<string, string>;
}

/** Analyze generated code under the compiler's strict, project-independent settings. */
export function withTypeScript7Probe<T>(
  sources: TypeScriptProbeSources,
  generated: string,
  inspect: (sourceFile: SourceFile, checker: Checker, program: Program) => T,
): T | undefined {
  const filename = path.resolve(sources.getNormalizedFilename());
  const files = new Map([
    ...sources.getAuxiliarySources(),
    [filename, generated] as const,
    [
      path.resolve("__funscript_ts_reset__.d.ts"),
      TS_RESET_DECLARATION,
    ] as const,
    [
      path.resolve("__funscript_type_fest__.d.ts"),
      TYPE_FEST_DECLARATION,
    ] as const,
  ]);
  if (
    filename.endsWith(".tsx") &&
    !/namespace\s+JSX[\s\S]*?IntrinsicElements/.test(generated)
  ) {
    files.set(
      path.resolve("__funscript_jsx_intrinsics__.d.ts"),
      JSX_INTRINSICS_DECLARATION,
    );
  }
  const native = new TypeScript7Context({
    api: (api ??= new API()),
    useProjectConfig: false,
    compilerOptions: { strict: true, strictNullChecks: true },
  });
  try {
    const program = native.update(files);
    const sourceFile = program.getSourceFile(filename);
    return sourceFile
      ? inspect(sourceFile, native.getChecker(), program)
      : undefined;
  } finally {
    native.close();
  }
}
