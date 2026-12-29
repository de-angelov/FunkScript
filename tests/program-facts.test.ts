import { expect, it } from "vitest";
import { ProgramFacts } from "../src/compiler/analysis/program-facts.js";
import { Lexer } from "../src/lexer/lexer.js";
import { Parser } from "../src/parser/parser.js";

function analyze(source: string) {
  const program = new Parser(new Lexer(source).tokenize()).parse();
  return new ProgramFacts(program.body, {});
}

it("collects source bindings and schema facts without emitting TypeScript", () => {
  const facts = analyze(`schema User = { name: String }
{ runSync } = helpers
user = User({ name: "Ada" })`);
  expect(facts.destructuredBindings.has("runSync")).toBe(true);
  expect(facts.bindings.has("user")).toBe(true);
  expect(facts.identityRecordSchemas.has("User")).toBe(true);
  expect(facts.runtimeSchemaNames.has("User")).toBe(true);
});

it("tracks recursive tagged unions without treating them as record schemas", () => {
  const facts = analyze(
    "schema Tree = | Leaf(value: Number) | Branch(child: Tree)",
  );
  expect(facts.recursiveTaggedUnions.has("Tree")).toBe(true);
  expect(facts.variantFields.get("Branch")).toEqual(["child"]);
  expect(facts.identityRecordSchemas.has("Tree")).toBe(false);
});
