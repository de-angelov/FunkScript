import { describe, expect, it } from "vitest";
import { findHover } from "../src/lsp/hover.js";

function hoverName(source: string, name: string): string {
  const index = source.indexOf(name);
  const before = source.slice(0, index).split("\n");
  const hover = findHover(source, "file:///project/model.fun", {
    line: before.length - 1,
    character: before.at(-1)!.length,
  });
  return (hover?.contents as { value?: string } | undefined)?.value ?? "";
}

describe("data schema and contract hover", () => {
  it("shows a union schema instead of any", () => {
    const source = `export error ValidationError = { message: String }
export error UsernameTaken = { message: String }
export error InvalidCredentials = { message: String }
export error DatabaseError = { message: String }
export error CryptoError = { message: String }
export schema AppError = ValidationError | UsernameTaken | InvalidCredentials | DatabaseError | CryptoError`;
    const hover = hoverName(source, "AppError");
    expect(hover).toContain("ValidationError");
    expect(hover).toContain("UsernameTaken");
    expect(hover).toContain("CryptoError");
    expect(hover).not.toMatch(/\bany\b/);
  });

  it("preserves generic parameters and multiline schema declarations", () => {
    expect(hoverName("schema Choice<A> = A | String", "Choice")).toContain(
      "schema Choice<A> = A | String",
    );
    expect(
      hoverName('schema Color =\n  | "red"\n  | "blue"', "Color"),
    ).toContain('schema Color =\n  | "red"\n  | "blue"');
  });

  it("shows alias and tagged-union schema declarations", () => {
    expect(hoverName("schema UserId = String", "UserId")).toContain(
      "schema UserId = String",
    );
    expect(hoverName("schema UserId = String", "UserId")).toContain(
      "runtime decoder",
    );
    expect(hoverName("schema Items<A> = Array<A>", "Items")).toContain(
      "schema factory",
    );
    expect(hoverName("schema Key = (String | Number)", "Key")).toContain(
      "runtime decoder",
    );
    const source =
      "schema Animal =\n  | Cat(name: String)\n  | Dog(name: String)";
    expect(hoverName(source, "Animal")).toContain(source);
  });

  it("resolves local schema type references without reporting any", () => {
    const source = "schema UserId = String\nread = (id: UserId) => id";
    const hover = findHover(source, "file:///project/model.fun", {
      line: 1,
      character: source.split("\n")[1]!.indexOf("UserId"),
    });
    const text =
      (hover?.contents as { value?: string } | undefined)?.value ?? "";
    expect(text).toContain("schema UserId = String");
    expect(text).not.toMatch(/\bany\b/);
  });

  it("resolves union and record schema references", () => {
    for (const [declaration, name, annotation] of [
      ["schema E = String | Number", "E", "E"],
      ["schema Person = { name: String }", "Person", "Person"],
    ] as const) {
      const source = `${declaration}\nread = (value: ${annotation}) => value`;
      const hover = findHover(source, "file:///project/model.fun", {
        line: 1,
        character: source.split("\n")[1]!.indexOf(annotation),
      });
      const text =
        (hover?.contents as { value?: string } | undefined)?.value ?? "";
      expect(text, name).not.toMatch(/\bany\b/);
      expect(text, name).toContain(name);
      if (name === "E") expect(text).toContain("String | Number");
    }
  });

  it("does not mistake a shadowing generic type parameter for a schema", () => {
    const source =
      "schema Item = String\nidentity = <Item>(value: Item) => value";
    const line = source.split("\n")[1]!;
    const hover = findHover(source, "file:///project/model.fun", {
      line: 1,
      character: line.lastIndexOf("Item"),
    });
    expect(JSON.stringify(hover)).not.toContain("schema Item = String");
  });

  it("shows the generic schema declaration for a generic reference", () => {
    const source = "schema Maybe<A> = A | String\nfoo: Maybe<Number> = 42";
    const hover = findHover(source, "file:///project/model.fun", {
      line: 1,
      character: source.split("\n")[1]!.indexOf("Maybe"),
    });
    expect(JSON.stringify(hover)).toContain("schema Maybe<A> = A | String");
  });
  it("explains how to instantiate a generic data schema", () => {
    const hover = hoverName(
      "export schema Page<A> = { items: Array<A>, next: Option<String> }",
      "Page",
    );
    expect(hover).toContain("Generic data schema");
    expect(hover).toContain("Page(schemaForA)");
    expect(hover).toContain("runtime schemas");
  });

  it("distinguishes generic callback contracts from validated data", () => {
    const hover = hoverName(
      "export schema Handler<A> = { handle: (value: A) => Void }",
      "Handler",
    );
    expect(hover).toContain("Compile-time contract");
    expect(hover).toContain("does not validate data or callbacks");
  });

  it("recognizes a contract that refers to another local contract", () => {
    const source =
      "schema Callback = (value: String) => Void\nexport schema Props = { run: Callback }";
    expect(hoverName(source, "Props")).toContain("Compile-time contract");
  });

  it("identifies ordinary data schemas and avoids claims for invalid declarations", () => {
    expect(
      hoverName("export schema Country = { name: String }", "Country"),
    ).toContain("Data schema");
    expect(
      hoverName("export schema Box<A> = { value: Unknown }", "Box"),
    ).not.toContain("Generic data schema");
  });

  it("labels tagged and structural unions", () => {
    expect(
      hoverName(
        "export schema Shape =\n  | Circle(radius: Number)\n  | Rect(width: Number)",
        "Shape",
      ),
    ).toContain("**Tagged union schema**");
    expect(
      hoverName('export schema Color =\n  | "red"\n  | "blue"', "Color"),
    ).toContain("**Union schema**");
  });

  it("labels contract and generic tagged unions", () => {
    const contract = `export schema Callback = (value: String) => Void
export schema Handler = | Run(callback: Callback) | Idle`;
    expect(hoverName(contract, "Handler")).toContain(
      "**Compile-time contract**",
    );
    expect(
      hoverName("export schema Event<A> = | Loaded(value: A) | Empty", "Event"),
    ).toContain("**Generic tagged union schema**");
  });

  it("does not label a shadowing parameter as the schema declaration", () => {
    const source =
      "schema Page<A> = { value: A }\nexport read = (Page: String) => Page";
    const line = source.split("\n")[1]!;
    const hover = findHover(source, "file:///project/model.fun", {
      line: 1,
      character: line.indexOf("Page"),
    });
    expect(JSON.stringify(hover)).not.toContain("Generic data schema");
  });
});

it("distinguishes decodable shorthand unions, factories, and static unions", () => {
  expect(
    hoverName(
      "schema A = { x: String }\nschema B = { y: Number }\nschema Either = A | B",
      "Either",
    ),
  ).toContain("runtime decoder");
  expect(
    hoverName(
      "error Bad = {}\nerror Worse = {}\nschema Failure = Bad | Worse",
      "Failure",
    ),
  ).toContain("original error classes");
  expect(hoverName("schema Choice<A> = A | String", "Choice")).toContain(
    "schema factory",
  );
  expect(
    hoverName(
      "schema Callback = (s: String) => String\nschema Mixed = String | Callback",
      "Mixed",
    ),
  ).toContain("Compile-time contract");
  expect(
    hoverName(
      "schema Tree<A> = | Leaf(value: A) | Branch(child: Tree<A>)",
      "Tree",
    ),
  ).toContain("Compile-time contract");
});
