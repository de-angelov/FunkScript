import { builtinModules } from "node:module";
import { statSync } from "node:fs";
import * as path from "node:path";
import type { SourceFile } from "typescript71/ast";
import { createFileSystemLayer } from "typescript71/fs";
import {
  API,
  JsxEmit,
  ModuleKind,
  ModuleResolutionKind,
  type Checker,
  type Program,
  type RawCompilerOptions,
  type Snapshot,
  type SyntheticProjectId,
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

interface EditorProject {
  snapshot: Snapshot;
  programId: SyntheticProjectId;
  files: Map<string, string>;
  roots: string[];
  diskInputs: Map<string, string>;
}

// Reuse both the native process and its incremental TypeScript programs across
// editor requests. Keep a small per-file LRU so visiting a new document does
// not discard the warm program for the file being edited.
const MAX_EDITOR_PROJECTS = 6;
let editorNative:
  { cwd: string; api: API; projects: Map<string, EditorProject> } | undefined;

function closeEditorNative(state: NonNullable<typeof editorNative>): void {
  for (const project of state.projects.values()) project.snapshot.dispose();
  state.projects.clear();
  state.api.close();
}

function diskInputStamp(file: string): string | undefined {
  try {
    const stat = statSync(file, { bigint: true });
    return `${stat.dev}:${stat.ino}:${stat.mode}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`;
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      (error.code === "ENOENT" || error.code === "ENOTDIR")
    )
      return "missing";
    return undefined;
  }
}

function editorDiskInputs(
  program: Program,
  files: ReadonlyMap<string, string>,
): Map<string, string> {
  const virtualFiles = new Set(
    [...files.keys()].map((file) => path.resolve(file)),
  );
  const inputs = new Map<string, string>();
  const directories = new Set(
    [...virtualFiles].map((file) => path.dirname(file)),
  );
  for (const name of program.getSourceFileNames()) {
    const file = path.resolve(String(name));
    const pathParts = file.split(path.sep);
    // Installed packages and TypeScript's standard library are immutable for
    // an open editor session; workspace files remain fingerprinted so edits
    // outside the virtual FunkScript buffers invalidate the retained project.
    if (
      virtualFiles.has(file) ||
      pathParts.includes("node_modules") ||
      (pathParts.includes("typescript71") && pathParts.includes("lib"))
    )
      continue;
    const stamp = diskInputStamp(file);
    if (stamp !== undefined) inputs.set(file, stamp);
    directories.add(path.dirname(file));
  }
  for (const directory of directories) {
    const stamp = diskInputStamp(directory);
    if (stamp !== undefined) inputs.set(directory, stamp);
  }
  for (const manifest of [
    "package.json",
    "package-lock.json",
    "pnpm-lock.yaml",
    "yarn.lock",
    "bun.lock",
    "bun.lockb",
  ]) {
    const file = path.resolve(manifest);
    const stamp = diskInputStamp(file);
    if (stamp !== undefined) inputs.set(file, stamp);
  }
  return inputs;
}

function diskInputsChanged(inputs: ReadonlyMap<string, string>): boolean {
  for (const [file, stamp] of inputs)
    if (diskInputStamp(file) !== stamp) return true;
  return false;
}

function reusableEditorApi(): API {
  const cwd = process.cwd();
  if (editorNative?.cwd !== cwd) {
    const previous = editorNative;
    editorNative = undefined;
    if (previous) closeEditorNative(previous);
    editorNative = { cwd, api: new API({ cwd }), projects: new Map() };
  }
  return editorNative.api;
}

function getEditorProject(
  api: API,
  key: string,
  files: Map<string, string>,
  options: RawCompilerOptions,
): EditorProject {
  const state = editorNative;
  if (!state || state.api !== api)
    throw new Error("TypeScript editor process changed during inspection");
  const roots = [...files.keys()];
  const previous = state.projects.get(key);
  if (previous && diskInputsChanged(previous.diskInputs)) {
    previous.snapshot.dispose();
    state.projects.delete(key);
    return getEditorProject(api, key, files, options);
  }
  if (!previous) {
    const snapshot = api.createSnapshot({
      fileSystem: createFileSystemLayer([...files]),
      createPrograms: [{ rootFiles: roots, compilerOptions: options }],
    });
    const program = snapshot.operation.createdPrograms[0];
    if (!program) {
      snapshot.dispose();
      throw new Error("TypeScript editor snapshot did not create a program");
    }
    const project = {
      snapshot,
      programId: program.id,
      files: new Map(files),
      roots,
      diskInputs: editorDiskInputs(program, files),
    };
    state.projects.set(key, project);
    while (state.projects.size > MAX_EDITOR_PROJECTS) {
      const oldest = state.projects.keys().next().value;
      if (oldest === undefined) break;
      const evicted = state.projects.get(oldest);
      state.projects.delete(oldest);
      evicted?.snapshot.dispose();
    }
    return project;
  }

  if (
    files.size === previous.files.size &&
    [...files].every(([file, source]) => previous.files.get(file) === source)
  ) {
    state.projects.delete(key);
    state.projects.set(key, previous);
    return previous;
  }
  const removedPaths = [...previous.files.keys()].filter(
    (file) => !files.has(file),
  );
  const sortedRoots = [...roots].sort();
  const sortedPreviousRoots = [...previous.roots].sort();
  const rootsChanged =
    sortedRoots.length !== sortedPreviousRoots.length ||
    sortedRoots.some((file, index) => file !== sortedPreviousRoots[index]);
  const snapshot = previous.snapshot.update({
    fileSystem: createFileSystemLayer([...files], { removedPaths }),
    ...(rootsChanged
      ? {
          reconfigurePrograms: [
            {
              id: previous.programId,
              rootFiles: roots,
              compilerOptions: options,
            },
          ],
        }
      : { ensurePrograms: true }),
  });
  const project = snapshot.getProject(previous.programId);
  const program = snapshot.getProgram(previous.programId);
  if (!project || !program) {
    snapshot.dispose();
    throw new Error("TypeScript editor snapshot lost its project");
  }
  previous.snapshot.dispose();
  const updated = {
    snapshot,
    programId: previous.programId,
    files: new Map(files),
    roots,
    diskInputs: editorDiskInputs(program, files),
  };
  state.projects.delete(key);
  state.projects.set(key, updated);
  return updated;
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
  inspect: (
    sourceFile: SourceFile,
    checker: Checker,
    api: API,
    program: Program,
  ) => T,
): T | undefined {
  syncJsxProbeIntrinsic(files, options.jsx);
  const includeNodeTypes = [
    ...(options.nodeImportsFrom ?? "").matchAll(/\bfrom\s*["']([^"']+)["']/g),
  ].some((match) => nodeModules.has(match[1]));
  const api = options.reuseNativeProcess ? reusableEditorApi() : new API();
  try {
    const compilerOptions: RawCompilerOptions = {
      strict: true,
      module: ModuleKind.NodeNext,
      moduleResolution: ModuleResolutionKind.NodeNext,
      jsx: JsxEmit.Preserve,
      skipLibCheck: true,
      ...(includeNodeTypes ? { types: ["node"] } : {}),
    };
    if (options.reuseNativeProcess) {
      const key = JSON.stringify([file, compilerOptions]);
      const project = getEditorProject(api, key, files, compilerOptions);
      const program = project.snapshot.getProgram(project.programId);
      const activeProject = project.snapshot.getProject(project.programId);
      const sourceFile = program?.getSourceFile(file);
      if (activeProject && sourceFile && program)
        return inspect(sourceFile, activeProject.checker, api, program);
      return undefined;
    }

    const snapshot = api.createSnapshot({
      fileSystem: createFileSystemLayer([...files]),
      createPrograms: [{ rootFiles: [...files.keys()], compilerOptions }],
    });
    try {
      const program = snapshot.operation.createdPrograms[0];
      const project = snapshot.getProject(program.id);
      const sourceFile = program.getSourceFile(file);
      if (project && sourceFile)
        return inspect(sourceFile, project.checker, api, program);
    } finally {
      snapshot.dispose();
    }
  } catch (error) {
    if (options.reuseNativeProcess) {
      const state = editorNative;
      editorNative = undefined;
      try {
        if (state) closeEditorNative(state);
        else api.close();
      } catch {
        // Preserve the request's failure if the native process has already exited.
      }
    }
    throw error;
  } finally {
    if (!options.reuseNativeProcess) api.close();
  }
}
