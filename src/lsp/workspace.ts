import { readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { TextDocumentItem } from "vscode-languageserver/node";
import { isFunSourceFile } from "../compiler/modules/source-files.js";
import { isExpectedUriError, isFileNotFoundError } from "../errors.js";

function isInteropSourceFile(path: string): boolean {
  return /\.[cm]?[jt]sx?$/.test(path);
}

function isWorkspaceSourceFile(path: string): boolean {
  return isFunSourceFile(path) || isInteropSourceFile(path);
}

export function isExpectedFsAccessError(error: unknown): boolean {
  if (isFileNotFoundError(error)) return true;
  if (typeof error !== "object" || error === null || !("code" in error))
    return false;
  const code = (error as { code?: unknown }).code;
  return (
    code === "EACCES" ||
    code === "EPERM" ||
    code === "ENOSYS" ||
    code === "ELOOP"
  );
}

/** Read a fresh workspace view; unsaved open buffers always win over disk. */
export function workspaceSnapshot(
  roots: string[],
  documents: Iterable<TextDocumentItem>,
  interopDocuments: Iterable<TextDocumentItem>,
  options: { allowIncomplete?: boolean } = {},
): {
  fun: TextDocumentItem[];
  interop: TextDocumentItem[];
} | null {
  if (!roots.length) return null;
  const files = new Map<string, TextDocumentItem>();
  const visited = new Set<string>();
  let incomplete = false;
  const excluded = new Set([
    "node_modules",
    ".git",
    ".funkscript",
    "dist",
    "build",
    "coverage",
  ]);
  const canonicalRoots: string[] = [];
  try {
    for (const root of roots) canonicalRoots.push(realpathSync(root));
  } catch (error) {
    if (!isExpectedFsAccessError(error)) throw error;
    return null;
  }
  const indexedTarget = (path: string): boolean =>
    canonicalRoots.some((root) => {
      const child = relative(root, path);
      return (
        child !== ".." &&
        !child.startsWith(`..${sep}`) &&
        !isAbsolute(child) &&
        !child.split(sep).some((part) => excluded.has(part))
      );
    });
  const walk = (directory: string): void => {
    if (visited.has(directory)) return;
    visited.add(directory);
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (excluded.has(entry.name)) continue;
      const path = join(directory, entry.name);
      if (entry.isSymbolicLink()) {
        try {
          const target = realpathSync(path);
          if (
            !indexedTarget(target) ||
            (!statSync(target).isDirectory() && !isWorkspaceSourceFile(target))
          )
            incomplete = true;
        } catch (error) {
          if (!isExpectedFsAccessError(error)) throw error;
          incomplete = true;
        }
        continue;
      }
      if (entry.isDirectory()) {
        walk(path);
        continue;
      }
      if (!entry.isFile() || !isWorkspaceSourceFile(entry.name)) continue;
      const uri = pathToFileURL(path).href;
      files.set(uri, {
        uri,
        languageId: "",
        version: 0,
        text: readFileSync(path, "utf8"),
      });
    }
  };
  try {
    for (const root of canonicalRoots) walk(root);
  } catch (error) {
    if (!isExpectedFsAccessError(error)) throw error;
    return null;
  }
  if (incomplete && !options.allowIncomplete) return null;
  const openFiles = new Map<string, TextDocumentItem>();
  for (const doc of [...documents, ...interopDocuments]) {
    let key = doc.uri;
    if (doc.uri.startsWith("file:")) {
      try {
        const canonical = realpathSync(fileURLToPath(doc.uri));
        if (!indexedTarget(canonical) && !options.allowIncomplete) return null;
        key = pathToFileURL(canonical).href;
      } catch (error) {
        if (!isExpectedFsAccessError(error)) throw error;
      }
    }
    const previous = openFiles.get(key);
    if (previous && previous.text !== doc.text && !options.allowIncomplete)
      return null;
    openFiles.set(key, doc);
  }
  for (const [uri, doc] of openFiles) files.set(uri, doc);
  const all = [...files.values()];
  return {
    fun: all.filter((doc) => isFunSourceFile(doc.uri)),
    interop: all.filter((doc) => isInteropSourceFile(doc.uri)),
  };
}

export function isUriInWorkspaceRoots(
  uri: string,
  workspaceRoots: readonly string[],
): boolean {
  if (!uri.startsWith("file:")) return false;
  let path: string;
  try {
    path = fileURLToPath(uri);
  } catch (error) {
    if (!isExpectedUriError(error)) throw error;
    return false;
  }
  return workspaceRoots.some((root) => {
    const child = relative(root, path);
    return (
      child !== ".." &&
      !child.startsWith(`..${process.platform === "win32" ? "\\" : "/"}`) &&
      !isAbsolute(child)
    );
  });
}
