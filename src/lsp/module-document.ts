import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isExpectedUriError, isFileNotFoundError } from "../errors.js";
import { sourceFileExists } from "../compiler/modules/resolution.js";
import type { IndexedDocument } from "./completion-types.js";

export function moduleDocumentCandidates(base: string, stem = base): string[] {
  return [
    ...(base.endsWith(".funs") ? [] : [base]),
    `${stem}.fun`,
    `${stem}.funx`,
    `${stem}.ts`,
    `${stem}.tsx`,
    resolve(base, "index.fun"),
    resolve(base, "index.funx"),
  ];
}

export function resolveModuleDoc(
  fromUri: string,
  modulePath: string,
  documents: readonly IndexedDocument[] = [],
): IndexedDocument | null {
  if (!modulePath.startsWith(".")) return null;

  let base: string;
  try {
    base = resolve(dirname(fileURLToPath(fromUri)), modulePath);
  } catch (error) {
    if (!isExpectedUriError(error)) throw error;
    return null;
  }

  const candidates = moduleDocumentCandidates(base);

  for (const doc of documents) {
    try {
      if (candidates.includes(fileURLToPath(doc.uri))) return doc;
    } catch (error) {
      if (!isExpectedUriError(error)) throw error;
    }
  }

  for (const candidate of candidates) {
    try {
      if (sourceFileExists(candidate)) {
        return {
          uri: pathToFileURL(candidate).href,
          text: readFileSync(candidate, "utf8"),
        };
      }
    } catch (error) {
      if (!isFileNotFoundError(error) && !isExpectedUriError(error))
        throw error;
    }
  }

  return null;
}
