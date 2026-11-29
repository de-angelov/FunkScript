import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { TextDocumentItem } from "vscode-languageserver/node";
import { isFileNotFoundError } from "../errors.js";

export function isExpectedFsAccessError(error: unknown): boolean {
  if (isFileNotFoundError(error)) return true;
  if (typeof error !== "object" || error === null || !("code" in error))
    return false;
  const code = (error as { code?: unknown }).code;
  return code === "EACCES" || code === "EPERM" || code === "ENOSYS";
}

/** Read a fresh workspace view; unsaved open buffers always win over disk. */
export function workspaceSnapshot(
  roots: string[],
  documents: Iterable<TextDocumentItem>,
  interopDocuments: Iterable<TextDocumentItem>,
): {
  fun: TextDocumentItem[];
  interop: TextDocumentItem[];
} | null {
  if (!roots.length) return null;
  const files = new Map<string, TextDocumentItem>();
  const visited = new Set<string>();
  const excluded = new Set([
    "node_modules",
    ".git",
    ".funscript",
    "dist",
    "build",
    "coverage",
  ]);
  const walk = (directory: string): void => {
    if (visited.has(directory)) return;
    visited.add(directory);
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (excluded.has(entry.name)) continue;
      const path = join(directory, entry.name);
      if (entry.isSymbolicLink())
        throw new Error("Workspace contains an unindexed symbolic link");
      if (entry.isDirectory()) {
        walk(path);
        continue;
      }
      if (
        !entry.isFile() ||
        !/\.(?:fun|funs|funx|[cm]?[jt]sx?)$/.test(entry.name)
      )
        continue;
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
    for (const root of roots) walk(root);
  } catch (error) {
    if (!isExpectedFsAccessError(error)) throw error;
    return null;
  }
  for (const doc of [...documents, ...interopDocuments])
    files.set(doc.uri, doc);
  const all = [...files.values()];
  return {
    fun: all.filter((doc) => /\.(?:fun|funs|funx)$/.test(doc.uri)),
    interop: all.filter((doc) => /\.[cm]?[jt]sx?$/.test(doc.uri)),
  };
}
