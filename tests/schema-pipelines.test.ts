import { describe, expect, it } from "vitest";
import { Effect, Exit, Option, Schema } from "effect";
import { compile, execute, typeCheck } from "./helpers/index.js";

describe("inline Schema combinator pipelines", () => {
  it("resolves bare optionalKey, NullOr, and SchemaExpression pipelines without importing Schema", async () => {
    const source = `
schema AuthHeader = String |> check(isPattern(/^Token [A-Za-z0-9_-]+$/))

export viewer = { authorization: AuthHeader |> optionalKey }
export filters = {
  tag: schema String |> optionalKey
  author: schema String |> NullOr |> optionalKey
}
export slug = schema String |> check(isPattern(/^[a-z0-9-]+$/))
`.trim();

    const emitted = (await compile(source)).typescript;
    expect(emitted).toContain("Schema.optionalKey");
    expect(emitted).toContain("Schema.NullOr");
    expect(emitted).toContain("Schema.check(Schema.isPattern(");

    const checked = await typeCheck(source, "schema-inline-combinators.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);

    const mod = await execute(source);
    const FilterStruct = Schema.Struct(
      mod.filters as Schema.Struct.Fields,
    ) as unknown as Schema.Codec<unknown>;
    expect(Schema.decodeUnknownSync(FilterStruct)({})).toEqual({});
    expect(
      Schema.decodeUnknownSync(FilterStruct)({ tag: "effect", author: null }),
    ).toEqual({ tag: "effect", author: null });
    const slugSchema = mod.slug as Schema.Codec<string>;
    expect(Schema.decodeUnknownSync(slugSchema)("hello-world")).toBe(
      "hello-world",
    );
    expect(() => Schema.decodeUnknownSync(slugSchema)("Bad Slug!")).toThrow();
  });

  it("qualifies bare makeFilter inside |> check(...) on schema values and declarations", async () => {
    const source = `
export schema Article = {
  title: String
  body: Option<String>
}

export detailValue = Article |> check(makeFilter((value: Article) => value.body |> isSome))
export schema DetailDecl = Article |> check(makeFilter((value: Article) => value.body |> isSome))
`.trim();

    const checked = await typeCheck(source, "schema-make-filter.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);

    const mod = await execute(source);
    const detailValue = mod.detailValue as Schema.Codec<unknown>;
    const DetailDecl = mod.DetailDecl as Schema.Codec<unknown>;
    const valid = { title: "Hi", body: "Body" };
    const invalid = { title: "Hi" };

    expect(
      Effect.runSync(Schema.decodeUnknownEffect(detailValue)(valid)),
    ).toEqual({ title: "Hi", body: Option.some("Body") });
    expect(
      Exit.isFailure(
        Effect.runSyncExit(Schema.decodeUnknownEffect(detailValue)(invalid)),
      ),
    ).toBe(true);
    expect(
      Effect.runSync(Schema.decodeUnknownEffect(DetailDecl)(valid)),
    ).toEqual({ title: "Hi", body: Option.some("Body") });
    expect(
      Exit.isFailure(
        Effect.runSyncExit(Schema.decodeUnknownEffect(DetailDecl)(invalid)),
      ),
    ).toBe(true);
  });

  it("respects user-defined bindings shadowing optionalKey or makeFilter", async () => {
    const source = `
optionalKey = (x: Number) => x + 1
export bumped = 41 |> optionalKey
`.trim();

    const checked = await typeCheck(source, "schema-shadow.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const mod = await execute(source);
    expect(mod.bumped).toBe(42);
  });
});
