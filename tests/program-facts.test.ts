import { expect, it } from "vitest";
import * as path from "node:path";
import { ProgramFacts } from "../src/semantic/program-facts.js";
import { classifyModuleSchemas } from "../src/semantic/schema-classification.js";
import { createSchemaModules } from "../src/compiler/schemas/schema-modules.js";
import { resolveImportedFacts } from "../src/compiler/schemas/imported-facts.js";
import { Lexer } from "../src/lexer/lexer.js";
import { Parser } from "../src/parser/parser.js";

function parse(source: string) {
  return new Parser(new Lexer(source).tokenize()).parse();
}

function analyze(source: string) {
  return new ProgramFacts(parse(source).body, {});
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

it("classifies runtime schemas, member-access roots, transitive contracts, and generic contracts identically", () => {
  const program = parse(`
schema AppRoute = makeRoutes({ home: "/" })
schema PageProps = { route: AppRoute.Home }
schema Handler = (value: Number) => Void
schema Config = { onEvent: Handler }
schema Box<T> = { render: (value: T) => Void }
schema Wrapped = { box: Box<String> }
schema Tree = | Leaf(n: Number) | Node(next: Tree)
`);
  const classified = classifyModuleSchemas(program);
  const facts = new ProgramFacts(program.body, {});

  expect([...classified.runtimeSchemas].sort()).toEqual([
    "AppRoute",
    "PageProps",
    "Tree",
  ]);
  expect(classified.runtimeSchemaRoots.has("AppRoute")).toBe(true);
  expect(classified.recordContracts.has("PageProps")).toBe(false);
  expect([...classified.recordContracts.keys()].sort()).toEqual([
    "Box",
    "Config",
    "Wrapped",
  ]);
  expect([...classified.directGenericContracts]).toEqual(["Box"]);
  expect([...classified.recursiveTaggedUnions]).toEqual(["Tree"]);

  expect([...facts.runtimeSchemaNames].sort()).toEqual(
    [...classified.runtimeSchemas].sort(),
  );
  expect([...facts.recordContracts.keys()].sort()).toEqual(
    [...classified.recordContracts.keys()].sort(),
  );
  expect([...facts.recursiveTaggedUnions]).toEqual([
    ...classified.recursiveTaggedUnions,
  ]);
});

it("reuses shared schema classification across re-exported generic contracts in schema-modules and imported-facts", () => {
  const dir = path.resolve("/virtual/schema-classification");
  const contractsFile = path.join(dir, "contracts.fun");
  const reexportFile = path.join(dir, "reexport.fun");
  const consumerFile = path.join(dir, "consumer.fun");
  const virtualSources = new Map<string, string>([
    [
      contractsFile,
      `export schema Handler = (x: Number) => Void
export schema Box<T> = { render: (x: T) => Void }
export schema Props = { onClick: Handler }`,
    ],
    [reexportFile, `export { Box, Props } from "./contracts"`],
    [
      consumerFile,
      `import { Box, Props } from "./reexport"
export schema Outer = { box: Box<String>, props: Props }`,
    ],
  ]);

  const modules = createSchemaModules(virtualSources);
  const contractsClass = modules.classificationAt(contractsFile);
  expect(contractsClass?.directGenericContracts.has("Box")).toBe(true);
  expect(contractsClass?.recordContracts.has("Props")).toBe(true);

  const consumerClass = modules.classificationAt(consumerFile);
  expect(consumerClass?.recordContracts.has("Outer")).toBe(true);

  const consumerAst = parse(virtualSources.get(consumerFile)!);
  const imported = resolveImportedFacts(
    consumerAst,
    consumerFile,
    virtualSources,
  );
  expect(imported.importedGenericContracts.has("Box")).toBe(true);
  expect(imported.importedRecordContracts.has("Props")).toBe(false); // re-exported, not direct
  expect(imported.importedSchemaKinds.get("Props")).toBe("static");

  const facts = new ProgramFacts(consumerAst.body, imported);
  expect(facts.recordContracts.has("Outer")).toBe(true);
});
