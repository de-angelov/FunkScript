import { resolve } from "node:path";
import { validateFunkScript } from "../src/lsp/validation.js";
import { describe, expect, it } from "vitest";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { typeCheckVirtualFiles } from "../src/compiler/check.js";
import {
  compile,
  execute,
  typeCheck,
  evalTypescript,
} from "./helpers/index.js";

describe("runtime union derivation", () => {
  it.each(["", "| "])(
    "derives record and error decoders with prefix '%s'",
    async (prefix) => {
      const source = `export schema PersonOrTeam = ${prefix}Person | Team
export schema Failure = ${prefix}Missing | Invalid
export schema Person = { name: String }
export schema Team = { size: Number }
export error Missing = { id: String }
export error Invalid = { reason: String }
export parse = (input: Unknown) => decodeSync(Failure, input)
`;
      const result = await typeCheck(source);
      expect(result.success, result.formattedOutput).toBe(true);
      const mod = await execute(source);
      const decode = Schema.decodeUnknownSync(mod.PersonOrTeam);
      expect(decode({ name: "Ada" })).toEqual({ name: "Ada" });
      expect(decode({ size: 2 })).toEqual({ size: 2 });
      expect(() => decode({ size: "2" })).toThrow();
      expect(mod.parse({ _tag: "Missing", id: "x" })).toBeInstanceOf(
        mod.Missing$Class,
      );
      expect(() => mod.parse({ _tag: "Missing" })).toThrow();
    },
  );
  it("supports nested unions, primitive members and generic factories", async () => {
    const source = `export schema Scalar = String | Number
export schema Value = Scalar | Boolean
export schema Choice<A> = A | String`;
    const mod = await execute(source);
    const decode = Schema.decodeUnknownSync(mod.Value);
    expect(decode(false)).toBe(false);
    expect(decode(3)).toBe(3);
    expect(() => decode({})).toThrow();
    const choice = Schema.decodeUnknownSync(mod.Choice(Schema.Number));
    expect(choice("a")).toBe("a");
    expect(() => choice(false)).toThrow();
  });
  it.each([
    "decodeSync(Mixed, input)",
    "input |> decode(Mixed)",
    "input |> decodeJson(Mixed)",
    "Mixed.decodeJson(input)",
  ])("reports a native diagnostic for %s", async (expr) => {
    const source = `schema Callback = (s: String) => String
export schema Mixed = String | Callback`;
    const emitted = await compile(source);
    expect(emitted.typescript).not.toContain("const Mixed");
    expect(emitted.typescript).not.toContain("Schema.Unknown");
    const result = await typeCheck(
      source + "\nexport read = (input: String) => " + expr,
    );
    expect(result.diagnostics[0]).toMatchObject({
      diagnosticCode: "FS_TYPE_ONLY_SCHEMA",
      line: 3,
    });
  });
  it("uses named imports and reexports, and rejects type-only imports", async () => {
    const files = {
      "src/union-fixture/domain.fun": `export schema Person = { name: String }
export error Missing = { id: String }
export error Invalid = { reason: String }
export schema Callback = (s: String) => String`,
      "src/union-fixture/barrel.fun":
        'export { Person, Missing, Invalid, Callback } from "./domain.fun"',
      "src/union-fixture/app.fun": `import { Person, Missing as Absent, Invalid } from "./barrel.fun"
export schema ResultValue = Person | Absent
export schema Failure = | Absent | Invalid
export parse = (input: Unknown) => decodeSync(Failure, input)
export read = (input: Unknown) => decodeSync(ResultValue, input)`,
    };
    const result = await Effect.runPromise(typeCheckVirtualFiles(files));
    expect(result.diagnostics, result.formattedOutput).toEqual([]);
    for (const stmt of [
      "import type { Person as Static }",
      "import { Callback as Static }",
    ]) {
      const bad = await Effect.runPromise(
        typeCheckVirtualFiles({
          ...files,
          "src/union-fixture/app.fun":
            stmt +
            ' from "./barrel.fun"\nexport schema Bad = String | Static\nexport parse = (input: Unknown) => decodeSync(Bad, input)',
        }),
      );
      expect(
        bad.diagnostics.some((d) => d.diagnosticCode === "FS_TYPE_ONLY_SCHEMA"),
        bad.formattedOutput,
      ).toBe(true);
    }
  });
  it("preserves fresh tagged variants and static recursive or constrained unions", async () => {
    const result = await compile(`export schema Color = | Red | Blue
export schema Tree = Number | Array<Tree>
export schema Limited<A extends String> = A | Number`);
    expect(result.typescript).toContain("const Red");
    expect(result.typescript).not.toContain("const Tree");
    expect(result.typescript).not.toContain("const Limited");
    expect(result.typescript).not.toContain("Schema.Unknown");
  });
});

it("points the editor at the type-only decoder argument", () => {
  const diagnostics = validateFunkScript(
    "schema Callback = (s: String) => String\nexport parse = (input: Unknown) => decodeSync(Callback, input)",
    "file:///project/test.fun",
  );
  expect(diagnostics[0]).toMatchObject({
    code: "FS_TYPE_ONLY_SCHEMA",
    range: {
      start: {
        line: 1,
        character: "export parse = (input: Unknown) => decodeSync(".length,
      },
    },
  });
});

it("decodes imported errors with the original error class", async () => {
  const domain =
    "export error Bad = { message: String }\nexport error Missing = { id: String }";
  const values = await execute(domain);
  const compiled = await compile(
    'import { Bad, Missing } from "./domain.fun"\nexport schema Failure = Bad | Missing',
    resolve("src/imports/app.fun"),
    { virtualSources: new Map([[resolve("src/imports/domain.fun"), domain]]) },
  );
  const mod = evalTypescript(compiled.typescript, { scope: values }).exports;
  const decode = Schema.decodeUnknownSync(mod.Failure);
  expect(decode({ _tag: "Bad", message: "broken" })).toBeInstanceOf(
    values.Bad$Class,
  );
  expect(() => decode({ _tag: "Missing", id: 9 })).toThrow();
});

it("respects parameters that shadow static declarations", async () => {
  const mod = await execute(
    "schema Callback = (s: String) => String\nexport read = (Callback: String) => Callback",
    { compileOptions: { banShadowing: false } },
  );
  expect(mod.read("ok")).toBe("ok");
});

it("recognizes builtin types alongside imported Effect companions", async () => {
  const mod = await execute(`import { String, Number, Option } from "effect"
export schema Label = { label: String }
export schema Count = { count: Number, note: Option<String> }
export schema Item = Label | Count`);
  const decode = Schema.decodeUnknownSync(mod.Item);
  expect(decode({ label: "label" })).toEqual({ label: "label" });
  expect(() => decode({ count: "bad" })).toThrow();
});

describe("runtime aliases", () => {
  it("decodes grouped unions and forward chains in records and pipelines", async () => {
    const source = `export schema Key = ((String | Number))
export schema Identifier = (OwnerId | Number)
export schema OwnerId = (UserId)
export schema UserId = String
export schema Account = { id: OwnerId }
export read = (input: Unknown) => input |> decodeSync(Identifier)`;
    const result = await typeCheck(source);
    expect(result.success, result.formattedOutput).toBe(true);
    const mod = await execute(source);
    for (const decode of [Schema.decodeUnknownSync(mod.Key), mod.read]) {
      expect(decode("abc")).toBe("abc");
      expect(decode(42)).toBe(42);
      expect(() => decode(false)).toThrow();
    }
    expect(() => Schema.decodeUnknownSync(mod.OwnerId)(42)).toThrow();
    expect(() => Schema.decodeUnknownSync(mod.Account)({ id: 42 })).toThrow();
  });

  it("validates UUID aliases and respects a local UUID definition", async () => {
    const builtin = await execute("export schema Id = UUID");
    const decode = Schema.decodeUnknownSync(builtin.Id);
    const id = "550e8400-e29b-41d4-a716-446655440000";
    expect(decode(id)).toBe(id);
    expect(() => decode("invalid")).toThrow();
    const local = await execute(
      "schema UUID = Number\nexport schema Id = UUID",
    );
    expect(Schema.decodeUnknownSync(local.Id)(42)).toBe(42);
  });

  it("derives concrete and generic aliases of factories", async () => {
    const source = `export schema Box<A> = { value: A }
export schema Wrapped<A> = Box<A>
export schema NumberBox = Wrapped<Number>
export schema IntegerBox = Wrapped<Int>
export schema Items<A> = Array<A>`;
    const result = await typeCheck(source);
    expect(result.success, result.formattedOutput).toBe(true);
    const mod = await execute(source);
    expect(() =>
      Schema.decodeUnknownSync(mod.IntegerBox)({ value: 1.5 }),
    ).toThrow();
    const decode = Schema.decodeUnknownSync(mod.NumberBox);
    expect(decode({ value: 1 })).toEqual({ value: 1 });
    expect(() => decode({ value: "1" })).toThrow();
    expect(() =>
      Schema.decodeUnknownSync(mod.Items(Schema.Number))(["1"]),
    ).toThrow();
  });

  it("follows renamed aliases and factories through reexports", async () => {
    const result = await Effect.runPromise(
      typeCheckVirtualFiles({
        "src/union-fixture/base.fun":
          "export schema UserId = String\nexport schema Items<A> = Array<A>",
        "src/union-fixture/barrel.fun":
          'export { UserId, Items } from "./base.fun"',
        "src/union-fixture/app.fun": `import { UserId as Id, Items } from "./barrel.fun"
export schema OwnerId = Id
export schema Owners = Items<OwnerId>
export schema ResultValue = Owners | Number
export read = (input: Unknown) => decodeSync(ResultValue, input)`,
      }),
    );
    expect(result.diagnostics, result.formattedOutput).toEqual([]);
  });

  it("keeps unsupported and cyclic chains static", async () => {
    const source = `schema Callback = (s: String) => String
schema Task = Effect<Void, Error>
schema Handler = (Callback)
schema Mixed = (Handler | Number)
schema First = Second
schema Second = First
schema Recursive<A> = Array<Recursive<A>>
schema Limited<A extends String> = Array<A>
schema Unresolved = Missing`;
    const result = await compile(source);
    expect(result.typescript).not.toMatch(
      /const (Callback|Task|Handler|Mixed|First|Second|Recursive|Limited|Unresolved)\b|Schema\.Unknown/,
    );
  });
});

describe("consistent decoder resolution", () => {
  it("uses a local primitive name in aliases, records, annotations and unions", async () => {
    const source = `schema String = Number
export schema Id = String
export schema Field = { value: String }
export schema Choice = String | Boolean
export read = (input: Unknown): String => decodeSync(Id, input)`;
    const mod = await execute(source);
    expect(mod.read(3)).toBe(3);
    expect(() => mod.read("3")).toThrow();
    expect(Schema.decodeUnknownSync(mod.Field)({ value: 3 })).toEqual({
      value: 3,
    });
    expect(() => Schema.decodeUnknownSync(mod.Choice)("3")).toThrow();
    const result = await typeCheck(source);
    expect(result.success, result.formattedOutput).toBe(true);
  });

  it("uses the same generic arguments in aliases and union members", async () => {
    const source = `export schema Box<A> = { value: A }
export schema IntegerBox = Box<Int>
export schema Choice = Box<Int> | String
export schema Prefixed = | "none" | Box<Int>`;
    const mod = await execute(source);
    for (const codec of [mod.IntegerBox, mod.Choice, mod.Prefixed]) {
      const decode = Schema.decodeUnknownSync(codec);
      expect(decode({ value: 2 })).toEqual({ value: 2 });
      expect(() => decode({ value: 2.5 })).toThrow();
    }
    const result = await typeCheck(source);
    expect(result.success, result.formattedOutput).toBe(true);
  });

  it("keeps callback unions static with or without a leading pipe", async () => {
    const source = `schema Callback = (value: String) => String
export schema Plain = "none" | Callback
export schema Prefixed = | "none" | Callback
export schema Nested = | { name: String } | { cb: Callback }
export schema Generic<A> = | { value: A } | { cb: Callback }
export schema ViaAlias = Prefixed`;
    const result = await compile(source);
    for (const name of ["Plain", "Prefixed", "Nested", "Generic", "ViaAlias"]) {
      expect(result.typescript).toContain("type " + name);
      expect(result.typescript).not.toContain("const " + name);
    }
    const invalid = await typeCheck(
      source +
        "\nexport read = (input: Unknown) => decodeSync(Prefixed, input)",
    );
    expect(invalid.diagnostics[0]?.diagnosticCode).toBe("FS_TYPE_ONLY_SCHEMA");
  });
});
