import { expect, it } from "vitest";
import * as path from "node:path";
import { Parser } from "../src/parser/parser.js";
import { Lexer } from "../src/lexer/lexer.js";
import { resolveImportedFacts } from "../src/compiler/schemas/imported-facts.js";

function resolve(barrel: string) {
  const root = path.resolve("tests/virtual-schema-facts");
  const file = path.join(root, "main.fun");
  const source = 'import { Public as Local } from "./barrel.js"';
  const program = new Parser(
    new Lexer(source, file).tokenize(),
    file,
    source,
  ).parse();
  return resolveImportedFacts(
    program,
    file,
    new Map([
      [path.join(root, "barrel.fun"), barrel],
      [path.join(root, "model.fun"), "export schema Item = { name: String }"],
    ]),
  );
}

it("tracks schema fields across a type-only barrel without granting runtime codecs", () => {
  const facts = resolve('export type { Item as Public } from "./model.js"');
  expect(
    facts.importedSchemaFields.get("Local")?.map((f) => f.name.name),
  ).toEqual(["name"]);
  expect(facts.importedSchemaKinds.get("Local")).toBe("static");
  expect(facts.importedIdentitySchemas.has("Local")).toBe(false);
  expect(facts.importedDataSchemas.has("Local")).toBe(false);
});

it("resolves renamed runtime codecs through a barrel", () => {
  const facts = resolve('export { Item as Public } from "./model.js"');
  expect(facts.importedIdentitySchemas.has("Local")).toBe(true);
  expect(facts.importedDataSchemas.has("Local")).toBe(true);
});

it("stops a cyclic re-export without inventing fields or runtime codecs", () => {
  const facts = resolve('export { Public } from "./barrel.js"');
  expect(facts.importedSchemaFields.has("Local")).toBe(false);
  expect(facts.importedDataSchemas.has("Local")).toBe(false);
});
