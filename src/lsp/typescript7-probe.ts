import { builtinModules } from "node:module";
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
  setBaseProbeIntrinsics,
  syncJsxProbeIntrinsic,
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
  setBaseProbeIntrinsics(files);
  return files;
}

// Keep the native process warm between interactive requests. Each request
// still creates and disposes its own project snapshot.
let editorNative: { cwd: string; api: API } | undefined;

function reusableEditorApi(): API {
  const cwd = process.cwd();
  if (editorNative?.cwd !== cwd) {
    const previous = editorNative;
    editorNative = undefined;
    previous?.api.close();
    editorNative = { cwd, api: new API({ cwd }) };
  }
  return editorNative.api;
}

/** Inspect one generated file while its native program and checker are alive. */
export function inspectEditorTypeScript<T>(
  file: string,
  files: Map<string, string>,
  options: {
    jsx: boolean;
    nodeImportsFrom?: string;
    reuseNativeProcess?: boolean;
  },
  inspect: (sourceFile: SourceFile, checker: Checker, api: API) => T,
): T | undefined {
  syncJsxProbeIntrinsic(files, options.jsx);
  const includeNodeTypes = [
    ...(options.nodeImportsFrom ?? "").matchAll(/\bfrom\s*["']([^"']+)["']/g),
  ].some((match) => nodeModules.has(match[1]));
  const api = options.reuseNativeProcess ? reusableEditorApi() : new API();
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
  } catch (error) {
    if (options.reuseNativeProcess) {
      editorNative = undefined;
      try {
        api.close();
      } catch {
        // Preserve the request's failure if the native process has already exited.
      }
    }
    throw error;
  } finally {
    if (!options.reuseNativeProcess) api.close();
  }
}
