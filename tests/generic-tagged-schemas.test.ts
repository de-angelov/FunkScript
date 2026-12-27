import { describe, expect, it } from "vitest";
import { Effect, Schema, SchemaAST } from "effect";
import { compile, execute, typeCheck } from "./helpers/index.js";
import { typeCheckVirtualFiles } from "../src/compiler/check.js";

const resultSource = `
export schema Result<A, E> =
  | Ok(value: A)
  | Err(cause: E)

export numberResult = Result(Schema.Number, Schema.String)
export listResult = Result(Schema.Array(Schema.Number), Schema.String)
`.trim();

describe("generic tagged-union runtime schemas", () => {
  it("emits a schema factory and decodes generic payloads", async () => {
    const compiled = await compile(resultSource);
    expect(compiled.typescript).toContain(
      "export const Result = <A extends Schema.Constraint",
    );
    expect(compiled.typescript).toContain("return Schema.TaggedUnion({");

    const checked = await typeCheck(resultSource);
    expect(checked.success, checked.formattedOutput).toBe(true);

    const mod = await execute(resultSource, {
      scope: { $funkscriptSchemaAST: SchemaAST },
    });
    expect(typeof mod.Result).toBe("function");
    expect(
      Schema.decodeUnknownSync(mod.numberResult)({ _tag: "Ok", value: 1 }),
    ).toEqual({ _tag: "Ok", value: 1 });
    expect(
      Schema.decodeUnknownSync(mod.listResult)({
        _tag: "Ok",
        value: [1, 2],
      }),
    ).toEqual({ _tag: "Ok", value: [1, 2] });
    expect(() =>
      Schema.decodeUnknownSync(mod.numberResult)({ _tag: "Ok", value: "1" }),
    ).toThrow();
    expect(() =>
      Schema.decodeUnknownSync(mod.listResult)({
        _tag: "Ok",
        value: [1, "2"],
      }),
    ).toThrow();
  });

  it("composes generic tagged unions into record schemas", async () => {
    const source = `
${resultSource}

export schema Envelope = { result: Result<Number, String> }
`.trim();

    const compiled = await compile(source);
    expect(compiled.typescript).toContain(
      "result: Result(Schema.Number, Schema.String)",
    );
    const checked = await typeCheck(source);
    expect(checked.success, checked.formattedOutput).toBe(true);

    const mod = await execute(source, {
      scope: { $funkscriptSchemaAST: SchemaAST },
    });
    expect(
      Schema.decodeUnknownSync(mod.Envelope)({
        result: { _tag: "Ok", value: 3 },
      }),
    ).toEqual({ result: { _tag: "Ok", value: 3 } });
    expect(() =>
      Schema.decodeUnknownSync(mod.Envelope)({
        result: { _tag: "Ok", value: "3" },
      }),
    ).toThrow();
  });

  it("composes into another generic schema factory", async () => {
    const source = `
${resultSource}

export schema Envelope<A> = { result: Result<A, String> }
export numberEnvelope = Envelope(Schema.Number)
`.trim();

    const checked = await typeCheck(source);
    expect(checked.success, checked.formattedOutput).toBe(true);

    const mod = await execute(source, {
      scope: { $funkscriptSchemaAST: SchemaAST },
    });
    expect(
      Schema.decodeUnknownSync(mod.numberEnvelope)({
        result: { _tag: "Ok", value: 4 },
      }),
    ).toEqual({ result: { _tag: "Ok", value: 4 } });
    expect(() =>
      Schema.decodeUnknownSync(mod.numberEnvelope)({
        result: { _tag: "Ok", value: "4" },
      }),
    ).toThrow();
  });

  it("rejects optional or mutable schema arguments at runtime", async () => {
    const mod = await execute(resultSource, {
      scope: { $funkscriptSchemaAST: SchemaAST },
    });

    expect(() =>
      mod.Result(Schema.optional(Schema.Number), Schema.String),
    ).toThrow(TypeError);
  });

  it("preserves constraints on generic tagged-union constructors", async () => {
    const source = `
export schema Box<A extends String> =
  | Value(value: A)
  | Empty

export textual = Value("ok")
`.trim();

    const compiled = await compile(source);
    expect(compiled.typescript).toContain(
      "export const Value = <A extends string,>",
    );
    expect(compiled.typescript).not.toContain("Schema.TaggedUnion");

    const checked = await typeCheck(source);
    expect(checked.success, checked.formattedOutput).toBe(true);
  });

  it("keeps recursive generic unions type-only", async () => {
    const source = `
export schema Tree<A> =
  | Leaf(value: A)
  | Node(children: Array<Tree<A>>)
`.trim();

    const compiled = await compile(source);
    expect(compiled.typescript).not.toContain("Schema.TaggedUnion");
    const checked = await typeCheck(source);
    expect(checked.success, checked.formattedOutput).toBe(true);
  });

  it("recognizes imported generic tagged-union factories", async () => {
    const files = {
      "result.fun": `export schema Result<A, E> =
  | Ok(value: A)
  | Err(cause: E)`,
      "app.fun": `import { Result } from "./result.js"
export numberResult = Result(Schema.Number, Schema.String)
export schema Envelope = { result: Result<Number, String> }
export numberEnvelope = decodeSync(Envelope, { result: { _tag: "Ok", value: 1 } })`,
    };

    const checked = await Effect.runPromise(
      typeCheckVirtualFiles(files, {
        compilerOptions: { rootDir: process.cwd() },
      }),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);
  });
});
