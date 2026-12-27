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
