import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  compile,
  execute,
  expectCompileError,
  expectNoDiagnostics,
} from "./helpers/index.js";

const person = "schema Person = { name: String }\n";

describe("schema decoders", () => {
  it("omits unused private helpers while retaining public compatibility", async () => {
    const source = person + "export schema Group = { member: Person }";
    const { typescript } = await compile(source);
    expect(typescript).not.toContain("PersonFromUnknown");
    expect(typescript).toContain("export const GroupFromUnknown");
    const compact = await compile(source, "group.fun", {
      exportFromUnknown: false,
      sourcemap: true,
    });
    expect(compact.typescript).not.toContain("FromUnknown");
  });

  it("keeps local references including first-class decoders", async () => {
    const source = person + "export read = PersonFromUnknown";
    const { read } = await execute(source);
    expect(read({ name: "Ada" })).toEqual({ name: "Ada" });
    const compact = await compile("export " + source, "test.fun", {
      exportFromUnknown: false,
    });
    expect(compact.typescript).toContain("const PersonFromUnknown");
  });

  it("decodes synchronously in pipelines, direct and curried calls", async () => {
    const source =
      person +
      `
export parse = (raw: Unknown) => raw |> decodeSync(Person)
export direct = (raw: Unknown) => decodeSync(Person, raw)
export curried = decodeSync(Person)
export transformed = (raw: Unknown) => raw |> decodeSync(Schema.NumberFromString)
`;
    const mod = await execute(source);
    for (const read of [mod.parse, mod.direct, mod.curried]) {
      expect(read({ name: "Ada" })).toEqual({ name: "Ada" });
      expect(() => read({ name: 2 })).toThrow();
    }
    expect(mod.transformed("42")).toBe(42);
    await expectNoDiagnostics(source);
  });

  it.each([
    "p |> decode(Person)",
    "p |> decodeSync(Person)",
    "decodeSync(Person, p)",
    "PersonFromUnknown(p)",
    "p |> Schema.decodeUnknownEffect(Person)",
    "Schema.decodeUnknownSync(Person)(p)",
  ])("detects repeated decoding in %s", async (body) => {
    await expectCompileError(
      person + "export js read = (p: Person) => " + body,
      /already decoded as Person/,
    );
  });

  it("allows explicit decoding at an unknown boundary and different schemas", async () => {
    const { read, other } = await execute(
      person +
        `
schema Other = { name: String }
export js read = (p: Unknown) => p |> decode(Person)
export js other = (p: Person) => p |> decode(Other)
`,
    );
    expect(await read({ name: "Ada" })).toEqual({ name: "Ada" });
    expect(await other({ name: "Ada" })).toEqual({ name: "Ada" });
  });

  it("respects a user-defined decodeSync", async () => {
    const { typescript } = await compile(
      person +
        "decodeSync = (s) => (x) => x\nexport read = (p: Person) => p |> decodeSync(Person)",
    );
    expect(typescript).toContain("decodeSync(Person)");
    expect(typescript).not.toContain("Schema.decodeUnknownSync");
  });
});

describe("codec call forms", () => {
  it("preserves ordinary JSON methods, references and pipeline stages", async () => {
    const source = `
tools = {
  decodeJson: (s: String) => s
  encodeJson: (a: String, b: String) => b
  decodeJsonSync: (s: String) => s
  encodeJsonSync: (s: String) => s
}
export direct = tools.decodeJson("hi")
export pair = tools.encodeJson("first", "second")
export field = tools.decodeJsonSync
export stage = "piped" |> tools.encodeJsonSync
`;
    const api = await execute(source);
    expect(api.direct).toBe("hi");
    expect(api.pair).toBe("second");
    expect(api.field("value")).toBe("value");
    expect(api.stage).toBe("piped");
  });

  it("does not infer a schema from capitalization", async () => {
    const { typescript } = await compile(`
Tools = { decodeJson: (s: String) => s }
export read = Tools.decodeJson("hi")
`);
    expect(typescript).toContain('Tools.decodeJson("hi")');
    expect(typescript).not.toContain("Schema.fromJsonString");
  });

  it("respects a default import named Schema", async () => {
    const { typescript } = await compile(`
import Schema from "./tools.ts"
export read = Schema.Tools.decodeJson("hi")
`);
    expect(typescript).toContain('Schema.Tools.decodeJson("hi")');
    expect(typescript).not.toContain("Schema.fromJsonString");
  });

  it("keeps JSON member syntax on Effect schemas", async () => {
    const api = await execute(`
import { Schema } from "effect"
export read = Schema.String.decodeJsonSync
alias = Schema.String
export viaAlias = alias.decodeJsonSync
export write = (value: String) => Schema.String.encodeJsonSync(value)
`);
    expect(api.read('"hi"')).toBe("hi");
    expect(api.viaAlias('"hi"')).toBe("hi");
    expect(api.write("hi")).toBe('"hi"');
  });

  it("recognizes an imported schema under its local name", async () => {
    const { typescript } = await compile(
      `import { Person as User } from "./person.fun"
export read = (s: String) => s |> User.decodeJsonSync`,
      resolve("read.fun"),
      {
        virtualSources: new Map([[resolve("person.fun"), "export " + person]]),
      },
    );
    expect(typescript).toContain("Schema.fromJsonString(User)");
  });

  it.each(["toString", "valueOf", "hasOwnProperty", "constructor"])(
    "does not dispatch inherited %s properties as JSON codecs",
    async (name) => {
      const { typescript } = await compile(
        `export read = (user) => user.${name}()`,
      );
      expect(typescript).toContain(`user.${name}()`);
      expect(typescript).not.toContain("Schema.fromJsonString");
      expect(typescript).not.toContain("[native code]");
    },
  );

  it.each([
    "decodeJson()",
    "decodeSync()",
    "decodeSync(Person, raw, extra())",
    "decodeJson(Person, raw, extra())",
    "encodeJsonSync(Person, raw, extra())",
    "Person.decodeJson(raw, extra())",
    "raw |> decodeJson(Person, extra())",
    "raw |> decodeSync(Person, extra())",
    "raw |> Person.decodeJsonSync(extra())",
  ])("rejects invalid codec arguments in %s", async (expr) => {
    await expectCompileError(
      person + "export read = (raw: Unknown) => " + expr,
      /expects|receives its input/,
    );
  });

  it("supports direct, curried, member, pipeline and placeholder forms", async () => {
    const api = await execute(
      person +
        `
export parse = (s: String) => decodeJsonSync(Person, s)
export decodeUser = decodeJsonSync(Person)
export member = (s: String) => Person.decodeJsonSync(s)
export field = Person.decodeJsonSync
export stage = (s: String) => s |> Person.decodeJsonSync
export explicit = (s: String) => s |> decodeJsonSync(Person, _)
export write = (p: Person) => p |> encodeJsonSync(Person)
export serialize = (p: Person) => Person.encodeJsonSync(p)
`,
    );
    const value = { name: "Ada" };
    const json = JSON.stringify(value);
    for (const parse of [
      api.parse,
      api.decodeUser,
      api.member,
      api.field,
      api.stage,
      api.explicit,
    ]) {
      expect(parse(json)).toEqual(value);
      expect(() => parse("{}")).toThrow();
    }
    expect(api.write(value)).toBe(json);
    expect(api.serialize(value)).toBe(json);
  });
  it("leaves shadowed JSON helpers alone", async () => {
    const { typescript } = await compile(
      "decodeJson = (x, y, z) => z\nexport read = decodeJson(1, 2, 3)",
    );
    expect(typescript).toContain("decodeJson(1, 2, 3)");
    expect(typescript).not.toContain("Schema.fromJsonString");
  });
});
