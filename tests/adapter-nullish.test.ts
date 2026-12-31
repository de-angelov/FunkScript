import { Effect, Schema, String as EffectString, Struct } from "effect";
import { z } from "zod";
import * as v from "valibot";
import { fromZod, fromValibot } from "funkscript/schema";
import { describe, expect, it } from "vitest";
import { typeCheckVirtualFiles } from "../src/compiler/check.js";
import { execute, expectCompileError } from "./helpers/index.js";

const models = `import { fromTs, fromZod, fromValibot as wrap } from "funkscript/schema"
import type { User } from "./fixtures/imported-schemas/model.js"
import { z } from "zod"
import * as v from "valibot"
export Person = fromTs(User)
export Account = fromZod(z.object({ name: z.string(), secret: z.string() }))
export Profile = wrap(v.object({ name: v.string(), secret: v.string() }))
`;
const schemas = ["Person", "Account", "Profile"];
const patches = schemas
  .map(
    (name) => `
export schema ${name}Patch = ${name} |> map(JSNullish)
export read${name} = (patch: ${name}Patch, current: String): String =>
  match patch.name
    | None(Undefined) => current
    | None(Null) => ""
    | Some(value) => value |> trim
`,
  )
  .join("\n");
const check = (files: Record<string, string>) =>
  Effect.runPromise(
    typeCheckVirtualFiles(files, { compilerOptions: { rootDir: "." } }),
  );

describe("nullish matching on external schema projections", () => {
  it("keeps all three adapter payloads typed and decodes each update case", async () => {
    const source = models + patches;
    const filename = "tests/adapter-patches.fun";
    const result = await check({ [filename]: source });
    expect(result.success, result.formattedOutput).toBe(true);
    const mod = await execute(source, {
      filename,
      scope: { Struct, String: EffectString, z, v, fromZod, wrap: fromValibot },
    });
    for (const name of schemas) {
      const read = mod["read" + name];
      const decode = Schema.decodeUnknownSync(mod[name + "Patch"]);
      expect(read(decode({}), "old")).toBe("old");
      expect(read(decode({ name: undefined }), "old")).toBe("old");
      expect(read(decode({ name: null }), "old")).toBe("");
      expect(read(decode({ name: " Ada " }), "old")).toBe("Ada");
      expect(() => decode({ name: 1 })).toThrow();
    }
  });
  it("follows renamed exports, selected keys and destructuring", async () => {
    const result = await check({
      "tests/models.fun":
        models +
        'export schema Edit = Profile |> omit(["secret"]) |> map(JSNullish)',
      "tests/bridge.fun":
        'export { Account as Source, Edit as Changes } from "./models.fun"',
      "tests/consumer.fun": `import { Source, Changes as Patch } from "./bridge.fun"
schema Local = Source |> pick(["name"]) |> map(NullishOr)
export read = ({ name }: Local) =>
  match name
    | None(Null) => "clear"
    | None(Undefined) => "keep"
    | Some(text) => text
export readPatch = (p: Patch) =>
  match p.name
    | None(Null) => "clear"
    | None(Undefined) => "keep"
    | Some(text) => text`,
    });
    expect(result.success, result.formattedOutput).toBe(true);
  });
  it("preserves TypeScript errors for nonexistent fields and incorrect value types", async () => {
    const result = await check({
      "tests/invalid-adapters.fun":
        models +
        patches
          .replace("patch.name", "patch.missing")
          .replaceAll("value |> trim", "value.toFixed(2)"),
    });
    const messages = result.diagnostics.map((d) => d.message).join("\n");
    expect(messages).toMatch(/missing/);
    expect(messages).toMatch(/toFixed/);
  });
  it("does not grant nullish match semantics to hidden fields or lookalike adapters", async () => {
    const source = `import { fromZod } from "funkscript/schema"
Account = fromZod(model)
schema Patch = Account |> map(JSNullish) |> omit(["secret"])
export read = (p: Patch) =>
  match p.secret
    | None(Null) => "clear"
    | _ => "other"`;
    await expectCompileError(source, /statically known JSNullish/);
    await expectCompileError(
      source
        .replace(' |> omit(["secret"])', "")
        .replace("funkscript/schema", "./custom.js"),
      /Cannot resolve .Account. to a runtime schema/,
    );
  });

  it("reports an actionable UNHANDLED_NULLISH diagnostic when matching a raw optional value with Some/None", async () => {
    const result = await check({
      "tests/raw-nullish-match.fun": `import { Schema } from "effect"

export schema Opt = Schema.Struct({
  page: Schema.optional(Schema.Number)
})

export read = (o: Opt): Number =>
  match o.page
    | Some(n) => n
    | None => 1`,
    });
    expect(result.success).toBe(false);
    expect(result.diagnostics).toContainEqual(
      expect.objectContaining({
        diagnosticCode: "FS_UNHANDLED_NULLISH",
        message:
          "Cannot match raw nullish value 'number | undefined' with Option/tagged patterns directly.",
        suggestedAction:
          "Wrap the scrutinee with 'Option.fromNullishOr(...)' (or 'fromNullishOrElse(..., fallback)'), or annotate it as 'JSNullish<T>' before matching.",
      }),
    );
  });
});
