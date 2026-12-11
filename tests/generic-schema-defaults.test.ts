import { describe, expect, it } from "vitest";
import { Effect, Option, Schema, SchemaAST } from "effect";
import { compile, execute, typeCheck } from "./helpers/index.js";
import { typeCheckVirtualFiles } from "../src/compiler/check.js";

const pageSource = `
export schema Page<A> = {
  items: Array<A>
  limit: Number = 20
  note: Option<String>
}

export schema Country = { name: String }
export countryPage = Page(Country)
`.trim();

describe("generic data-schema defaults", () => {
  it("applies defaults during decoding", async () => {
    const compiled = await compile(pageSource);
    expect(compiled.typescript).toContain(
      "limit: Schema.Number.pipe(Schema.withDecodingDefaultType(",
    );

    const checked = await typeCheck(pageSource);
    expect(checked.success, checked.formattedOutput).toBe(true);

    const mod = await execute(pageSource, {
      scope: { $funkscriptSchemaAST: SchemaAST },
    });
    expect(
      Schema.decodeUnknownSync(mod.countryPage)({
        items: [{ name: "Bulgaria" }],
      }),
    ).toEqual({
      items: [{ name: "Bulgaria" }],
      limit: 20,
      note: Option.none(),
    });
    expect(
      Schema.decodeUnknownSync(mod.countryPage)({
        items: [],
        limit: 5,
        note: null,
      }),
    ).toEqual({ items: [], limit: 5, note: Option.none() });
    expect(
      Schema.decodeUnknownSync(mod.countryPage)({
        items: [],
        limit: undefined,
      }),
    ).toEqual({ items: [], limit: 20, note: Option.none() });
    expect(() =>
      Schema.decodeUnknownSync(mod.countryPage)({
        items: [],
        limit: null,
      }),
    ).toThrow();
    expect(() =>
      Schema.decodeUnknownSync(mod.countryPage)({
        items: [{ name: 42 }],
      }),
    ).toThrow();

    const encoded = Schema.encodeSync(mod.countryPage)({
      items: [],
      limit: 20,
      note: Option.none(),
    });
    expect(encoded).toEqual({ items: [], limit: 20 });
  });

  it("uses the same boundary semantics for monomorphic schemas", async () => {
    const source = "export schema Config = { retries: Number = 3 }";
    const mod = await execute(source);

    expect(Schema.decodeUnknownSync(mod.Config)({})).toEqual({ retries: 3 });
    expect(
      Schema.decodeUnknownSync(mod.Config)({ retries: undefined }),
    ).toEqual({ retries: 3 });
    expect(() =>
      Schema.decodeUnknownSync(mod.Config)({ retries: null }),
    ).toThrow();
    expect(Schema.encodeSync(mod.Config)({ retries: 3 })).toEqual({
      retries: 3,
    });
  });

  it("supports defaults inside nested record fields", async () => {
    const source = `
export schema Box<A> = {
  config: {
    retries: Number = 3
    value: A
  }
}

export numberBox = Box(Schema.Number)
`.trim();

    const checked = await typeCheck(source);
    expect(checked.success, checked.formattedOutput).toBe(true);

    const mod = await execute(source, {
      scope: { $funkscriptSchemaAST: SchemaAST },
    });
    expect(
      Schema.decodeUnknownSync(mod.numberBox)({
        config: { value: 5 },
      }),
    ).toEqual({ config: { retries: 3, value: 5 } });
  });

  it("carries defaults through imported generic factories", async () => {
    const files = {
      "page.fun": `export schema Page<A> = {
  items: Array<A>
  limit: Number = 20
}`,
      "app.fun": `import { Page } from "./page.js"
export schema Country = { name: String }
export countryPage = Page(Country)`,
    };

    const checked = await Effect.runPromise(
      typeCheckVirtualFiles(files, {
        compilerOptions: { rootDir: process.cwd() },
      }),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);
  });
});
