import { builtinModules } from "node:module";
import { diskInputStamp } from "../compiler/disk-input.js";
import * as path from "node:path";
import type { SourceFile } from "typescript71/ast";
import {
  createFileSystemFromSnapshot,
  createFileSystemLayer,
} from "typescript71/fs";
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

/** Per-program cache populated by editor inspections and dropped on updates. */
export interface EditorInspectionCache {
  get<T>(key: string): T | undefined;
  set<T>(key: string, value: T): void;
}

const EDITOR_INSPECTION_CACHE_LIMIT = 256;

interface EditorProgram {
  snapshot: Snapshot;
  programId: SyntheticProjectId;
  files: Map<string, string>;
  roots: string[];
  compilerOptionsKey: string;
  /**
   * Disk inputs observed by any program in this snapshot. Keep previous
   * projects' dependencies so switching files cannot hide an on-disk edit.
   */
  diskInputs: Map<string, string>;
  /**
   * Virtual paths removed from the overlay. `removedPaths` also hides host
   * files with the same path, so a later on-disk file there requires a fresh
   * snapshot instead of an incremental update.
   */
  tombstones: Set<string>;
  inspectionCache: Map<string, unknown>;
}

interface EditorNative {
  cwd: string;
  api: API;
  program?: EditorProgram | undefined;
}

// Keep one native process and one incrementally updated synthetic program for
// every interactive editor feature. Switching files or features updates the
// same snapshot instead of creating per-file or per-request snapshots.
let editorNative: EditorNative | undefined;

function closeEditorNative(state: EditorNative): void {
  try {
    state.program?.snapshot.dispose();
    state.program = undefined;
  } finally {
    state.api.close();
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
    editorNative = { cwd, api: new API({ cwd }) };
  }
  return editorNative.api;
}

/** Shared native API for hot editor probes and parser-only helpers. */
export function getEditorTypeScriptApi(): API {
  return reusableEditorApi();
}

function createEditorProgram(
  api: API,
  files: Map<string, string>,
  compilerOptions: RawCompilerOptions,
  compilerOptionsKey: string,
): EditorProgram {
  const roots = [...files.keys()];
  const snapshot = api.createSnapshot({
    fileSystem: createFileSystemLayer([...files]),
    createPrograms: [{ rootFiles: roots, compilerOptions }],
  });
  const program = snapshot.operation.createdPrograms[0];
  if (!program) {
    snapshot.dispose();
    throw new Error("TypeScript editor snapshot did not create a program");
  }
  return {
    snapshot,
    programId: program.id,
    files: new Map(files),
    roots,
    compilerOptionsKey,
    diskInputs: editorDiskInputs(program, files),
    tombstones: new Set(),
    inspectionCache: new Map(),
  };
}

function filesMatch(
  previous: ReadonlyMap<string, string>,
  next: ReadonlyMap<string, string>,
): boolean {
  if (previous.size !== next.size) return false;
  for (const [file, source] of next)
    if (previous.get(file) !== source) return false;
  return true;
}

function rootsMatch(previous: readonly string[], next: readonly string[]) {
  if (previous.length !== next.length) return false;
  const sortedPrevious = [...previous].sort();
  const sortedNext = [...next].sort();
  return sortedNext.every((root, index) => root === sortedPrevious[index]);
}

function pathExistsOnDisk(file: string): boolean {
  return diskInputStamp(file) !== "missing";
}

function tombstonesChanged(tombstones: ReadonlySet<string>): boolean {
  for (const file of tombstones) if (pathExistsOnDisk(file)) return true;
  return false;
}

function updateEditorProgram(
  state: EditorNative,
  previous: EditorProgram,
  files: Map<string, string>,
  compilerOptions: RawCompilerOptions,
  compilerOptionsKey: string,
  diskChanged: boolean,
): EditorProgram {
  const roots = [...files.keys()];
  const changedFiles: Array<[string, string]> = [];
  for (const [file, source] of files)
    if (previous.files.get(file) !== source) changedFiles.push([file, source]);
  const removedPaths = [...previous.files.keys()].filter(
    (file) => !files.has(file),
  );
  const tombstones = new Set(previous.tombstones);
  for (const file of files.keys()) tombstones.delete(file);
  for (const file of removedPaths) tombstones.add(file);
  // A host file can never be revealed through a `removedPaths` tombstone, and
  // an earlier tombstone may also hide a file created on disk afterwards.
  const rebuild =
    removedPaths.some(pathExistsOnDisk) || tombstonesChanged(tombstones);
  if (rebuild) {
    const fresh = createEditorProgram(
      state.api,
      files,
      compilerOptions,
      compilerOptionsKey,
    );
    previous.snapshot.dispose();
    state.program = fresh;
    return fresh;
  }
  const reconfigure =
    compilerOptionsKey !== previous.compilerOptionsKey ||
    !rootsMatch(previous.roots, roots);
  const fileSystem =
    changedFiles.length === 0 && removedPaths.length === 0
      ? createFileSystemFromSnapshot(previous.snapshot)
      : createFileSystemFromSnapshot(
          previous.snapshot,
          createFileSystemLayer(changedFiles, { removedPaths }),
        );
  const snapshot = previous.snapshot.update({
    fileSystem,
    ...(reconfigure
      ? {
          reconfigurePrograms: [
            {
              id: previous.programId,
              rootFiles: roots,
              compilerOptions,
            },
          ],
        }
      : { ensurePrograms: true }),
    ...(diskChanged ? { fileNotifications: { invalidateAll: true } } : {}),
  });
  const program = snapshot.getProgram(previous.programId);
  const activeProject = snapshot.getProject(previous.programId);
  if (!program || !activeProject) {
    snapshot.dispose();
    throw new Error("TypeScript editor snapshot lost its program");
  }
  const nextDiskInputs = editorDiskInputs(program, files);
  // After invalidating host filesystem caches, stale paths from earlier
  // projects no longer exist in the new snapshot's state.
  const diskInputs = diskChanged
    ? nextDiskInputs
    : new Map(previous.diskInputs);
  if (!diskChanged) {
    for (const [file, stamp] of nextDiskInputs) diskInputs.set(file, stamp);
  }
  const updated: EditorProgram = {
    snapshot,
    programId: previous.programId,
    files: new Map(files),
    roots,
    compilerOptionsKey,
    diskInputs,
    tombstones,
    inspectionCache: new Map(),
  };
  if (snapshot !== previous.snapshot) previous.snapshot.dispose();
  state.program = updated;
  return updated;
}

/** Inspect one generated file while its native program and checker are alive. */
export function inspectEditorTypeScript<T>(
  file: string,
  files: Map<string, string>,
  options: {
    jsx: boolean;
    nodeImportsFrom?: string;
    /** Retained for callers that used to opt into native reuse. */
    reuseNativeProcess?: boolean;
  },
  inspect: (
    sourceFile: SourceFile,
    checker: Checker,
    api: API,
    program: Program,
    cache: EditorInspectionCache,
  ) => T,
): T | undefined {
  syncJsxProbeIntrinsic(files, options.jsx);
  const includeNodeTypes = [
    ...(options.nodeImportsFrom ?? "").matchAll(/\bfrom\s*["']([^"']+)["']/g),
  ].some((match) => match[1] !== undefined && nodeModules.has(match[1]));
  try {
    const api = reusableEditorApi();
    const state = editorNative;
    if (!state || state.api !== api)
      throw new Error("TypeScript editor process changed during inspection");
    const compilerOptions: RawCompilerOptions = {
      strict: true,
      module: ModuleKind.NodeNext,
      moduleResolution: ModuleResolutionKind.NodeNext,
      jsx: JsxEmit.Preserve,
      skipLibCheck: true,
      ...(includeNodeTypes ? { types: ["node"] } : {}),
    };
    const compilerOptionsKey = JSON.stringify(compilerOptions);
    let active = state.program;
    if (!active) {
      active = createEditorProgram(
        api,
        files,
        compilerOptions,
        compilerOptionsKey,
      );
      state.program = active;
    } else {
      const diskChanged = diskInputsChanged(active.diskInputs);
      const hiddenFileAppeared = tombstonesChanged(active.tombstones);
      const sameFiles = filesMatch(active.files, files);
      const sameOptions = compilerOptionsKey === active.compilerOptionsKey;
      if (!sameFiles || !sameOptions || diskChanged || hiddenFileAppeared) {
        active = updateEditorProgram(
          state,
          active,
          files,
          compilerOptions,
          compilerOptionsKey,
          diskChanged,
        );
      }
    }
    const program = active.snapshot.getProgram(active.programId);
    const project = active.snapshot.getProject(active.programId);
    const sourceFile = program?.getSourceFile(file);
    if (project && sourceFile && program) {
      const store = active.inspectionCache;
      const cache: EditorInspectionCache = {
        get<T>(key: string): T | undefined {
          return store.get(key) as T | undefined;
        },
        set<T>(key: string, value: T): void {
          if (store.size >= EDITOR_INSPECTION_CACHE_LIMIT && !store.has(key)) {
            const oldest = store.keys().next().value;
            if (oldest !== undefined) store.delete(oldest);
          }
          store.set(key, value);
        },
      };
      return inspect(sourceFile, project.checker, api, program, cache);
    }
    return undefined;
  } catch (error) {
    const state = editorNative;
    editorNative = undefined;
    try {
      if (state) closeEditorNative(state);
    } catch {
      // Preserve the request's failure if the native process has already exited.
    }
    throw error;
  }
}
