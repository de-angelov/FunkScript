import * as path from "node:path";
import type { Program } from "../../ast/types.js";
import { FunkScriptError } from "../../errors.js";
import { Lexer } from "../../lexer/lexer.js";
import { Parser } from "../../parser/parser.js";
import { nodeCompilerFileSystem, type CompilerFileSystem } from "../host.js";
import { resolveFunModule, sourceFileExists } from "./resolution.js";

export interface FunSourceGraphEntry {
  file: string;
  source: string;
}

export interface FunSourceGraphOptions {
  cwd?: string | undefined;
  /**
   * In-memory sources keyed by an absolute or cwd-relative path. These take
   * precedence over the filesystem so editor buffers can be checked without
   * writing them to disk.
   */
  sources?: ReadonlyMap<string, string> | undefined;
  /** Parsed buffers to reuse instead of lexing and parsing them again. */
  parsedPrograms?: ReadonlyMap<string, Program> | undefined;
  /**
   * Reject explicit missing `.fun`/`.funx` imports and ambiguous local
   * FunkScript candidates. Unresolved `.js` imports are left to TypeScript so
   * path mappings and real JS/TS modules keep working.
   */
  strict?: boolean | undefined;
  /** Keep historical imports isolated from working-tree FunkScript files. */
  virtualOnly?: boolean | undefined;
  /** Optional injected file system host for reading module sources. */
  host?: CompilerFileSystem | undefined;
}

function localFunCandidates(
  importer: string,
  specifier: string,
  exists: (filename: string) => boolean,
): string[] {
  if (!specifier.startsWith(".")) return [];
  const requested = path.resolve(path.dirname(importer), specifier);
  if (/\.funx?$/.test(requested)) return exists(requested) ? [requested] : [];
  if (/\.(?:ts|tsx)$/.test(requested)) return [];
  if (/\.[^/\\.]+$/.test(requested) && !/\.jsx?$/.test(requested)) return [];
  const stem = requested.replace(/\.jsx?$/, "");
  const regular = [
    requested,
    `${stem}.ts`,
    `${stem}.tsx`,
    `${stem}.jsx`,
    `${stem}.mjs`,
    `${stem}.cjs`,
    `${stem}.d.ts`,
    `${stem}.d.mts`,
    `${stem}.d.cts`,
  ];
  if (!/\.[^/\\.]+$/.test(requested)) {
    regular.push(
      path.join(requested, "index.ts"),
      path.join(requested, "index.tsx"),
      path.join(requested, "index.jsx"),
      path.join(requested, "index.mjs"),
      path.join(requested, "index.cjs"),
      path.join(requested, "index.d.ts"),
      path.join(requested, "index.d.mts"),
      path.join(requested, "index.d.cts"),
    );
  }
  if (regular.some(exists)) return [];
  return [
    `${stem}.fun`,
    `${stem}.funx`,
    path.join(requested, "index.fun"),
    path.join(requested, "index.funx"),
  ].filter(exists);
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

  const host = options.host ?? nodeCompilerFileSystem;
  for (let index = 0; index < queue.length; index++) {
    const file = queue[index];
    if (!file || seen.has(file)) continue;
    seen.add(file);

    const source = virtualSources.get(file) ?? host.readFile(file);
    if (source === undefined) {
      throw new Error(`ENOENT: no such file or directory, open '${file}'`);
    }
    graph.push({ file, source });

    let body: Program["body"];
    const parsedProgram = options.parsedPrograms?.get(file);
    if (parsedProgram) {
      body = parsedProgram.body;
    } else {
      try {
        body = new Parser(
          new Lexer(source, file).tokenize(),
          file,
          source,
        ).parse().body;
      } catch (error) {
        if (!(error instanceof FunkScriptError)) throw error;
        // The checker reports syntax diagnostics for this source.
        continue;
      }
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
      const exists = (candidate: string) =>
        virtualSources.has(path.normalize(candidate)) ||
        (!options.virtualOnly && sourceFileExists(candidate, host));
      const target = resolveFunModule(file, specifier, exists);
      if (target) {
        queue.push(target);
        continue;
      }
      if (!options.strict || !specifier.startsWith(".")) continue;
      const candidates = localFunCandidates(file, specifier, exists);
      if (candidates.length > 1) {
        throw new FunkScriptError(
          `Ambiguous local import '${specifier}': ${candidates
            .map((candidate) => path.basename(candidate))
            .join(", ")} all exist. Rename one of them.`,
          declaration.span,
          source,
        );
      }
      if (/\.funx?$/.test(specifier)) {
        throw new FunkScriptError(
          `Local import '${specifier}' could not be resolved to a FunkScript source.`,
          declaration.span,
          source,
        );
      }
    }
  }

  return graph;
}
