import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { collectProbeImportSources } from "../compiler/modules/probe-sources.js";
import { isExpectedUriError } from "../errors.js";

export interface SourceDocument {
  uri: string;
  text: string;
}

export interface ImportSources {
  virtualSources: ReadonlyMap<string, string>;
  auxiliary: ReadonlyMap<string, string>;
}

/** Convert open editor documents into the absolute-path map used by the graph collector. */
export function sourcesFromDocuments(
  documents: ReadonlyArray<SourceDocument> = [],
): Map<string, string> {
  const sources = new Map<string, string>();
  for (const document of documents) {
    if (!document.uri.startsWith("file:")) continue;
    try {
      sources.set(resolve(fileURLToPath(document.uri)), document.text);
    } catch (error) {
      if (!isExpectedUriError(error)) throw error;
    }
  }
  return sources;
}

/**
 * Compile a file's transitive local FunkScript imports into the virtual sources
 * used for type inference and the auxiliary TypeScript sources used by the
 * language-service context.
 */
export function collectImportSources(
  filename: string,
  source: string,
  openSources: ReadonlyMap<string, string> = new Map(),
): ImportSources {
  return collectProbeImportSources(filename, source, openSources);
}
