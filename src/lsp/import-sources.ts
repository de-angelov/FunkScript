import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { collectProbeImportSources } from "../compiler/modules/probe-sources.js";
import { diskInputStamp } from "../compiler/disk-input.js";
import { isExpectedUriError } from "../errors.js";
import type { Program } from "../ast/types.js";
import {
  compilationSignature,
  type ParsedDocumentCache,
} from "./parsed-documents.js";

export interface SourceDocument {
  uri: string;
  text: string;
}

export interface ImportSources {
  virtualSources: Map<string, string>;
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

/** Fingerprint the on-disk dependencies of a collected import graph. */
export function importSourceDiskInputs(
  filename: string,
  virtualSources: ReadonlyMap<string, string>,
  openSources: ReadonlyMap<string, string>,
): Map<string, string> {
  const inputs = new Map<string, string>();
  const paths = new Set([filename, ...virtualSources.keys()]);
  for (const sourcePath of paths) {
    const file = resolve(sourcePath);
    if (file !== resolve(filename) && !openSources.has(file)) {
      const stamp = diskInputStamp(file);
      if (stamp !== undefined) inputs.set(file, stamp);
    }
    const directory = resolve(file, "..");
    const directoryStamp = diskInputStamp(directory);
    if (directoryStamp !== undefined) inputs.set(directory, directoryStamp);
  }
  return inputs;
}

/** Extract the import/export-from declarations that determine the import graph. */
export function importDeclarationsText(
  source: string,
  ast: Program | null,
): string | undefined {
  if (!ast) return undefined;
  return ast.body
    .filter(
      (item) =>
        item.kind === "ImportDeclaration" ||
        item.kind === "ExportFromDeclaration",
    )
    .map((item) => source.slice(item.span.start.offset, item.span.end.offset))
    .join("\n");
}

/**
 * Return the cached import graph for the current declarations, collecting it
 * when the declarations, open documents, or on-disk dependencies changed.
 */
export function resolveImportSources(
  cache: ParsedDocumentCache | undefined,
  uri: string,
  options: {
    filename: string;
    source: string;
    importDeclarations?: string | undefined;
    openSources: ReadonlyMap<string, string>;
  },
): { imports: ImportSources; cacheHit: boolean } {
  const absolute = resolve(options.filename);
  // The root buffer is supplied separately and overlaid for each request, so
  // edits outside import declarations keep sharing the cached import graph.
  let openSources: ReadonlyMap<string, string> = options.openSources;
  if (openSources.has(absolute)) {
    const copy = new Map(openSources);
    copy.delete(absolute);
    openSources = copy;
  }
  const signature = compilationSignature(
    `${absolute}\0${options.importDeclarations ?? options.source}`,
    openSources,
  );
  let imports = cache?.getImportSources(uri, signature, diskInputStamp);
  const cacheHit = imports !== undefined;
  if (!imports) {
    imports = collectImportSources(
      options.filename,
      options.source,
      openSources,
    );
    cache?.setImportSources(
      uri,
      signature,
      imports,
      importSourceDiskInputs(absolute, imports.virtualSources, openSources),
    );
  }
  // The cached root entry may come from another feature (for example a
  // repaired signature-help buffer). Overlay the request's own root text
  // without mutating the shared cached map.
  if (imports.virtualSources.get(absolute) !== options.source) {
    const virtualSources = new Map(imports.virtualSources);
    virtualSources.set(absolute, options.source);
    imports = { virtualSources, auxiliary: imports.auxiliary };
  }
  return { imports, cacheHit };
}
