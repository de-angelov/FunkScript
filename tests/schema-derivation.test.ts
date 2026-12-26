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

describe("schema decoders and nullish field transformations", () => {
  it("rejects unresolved pipeline bases instead of decoding through Unknown", async () => {
    await expect(
      Effect.runPromise(
        compileString(
          "schema Bad = Schema.NoSuchDecoder |> check(isMinLength(2))",
        ),
      ),
    ).rejects.toThrow(/runtime schema/);
  });

  it("uses the actual qualified decoder before checks and branding", async () => {
    const { typescript } = await Effect.runPromise(
      compileString(`
import { Schema } from "effect"
export schema Name = Schema.Trim |> check(isMinLength(2)) |> brand("Name")
export schema Profile = { name: Schema.Trim |> check(isMinLength(2)) }
`),
    );
    expect(typescript).not.toContain("Schema.Unknown");
    expect(typescript).toContain("type Name = typeof Name.Type");
    const { NameFromUnknown, ProfileFromUnknown } =
      evalTypescript(typescript).exports;
    expect(NameFromUnknown("  Ada  ")).toBe("Ada");
    expect(ProfileFromUnknown({ name: " Ada " })).toEqual({ name: "Ada" });
    expect(() => NameFromUnknown(" a ")).toThrow();
    expect(() => ProfileFromUnknown({ name: "  " })).toThrow();
  });

  it("keeps required nullable keys distinct from optional JSNullish keys", async () => {
    const { typescript } = await Effect.runPromise(
      compileString(`
import { Schema } from "effect"
schema Base = { name: String |> check(isMinLength(2)) }
export schema Nullable = Base |> map(NullOr)
export schema Nullish = Base |> map(NullishOr)
export schema Missing = Base |> map(Schema.UndefinedOr)
export schema Form = Base |> map(JSNullish)
`),
    );
    const {
      NullableFromUnknown,
      NullishFromUnknown,
      MissingFromUnknown,
      FormFromUnknown,
    } = evalTypescript(typescript, { scope: { Struct } }).exports;
    expect(() => NullableFromUnknown({})).toThrow();
    expect(() => NullableFromUnknown({ name: undefined })).toThrow();
    expect(NullableFromUnknown({ name: null })).toEqual({ name: null });
    expect(() => NullishFromUnknown({})).toThrow();
    expect(NullishFromUnknown({ name: undefined })).toStrictEqual({
      name: undefined,
    });
    expect(() => MissingFromUnknown({ name: null })).toThrow();
    for (const input of [
      {},
      { name: undefined },
      { name: null },
      { name: "Ada" },
    ]) {
      expect(FormFromUnknown(input)).toStrictEqual(input);
    }
    expect(() => FormFromUnknown({ name: "x" })).toThrow();
  });
});
