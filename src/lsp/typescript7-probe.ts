import { builtinModules } from "node:module";
import { resolve } from "node:path";
import type { SourceFile } from "typescript71/ast";
import { createFileSystemLayer } from "typescript71/fs";
import {
  API,
  JsxEmit,
  ModuleKind,
  ModuleResolutionKind,
  type Checker,
} from "typescript71/sync";
import {
  JSX_INTRINSICS_DECLARATION,
  TS_RESET_DECLARATION,
  TYPE_FEST_DECLARATION,
} from "../compiler/typescript-intrinsics.js";

const nodeModules = new Set(
  builtinModules.flatMap((name) => [name, `node:${name}`]),
);

export function editorProbeFiles(
  file: string,
  text: string,
  files = new Map<string, string>(),
): Map<string, string> {
  files.set(file, text);
  files.set(resolve("__funkscript_ts_reset__.d.ts"), TS_RESET_DECLARATION);
  files.set(resolve("__funkscript_type_fest__.d.ts"), TYPE_FEST_DECLARATION);
  return files;
}

/** Inspect one generated file while its native program and checker are alive. */
export function inspectEditorTypeScript<T>(
  file: string,
  files: Map<string, string>,
  options: { jsx: boolean; nodeImportsFrom?: string },
  inspect: (sourceFile: SourceFile, checker: Checker, api: API) => T,
): T | undefined {
  if (options.jsx)
    files.set(
      resolve("__funkscript_jsx_intrinsics__.d.ts"),
      JSX_INTRINSICS_DECLARATION,
    );
  const includeNodeTypes = [
    ...(options.nodeImportsFrom ?? "").matchAll(/\bfrom\s*["']([^"']+)["']/g),
  ].some((match) => nodeModules.has(match[1]));
  const api = new API();
  try {
    const snapshot = api.createSnapshot({
      fileSystem: createFileSystemLayer([...files]),
      createPrograms: [
        {
          rootFiles: [...files.keys()],
          compilerOptions: {
            strict: true,
            module: ModuleKind.NodeNext,
            moduleResolution: ModuleResolutionKind.NodeNext,
            jsx: JsxEmit.Preserve,
            skipLibCheck: true,
            ...(includeNodeTypes ? { types: ["node"] } : {}),
          },
        },
      ],
    });
    try {
      const program = snapshot.operation.createdPrograms[0];
      const project = snapshot.getProject(program.id);
      const sourceFile = program.getSourceFile(file);
      if (project && sourceFile)
        return inspect(sourceFile, project.checker, api);
    } finally {
      snapshot.dispose();
    }
  } finally {
    api.close();
  }
}
