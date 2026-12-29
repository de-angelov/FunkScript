import { Lexer } from "../../src/lexer/lexer.js";
import { Parser } from "../../src/parser/parser.js";

export function createParser(source: string, filename: string) {
  return new Parser(new Lexer(source, filename).tokenize(), filename, source);
}

export function parse(source: string, filename = "test.fun") {
  return createParser(source, filename).parse();
}
