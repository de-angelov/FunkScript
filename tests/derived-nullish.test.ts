import { Effect, Schema, String as EffectString, Struct } from "effect";
import { describe, expect, it } from "vitest";
import { typeCheckVirtualFiles } from "../src/compiler/check.js";
import { execute, expectCompileError, typeCheck } from "./helpers/index.js";

const update = `export updateBio = (patch: Patch, current: String) =>
  match patch.bio
    | None(Undefined) => current
    | None(Null) => ""
    | Some(value) => value |> trim`;

describe("derived nullish fields", () => {
  it("distinguishes keep, clear and replace through direct and chained maps", async () => {
    const source = `schema User = { name: String, bio: String }
export schema Patch = User |> map(JSNullish)
export schema Required = User |> pick(["bio"]) |> map(NullishOr)
schema Editable = Patch |> omit(["name"])
schema Body = { fields: Editable }
${update}
export nested = (body: Body) =>
  { bio } = body.fields
  => match bio
    | Some(text) => text
    | None(Null) => "clear"
    | None(Undefined) => "keep"
export required = (input: Required) =>
  match input.bio
    | Some(text) => text
    | None(Null) => "clear"
    | None(Undefined) => "keep"`;
    const checked = await typeCheck(source, "derived.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const { Patch, Required, updateBio, nested, required } = await execute(
      source,
      { scope: { Struct, String: EffectString } },
    );
    const decodePatch = Schema.decodeUnknownSync(Patch);
    const decodeRequired = Schema.decodeUnknownSync(Required);
    expect(() => decodeRequired({})).toThrow();
    expect(() => decodePatch({ bio: 123 })).toThrow();
    for (const [input, result, raw] of [
      [{}, "old", "keep"],
      [{ bio: undefined }, "old", "keep"],
      [{ bio: null }, "", "clear"],
      [{ bio: " Ada " }, "Ada", " Ada "],
    ] as const) {
      expect(updateBio(decodePatch(input), "old")).toBe(result);
      expect(nested({ fields: input })).toBe(raw);
      if ("bio" in input) expect(required(decodeRequired(input))).toBe(raw);
    }
  });

  it("follows derivations on either side of renamed re-exports", async () => {
    const result = await Effect.runPromise(
      typeCheckVirtualFiles(
        {
          "tests/models.fun":
            "export schema User = { name: String, bio: String }\nexport schema Edits = User |> map(JSNullish)",
          "tests/bridge.fun":
            'export { User as Base, Edits as Changes } from "./models.fun"',
          "tests/use.fun": `import { Base, Changes as Patch } from "./bridge.fun"
schema Local = Base |> omit(["name"]) |> map(JSNullish)
${update}
${update.replace("updateBio", "local").replace("patch: Patch", "patch: Local")}`,
        },
        { compilerOptions: { rootDir: "." } },
      ),
    );
    expect(result.success, result.formattedOutput).toBe(true);
  });

  it("does not infer raw nullish values from removed fields or custom transformations", async () => {
    for (const expr of [
      'User |> map(JSNullish) |> omit(["bio"])',
      "User |> map(optionalKey)",
      "User |> mapFields(custom)",
    ]) {
      await expectCompileError(
        `schema User = { bio: String, id: Number }
schema Patch = ${expr}
${update}`,
        /statically known JSNullish/,
      );
    }
  });
});
