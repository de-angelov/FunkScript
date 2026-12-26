import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Effect, Struct } from "effect";
import { compileString } from "../src/compiler.js";
import { evalTypescript } from "./helpers/index.js";

describe("schema mapFields", () => {
  it("runs the documented example with field checks and exact optional keys", async () => {
    const source = readFileSync("examples/schema-derivation.fun", "utf8");
    const { typescript } = await Effect.runPromise(compileString(source));
    expect(typescript).toContain(
      'Account.mapFields(Struct.pick(["id", "name", "bio"]))',
    );
    expect(typescript).toContain(
      'PublicProfile.mapFields(Struct.omit(["id"]))',
    );
    expect(typescript).toContain(
      "EditableProfile.mapFields(Struct.map(Schema.optionalKey))",
    );
    const { PublicProfileFromUnknown, ProfilePatchFromUnknown } =
      evalTypescript(typescript, { scope: { Struct } }).exports;
    const profile = { id: "1", name: "Ada", bio: "Writer" };
    expect(
      PublicProfileFromUnknown({ ...profile, internalNote: "private" }),
    ).toEqual(profile);
    expect(ProfilePatchFromUnknown(profile)).toEqual({
      name: "Ada",
      bio: "Writer",
    });
    expect(ProfilePatchFromUnknown({})).toEqual({});
    for (const name of ["", null, undefined]) {
      expect(() => ProfilePatchFromUnknown({ name })).toThrow();
    }
  });

  it("chains native methods and keeps ordinary schema stages in order", async () => {
    const { typescript } = await Effect.runPromise(
      compileString(`
schema Person = { name: String, id: String }
export schema Patch = Person |> mapFields(Struct.pick(["name"])) |> mapFields(map(optionalKey)) |> brand("Patch")
export schema Required = Person |> mapFields(map(Schema.optionalKey)) |> mapFields(Struct.map(requiredKey))
`),
    );
    expect(typescript).toContain(
      'Person.mapFields(Struct.pick(["name"])).mapFields(Struct.map(Schema.optionalKey)).pipe(Schema.brand("Patch"))',
    );
    expect(typescript).toContain("type Patch = typeof Patch.Type;");
    expect(typescript).toContain(
      "Person.mapFields(Struct.map(Schema.optionalKey)).mapFields(Struct.map(Schema.requiredKey))",
    );
  });

  it("chains direct transforms with explicit mapFields and infers branded projections", async () => {
    const { typescript } = await Effect.runPromise(
      compileString(`
schema Person = { name: String, id: String, secret: String }
export schema Patch = Person |> pick(["id", "name"]) |> omit(["id"]) |> map(optionalKey) |> brand("Patch")
export schema View = Person |> omit(["secret"]) |> mapFields(pick(["name"]))
`),
    );
    expect(typescript).toContain(
      'Person.mapFields(Struct.pick(["id", "name"])).mapFields(Struct.omit(["id"])).mapFields(Struct.map(Schema.optionalKey)).pipe(Schema.brand("Patch"))',
    );
    expect(typescript).toContain("type Patch = typeof Patch.Type;");
    expect(typescript).toContain(
      'Person.mapFields(Struct.omit(["secret"])).mapFields(Struct.pick(["name"]))',
    );
  });

  it("respects locally bound names and imports", async () => {
    const { typescript } = await Effect.runPromise(
      compileString(`
import { pick, optionalKey } from "./custom.js"
map = (f) => f
schema Person = { name: String }
schema View = Person |> mapFields(pick(["name"]))
schema Direct = Person |> pick(["name"]) |> map(optionalKey)
schema Changed = Person |> mapFields(map(optionalKey))
`),
    );
    expect(typescript).toContain('Person.mapFields(pick(["name"]))');
    expect(typescript).toContain("Person.mapFields(map(optionalKey))");
    expect(typescript).toContain(
      'Person.pipe(pick(["name"]), map(optionalKey))',
    );
    expect(typescript).not.toContain("Struct.");
  });
});
