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

export type TypeScriptProbeContext = (
  files: ReadonlyMap<string, string>,
) => TypeScript7Context;

/** Keep a native project alive while one compiler pass refines its input. */
export function createTypeScript7Probe(
  sources: TypeScriptProbeSources,
  getContext?: TypeScriptProbeContext,
) {
  const filename = path.resolve(sources.getNormalizedFilename());
  const files = new Map([
    ...sources.getAuxiliarySources(),
    [filename, ""],
    [
      path.resolve("__funscript_ts_reset__.d.ts"),
      TS_RESET_DECLARATION,
    ] as const,
    [
      path.resolve("__funscript_type_fest__.d.ts"),
      TYPE_FEST_DECLARATION,
    ] as const,
  ]);
  const jsxFile = path.resolve("__funscript_jsx_intrinsics__.d.ts");
  let native: TypeScript7Context | undefined;
  return {
    check(generated: string) {
      files.set(filename, generated);
      if (
        filename.endsWith(".tsx") &&
        !/namespace\s+JSX[\s\S]*?IntrinsicElements/.test(generated)
      ) {
        files.set(jsxFile, JSX_INTRINSICS_DECLARATION);
      } else {
        files.delete(jsxFile);
      }
      const context =
        getContext?.(files) ??
        (native ??= new TypeScript7Context({
          api: (api ??= new API()),
          useProjectConfig: false,
          compilerOptions: {
            strict: true,
            strictNullChecks: true,
            // Probes only need explicitly imported types and the injected
            // intrinsics; scanning every global @types package or the DOM lib
            // per probe is pure overhead.
            types: [],
            lib: ["ES2022"],
          },
        }));
      const program = context.update(files);
      const sourceFile = program.getSourceFile(filename);
      return sourceFile
        ? { sourceFile, checker: context.getChecker(), program }
        : undefined;
    },
    close() {
      native?.close();
    },
  };
}

/** Analyze generated code under the compiler's strict, project-independent settings. */
export function withTypeScript7Probe<T>(
  sources: TypeScriptProbeSources,
  generated: string,
  inspect: (sourceFile: SourceFile, checker: Checker, program: Program) => T,
  getContext?: TypeScriptProbeContext,
): T | undefined {
  const probe = createTypeScript7Probe(sources, getContext);
  try {
    const checked = probe.check(generated);
    return checked
      ? inspect(checked.sourceFile, checked.checker, checked.program)
      : undefined;
  } finally {
    probe.close();
  }
}
