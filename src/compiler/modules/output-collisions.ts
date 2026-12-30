import * as path from "node:path";
import { FunkScriptError } from "../../errors.js";
import { Lexer } from "../../lexer/lexer.js";
import { Parser } from "../../parser/parser.js";
import { nodeCompilerFileSystem, type CompilerFileSystem } from "../host.js";

export function sourceOutputCollision(
  sources: ReadonlyMap<string, string>,
  host: CompilerFileSystem = nodeCompilerFileSystem,
): string | undefined {
  const stems = new Map(
    [...sources.keys()].map((file) => [
      path.resolve(file).replace(/\.funx?$/, ""),
      path.resolve(file),
    ]),
  );
  for (const [file, source] of sources) {
    let declarations;
    try {
      declarations = new Parser(
        new Lexer(source, file).tokenize(),
        file,
        source,
      ).parse().body;
    } catch (error) {
      if (!(error instanceof FunkScriptError)) throw error;
      continue;
    }
    for (const declaration of declarations) {
      if (
        declaration.kind !== "ImportDeclaration" &&
        declaration.kind !== "ExportFromDeclaration"
      )
        continue;
      const firstPart = declaration.source.parts[0];
      if (
        declaration.source.parts.length !== 1 ||
        firstPart?.kind !== "StringRawPart"
      )
        continue;
      const specifier = firstPart.value;
      if (!/^\.{1,2}\//.test(specifier) || !/\.tsx?$/.test(specifier)) continue;
      const target = path.resolve(path.dirname(file), specifier);
      const conflict = stems.get(target.replace(/\.tsx?$/, ""));
      const exists = (targetPath: string): boolean =>
        host.pathExists?.(targetPath) ?? host.fileExists(targetPath);
      if (conflict && exists(target))
        return `Build output collision: '${conflict}' and '${target}' both compile to the same JavaScript module. Rename one of the files.`;
    }
  }
  return undefined;
}
