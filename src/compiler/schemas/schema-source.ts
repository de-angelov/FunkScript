import * as fs from "node:fs";
import * as path from "node:path";
import type {
  ExportFromDeclaration,
  ImportDeclaration,
  Program,
} from "../../ast/types.js";
import { FunkScriptError, isFileNotFoundError } from "../../errors.js";
import { Lexer } from "../../lexer/lexer.js";
import { Parser } from "../../parser/parser.js";
import { resolveFunModule, sourceFileExists } from "../modules/resolution.js";

/** Read dependencies from the editor overlay before falling back to disk. */
export function schemaSource(virtualSources?: ReadonlyMap<string, string>) {
  const read = (file: string): string | undefined => {
    const normalized = path.resolve(file);
    if (virtualSources?.has(normalized)) return virtualSources.get(normalized);
    try {
      return fs.readFileSync(normalized, "utf8");
    } catch (error) {
      if (!isFileNotFoundError(error)) throw error;
      return undefined;
    }
  };
  const exists = (file: string): boolean =>
    virtualSources?.has(path.resolve(file)) === true || sourceFileExists(file);
  const targetOf = (
    item: ImportDeclaration | ExportFromDeclaration,
    from: string,
  ): string | undefined => {
    if (
      (item.kind === "ImportDeclaration" && item.isSideEffect) ||
      item.source.parts.length !== 1 ||
      item.source.parts[0].kind !== "StringRawPart"
    )
      return undefined;
    const source = item.source.parts[0].value;
    return resolveFunModule(from, source, exists);
  };

  function parse(file: string): Program | undefined {
    const source = read(file);
    let program: Program | undefined;
    if (source !== undefined) {
      try {
        program = new Parser(
          new Lexer(source, file).tokenize(),
          file,
          source,
        ).parse();
      } catch (error) {
        /* Reject invalid dependencies. */
        if (!(error instanceof FunkScriptError)) throw error;
      }
    }
    return program;
  }
  return { targetOf, parse };
}
