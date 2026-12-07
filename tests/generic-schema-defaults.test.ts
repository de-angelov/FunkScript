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
      scope: { $funscriptSchemaAST: SchemaAST },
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
    expect(() =>
      Schema.decodeUnknownSync(mod.countryPage)({
        items: [{ name: 42 }],
      }),
    ).toThrow();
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
      scope: { $funscriptSchemaAST: SchemaAST },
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
