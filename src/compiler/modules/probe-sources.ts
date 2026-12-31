import { dirname, resolve } from "node:path";
import { collectFunSourceGraph } from "./source-graph.js";
import { funSourceToTypeScriptFile } from "./source-files.js";
import type { Program } from "../../ast/types.js";
import { createElaboratedEmitter } from "../elaborate.js";
import { FunkScriptError, isFileNotFoundError } from "../../errors.js";
import { Lexer } from "../../lexer/lexer.js";
import { Parser } from "../../parser/parser.js";

export interface ProbeImportSources {
  virtualSources: Map<string, string>;
  auxiliary: ReadonlyMap<string, string>;
}

/** Load the transitive FunkScript imports needed by a single-file TS probe. */
export function collectProbeImportSources(
  filename: string,
  source: string,
  openSources: ReadonlyMap<string, string> = new Map(),
  parsedProgram?: Program,
): ProbeImportSources {
  const absolute = resolve(filename);
  const sources = new Map(openSources);
  sources.set(absolute, source);

  let graph;
  try {
    graph = collectFunSourceGraph([absolute], {
      cwd: dirname(absolute),
      sources,
      parsedPrograms: parsedProgram
        ? new Map([[absolute, parsedProgram]])
        : undefined,
    });
  } catch (error) {
    if (!(error instanceof FunkScriptError) && !isFileNotFoundError(error))
      throw error;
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
        createElaboratedEmitter(ast, undefined, {
          allowAmbiguousPipeline: true,
        }).emit(),
      );
    } catch (error) {
      if (!(error instanceof FunkScriptError)) throw error;
    }
  }

  return { virtualSources, auxiliary };
}
