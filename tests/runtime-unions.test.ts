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
