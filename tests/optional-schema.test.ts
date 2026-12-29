import { assertFormattingIdempotent } from "./helpers/conformance.js";
import { describe, expect, it } from "vitest";
import { Effect, Option, Schema } from "effect";
import {
  compile,
  execute,
  expectCompileError,
  typeCheck,
} from "./helpers/index.js";
import { format } from "../src/formatter/index.js";
import { typeCheckVirtualFiles } from "../src/compiler/check.js";

describe("named schemas with Option fields", () => {
  const source =
    "export schema Props = { label: Option<String>, nested: Option<{ enabled: Option<Boolean> }> }";

  it("decodes and encodes ordinary JavaScript optional properties explicitly", async () => {
    const { Props } = await execute(source);
    const decodeProps = Schema.decodeUnknownSync(Props);
    expect(decodeProps({})).toEqual({
      label: Option.none(),
      nested: Option.none(),
    });
    const presentUndefined = decodeProps({
      label: undefined,
      nested: { enabled: false },
    });
    expect(presentUndefined).toEqual({
      label: Option.none(),
      nested: Option.some({ enabled: Option.some(false) }),
    });
    const presentNull = decodeProps({
      label: null,
      nested: { enabled: false },
    });
    expect(presentNull).toEqual({
      label: Option.none(),
      nested: Option.some({ enabled: Option.some(false) }),
    });
    const value = decodeProps({ label: "Ada", nested: {} });
    expect(value).toEqual({
      label: Option.some("Ada"),
      nested: Option.some({ enabled: Option.none() }),
    });
    expect(Schema.encodeSync(Props)(value)).toEqual({
      label: "Ada",
      nested: {},
    });
    expect((await compile(source)).typescript).toContain(
      "Schema.OptionFromOptionalNullOr",
    );
    assertFormattingIdempotent(source);
  });

  it("requires real Option handling on decoded values while exposing the encoded input", async () => {
    const good = await typeCheck(
      source +
        "\nread = (props: Props) => props.label\nexport forward = (props: Props) => read(props)\nexport input = (props: SchemaInput<Props>) => props\nexport empty = input({})",
      "optional-schema.fun",
    );
    expect(good.success, good.formattedOutput).toBe(true);
    const bad = await typeCheck(
      source + "\nexport read = (props: Props) => props.label.toUpperCase()",
      "optional-schema.fun",
    );
    expect(bad.success).toBe(false);
    const raw = await typeCheck(
      source +
        "\nread = (props: Props) => props.label\nexport forward = (props: SchemaInput<Props>) => read(props)",
      "optional-schema.fun",
    );
    expect(raw.success).toBe(false);
  });

  it("allows explicit normalization of a present undefined field", async () => {
    const code =
      'import { Option } from "effect"\nexport schema Props = { label: Option<String> }\nexport normalize = (props: Props) => Option.flatMap(props.label, Option.fromUndefinedOr)';
    const checked = await typeCheck(code, "normalize-optional.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const { Props, normalize } = await execute(code);
    const decodeProps = Schema.decodeUnknownSync(Props);
    expect(normalize(decodeProps({}))).toEqual(Option.none());
    expect(normalize(decodeProps({ label: undefined }))).toEqual(Option.none());
    expect(normalize(decodeProps({ label: "Ada" }))).toEqual(
      Option.some("Ada"),
    );
  });

  it("decodes optional fields within arrays of records", async () => {
    const { History } = await execute(
      "export schema History = { entries: Array<{ note: Option<String> }> }",
    );
    const decodeHistory = Schema.decodeUnknownSync(History);
    expect(decodeHistory({ entries: [{}, { note: "hello" }] })).toEqual({
      entries: [{ note: Option.none() }, { note: Option.some("hello") }],
    });
  });

  it("preserves the decoded Option type across modules", async () => {
    const good = await Effect.runPromise(
      typeCheckVirtualFiles(
        {
          "model.fun": source,
          "reader.fun":
            'import { Props } from "./model.js"\nexport read = (props: Props) => props.label',
          "consumer.fun":
            'import { Props } from "./model.js"\nimport { read } from "./reader.js"\nexport forward = (props: Props) => read(props)\nexport value = forward(decodeSync(Props, {}))',
        },
        { compilerOptions: { rootDir: process.cwd() } },
      ),
    );
    expect(good.success, good.formattedOutput).toBe(true);
    const result = await Effect.runPromise(
      typeCheckVirtualFiles(
        {
          "model.fun": source,
          "consumer.fun":
            'import { Props } from "./model.js"\nexport read = (props: Props) => props.label.toUpperCase()',
        },
        { compilerOptions: { rootDir: process.cwd() } },
      ),
    );
    expect(result.success).toBe(false);
    expect(
      result.diagnostics.some((d) => d.message.includes("toUpperCase")),
    ).toBe(true);
  });

  it("preserves omitted, null, and undefined keys in wire records", async () => {
    const code = `export schema Wire = { bio: JSNullish<String>, name: String |> optionalKey }
export schema Generic<A> = { value: JSNullish<A> }
export empty: Wire = {}
export encoded: SchemaInput<Wire> = { bio: "Ada" }`;
    const checked = await typeCheck(code, "wire.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const { Wire, Generic } = await execute(code);
    const decodeWire = Schema.decodeUnknownSync(Wire);
    for (const input of [
      {},
      { bio: null },
      { bio: undefined },
      { bio: "Ada" },
    ]) {
      expect(decodeWire(input)).toStrictEqual(input);
      expect(Schema.encodeSync(Wire)(input)).toStrictEqual(input);
    }
    expect(() => decodeWire({ name: undefined })).toThrow();
    expect(() => decodeWire({ bio: 123 })).toThrow();
    expect(Schema.decodeUnknownSync(Generic(Schema.String))({})).toStrictEqual(
      {},
    );
    expect(
      Schema.decodeUnknownSync(Generic(Schema.String))({ value: null }),
    ).toStrictEqual({ value: null });
    const formatted = assertFormattingIdempotent(code);
    expect(formatted).toContain("bio: JSNullish<String>");
    expect(formatted).not.toContain("JSNullish<String> |> optionalKey");
    expect((await compile(formatted)).typescript).toBe(
      (await compile(code)).typescript,
    );
  });

  it("formats refined keys and removes redundant nullish optionalKey", async () => {
    const source = `schema Wire = { bio: JSNullish<String> |> optionalKey, label: String |> check(isMinLength(1)) |> optionalKey }`;
    const migrated = format(source);
    expect(migrated).toContain("bio: JSNullish<String>");
    expect(migrated).not.toContain("JSNullish<String> |> optionalKey");
    expect(migrated).toContain(
      "label: String |> check(isMinLength(1)) |> optionalKey",
    );
    expect(format(migrated)).toBe(migrated);
    expect((await compile(migrated)).typescript).toBe(
      (await compile(source)).typescript,
    );
  });

  it("keeps user-defined optionalKey stages separate from omitted keys", async () => {
    const source = `import { optionalKey } from "./helpers.js"
schema Wire = { bio: JSNullish<String>, label: String |> optionalKey }`;
    const migrated = format(source);
    expect(migrated).toContain("bio: JSNullish<String>");
    expect((await compile(migrated)).typescript).toContain(
      "Schema.String.pipe(optionalKey)",
    );
  });

  it("rejects defaults on optional schema keys", async () => {
    await expectCompileError(
      'schema Bad = { label: String |> optionalKey = "x" }',
      /optional schema field.*default/i,
    );
  });

  it("rejects removed field syntax and JSOptional with migration guidance", async () => {
    await expectCompileError("schema Bad = { label?: String }", /optionalKey/);
    await expectCompileError(
      "schema Bad = { label: JSOptional<String> }",
      /Use JSNullish/,
    );
  });

  it("uses a wire schema and existing Effect helpers across a module boundary", async () => {
    const model = "export schema ProfilePatch = { bio: JSNullish<String> }";
    const consumer = `import { Option, Record } from "effect"
import { ProfilePatch } from "./model.fun"
export response = (bio: Option<String>): ProfilePatch => { bio: Option.getOrNull(bio) }
export fieldErrors = (field: String, message: String) => Record.singleton(field, [message])`;
    const checked = await Effect.runPromise(
      typeCheckVirtualFiles(
        { "model.fun": model, "consumer.fun": consumer },
        { compilerOptions: { rootDir: process.cwd() } },
      ),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);

    const { response, fieldErrors } = await execute(
      consumer.replace('import { ProfilePatch } from "./model.fun"', model),
    );
    expect(response(Option.none())).toStrictEqual({ bio: null });
    expect(response(Option.some(""))).toStrictEqual({ bio: "" });
    expect(fieldErrors("bio", "is too long")).toEqual({ bio: ["is too long"] });
  });

  it("supports nested schema field defaults", async () => {
    const code = `
export schema Config = {
  database: {
    host: String = "localhost",
    port: Number = 5432
  }
}
`;
    const { Config } = await execute(code);
    const decodeConfig = Schema.decodeUnknownSync(Config);
    expect(decodeConfig({ database: {} })).toEqual({
      database: { host: "localhost", port: 5432 },
    });
    expect(decodeConfig({ database: { port: 3306 } })).toEqual({
      database: { host: "localhost", port: 3306 },
    });
  });

  it("safely decodes Country schema with rank: Option<Number> from real-world JSON/SQL null payloads", async () => {
    const code = `
export schema Country = {
  name: String
  rank: Option<Number>
}
`;
    const { Country } = await execute(code);
    const decodeCountry = Schema.decodeUnknownSync(Country);
    // 1. With rank
    expect(decodeCountry({ name: "Bulgaria", rank: 1 })).toEqual({
      name: "Bulgaria",
      rank: Option.some(1),
    });
    // 2. With null (real JSON API / SQL nullable response)
    expect(decodeCountry({ name: "Bulgaria", rank: null })).toEqual({
      name: "Bulgaria",
      rank: Option.none(),
    });
    // 3. With undefined
    expect(decodeCountry({ name: "Bulgaria", rank: undefined })).toEqual({
      name: "Bulgaria",
      rank: Option.none(),
    });
    // 4. Missing key
    expect(decodeCountry({ name: "Bulgaria" })).toEqual({
      name: "Bulgaria",
      rank: Option.none(),
    });
    // 5. Encoding None omits rank
    expect(
      Schema.encodeSync(Country)({ name: "Bulgaria", rank: Option.none() }),
    ).toEqual({
      name: "Bulgaria",
    });
    // 6. Encoding Some(1) produces rank: 1
    expect(
      Schema.encodeSync(Country)({ name: "Bulgaria", rank: Option.some(1) }),
    ).toEqual({
      name: "Bulgaria",
      rank: 1,
    });
  });
});
