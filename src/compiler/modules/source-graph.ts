import * as fs from "node:fs";
import * as path from "node:path";
import type { Program } from "../../ast/types.js";
import { FunScriptError } from "../../errors.js";
import { Lexer } from "../../lexer/lexer.js";
import { Parser } from "../../parser/parser.js";
import { resolveFunModule, sourceFileExists } from "./resolution.js";

export interface FunSourceGraphEntry {
  file: string;
  source: string;
}

export interface FunSourceGraphOptions {
  cwd?: string;
  /**
   * In-memory sources keyed by an absolute or cwd-relative path. These take
   * precedence over the filesystem so editor buffers can be checked without
   * writing them to disk.
   */
  sources?: ReadonlyMap<string, string>;
}

/**
 * Collect a local FunkScript module graph, including transitive imports and
 * re-exports. Non-FunkScript modules are left for the TypeScript host.
 */
export function collectFunSourceGraph(
  entryFiles: readonly string[],
  options: FunSourceGraphOptions = {},
): FunSourceGraphEntry[] {
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const virtualSources = new Map(
    [...(options.sources ?? [])].map(([file, source]) => [
      path.isAbsolute(file) ? path.normalize(file) : path.resolve(cwd, file),
      source,
    ]),
  );
  const queue = entryFiles.map((file) =>
    path.isAbsolute(file) ? path.normalize(file) : path.resolve(cwd, file),
  );
  const seen = new Set<string>();
  const graph: FunSourceGraphEntry[] = [];

  for (let index = 0; index < queue.length; index++) {
    const file = queue[index];
    if (seen.has(file)) continue;
    seen.add(file);

    const source = virtualSources.get(file) ?? fs.readFileSync(file, "utf8");
    graph.push({ file, source });

    let body: Program["body"];
    try {
      body = new Parser(
        new Lexer(source, file).tokenize(),
        file,
        source,
      ).parse().body;
    } catch (error) {
      if (!(error instanceof FunScriptError)) throw error;
      // The checker reports syntax diagnostics for this source.
      continue;
    }

    for (const declaration of body) {
      if (
        declaration.kind !== "ImportDeclaration" &&
        declaration.kind !== "ExportFromDeclaration"
      )
        continue;
      const specifier = declaration.source.parts
        .map((part) => (part.kind === "StringRawPart" ? part.value : ""))
        .join("");
      const target = resolveFunModule(
        file,
        specifier,
        (candidate) =>
          virtualSources.has(path.normalize(candidate)) ||
          sourceFileExists(candidate),
        { directories: true },
      );
      if (target) queue.push(target);
    }
  }

  return graph;
}
