import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { collectFunSourceGraph } from "../compiler/modules/source-graph.js";
import { funSourceToTypeScriptFile } from "../compiler/modules/source-files.js";
import { Emitter } from "../emitter/emitter.js";
import {
  FunkScriptError,
  isExpectedUriError,
  isFileNotFoundError,
} from "../errors.js";
import { Lexer } from "../lexer/lexer.js";
import { Parser } from "../parser/parser.js";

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
  const absolute = resolve(filename);
  const sources = new Map(openSources);
  sources.set(absolute, source);

  let graph;
  try {
    graph = collectFunSourceGraph([absolute], {
      cwd: dirname(absolute),
      sources,
    });
  } catch (error) {
    if (!(error instanceof FunkScriptError) && !isFileNotFoundError(error)) {
      throw error;
    }
    graph = [{ file: absolute, source }];
  }

  const virtualSources = new Map(
    graph.map((entry) => [entry.file, entry.source]),
  );
  const auxiliary = new Map<string, string>();
  for (const entry of graph) {
    if (entry.file === absolute) continue;
    const virtualFile = funSourceToTypeScriptFile(entry.file);
    if (!virtualFile) continue;
    try {
      const ast = new Parser(
        new Lexer(entry.source, entry.file).tokenize(),
        entry.file,
        entry.source,
      ).parse();
      auxiliary.set(
        virtualFile,
        new Emitter(ast, undefined, {
          allowAmbiguousPipeline: true,
          isJsx: entry.file.endsWith(".funx"),
        }).emit(),
      );
    } catch (error) {
      if (!(error instanceof FunkScriptError)) throw error;
    }
  }

  return { virtualSources, auxiliary };
}
