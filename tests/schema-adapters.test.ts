import { describe, expect, it } from "vitest";
import { Effect, Schema, Struct } from "effect";
import { z } from "zod";
import * as v from "valibot";
import { fromZod, toZod, fromValibot, toValibot } from "funkscript/schema";
import { compileString } from "../src/compiler.js";
import { typeCheckVirtualFiles } from "../src/compiler/check.js";
import { callableSchema } from "funkscript/runtime";
import { format } from "../src/formatter/index.js";

describe("funkscript/schema", () => {
  it("shares validators across both libraries", () => {
    const name = fromZod(z.string().trim());
    expect(v.parse(toValibot(name), " Ada ")).toBe("Ada");
    const positive = fromValibot(v.pipe(v.number(), v.minValue(1)));
    expect(toZod(positive).safeParse(0).success).toBe(false);
    expect(Schema.decodeUnknownSync(positive)(1)).toBe(1);
  });

  it("keeps the authored import when formatting and erases just fromTs when compiling", async () => {
    const source = `import { fromTs, fromZod, fromValibot } from "funkscript/schema"
import type { User as UserType } from "./fixtures/imported-schemas/model"

export User = fromTs(UserType)
export wrapZod = fromZod
export wrapValibot = fromValibot
`;
    expect(format(source)).toContain(source.split("\n")[0]);
    const { typescript } = await Effect.runPromise(
      compileString(source, "tests/schema-adapters.fun"),
    );
    expect(typescript).toContain(
      'import { fromZod, fromValibot } from "funkscript/schema"',
    );
    expect(typescript).toContain(
      "const User = $funkscriptCallableSchema(Schema.Struct(",
    );
    expect(typescript).not.toContain("fromTs");
  });

  it("exports decoded types and supports calls and pipelines across modules", async () => {
    const source = `import { fromTs, fromZod, fromValibot as wrap } from "funkscript/schema"
import type { StringAlias } from "./fixtures/imported-schemas/model.js"
import { z } from "zod"
import * as v from "valibot"

export Name = fromTs(StringAlias)
export Product = fromZod(z.object({ price: z.number() }))
export Order = wrap(v.object({ count: v.number() }))
export Remote = wrap(v.objectAsync({ count: v.number() }))
`;
    const consumer = `import { Name, Product, Order, Remote } from "./adapter-models.fun"

export total = (p: Product, o: Order): Number => p.price * o.count
export parseName = (input: Unknown): Name => Name(input)
export parseProduct = (input: Unknown): Product => Product(input)
export parseOrder = (input: Unknown): Order => Order(input)
export count = (o: Remote): Number => o.count
export validate = (input: Unknown) => input |> decode(Remote)
`;
    const check = (code: string) =>
      Effect.runPromise(
        typeCheckVirtualFiles(
          {
            "tests/adapter-models.fun": source,
            "tests/adapter-consumer.fun": code,
          },
          { compilerOptions: { rootDir: "." } },
        ),
      );
    const result = await check(consumer);
    expect(result.diagnostics).toEqual([]);
    const invalid = await check(
      consumer +
        `
export wrong = (p: Product) => p.missing
export syncRemote = (input: Unknown) => Remote(input)
`,
    );
    expect(invalid.diagnostics.map((d) => d.message).join(" ")).toMatch(
      /missing/,
    );
    expect(invalid.diagnostics.map((d) => d.message).join(" ")).toMatch(
      /not callable|call signatures|parameter of type .never./,
    );
  });

  it("preserves schema methods and validates synchronous calls", async () => {
    const User = callableSchema(Schema.Struct({ name: Schema.String }));
    expect(User({ name: "Ada" })).toEqual({ name: "Ada" });
    expect(() => User({ name: 7 })).toThrow();
    expect(User.fields.name).toBe(Schema.String);
    await expect(
      Effect.runPromise(Schema.decodeUnknownEffect(User)({ name: "Lin" })),
    ).resolves.toEqual({ name: "Lin" });
  });

  it("limits companion types to uppercase bindings from known adapters", async () => {
    const { typescript } = await Effect.runPromise(
      compileString(`import { fromValibotSchema as wrap } from "funkscript/valibot"
import { fromZod } from "./other.js"

Local = wrap(source)
lower = wrap(source)
Other = fromZod(source)
`),
    );
    expect(typescript).toContain("type Local = typeof Local.Type;");
    expect(typescript).not.toContain("export type Local");
    expect(typescript).not.toContain("type lower");
    expect(typescript).not.toContain("type Other");
  });

  it("preserves aliases and nested type arguments", () => {
    const source = `import { fromTs as derive } from "funkscript/schema"

export Page = derive(PageType<UserType>)
`;
    expect(format(source)).toBe(source);
    expect(() =>
      format(source.replace("PageType<UserType>", "UserType, Other")),
    ).toThrow();
  });

  it.each(["Zod", "Valibot"])(
    "loads only the %s module for named imports",
    async (library) => {
      const source = `import { fromTs, from${library} as wrap, to${library} } from "funkscript/schema"`;
      const { typescript } = await Effect.runPromise(compileString(source));
      expect(typescript).toContain(
        `import { from${library} as wrap, to${library} } from "funkscript/${library.toLowerCase()}"`,
      );
      expect(typescript).not.toContain("fromTs");
    },
  );
});

describe("external object projections", () => {
  it("preserves field transformations, validation and optional keys", () => {
    const zod = fromZod(
      z.object({
        name: z.string().trim().min(2),
        secret: z.string(),
        bio: z.string().optional(),
      }),
    );
    const valibot = fromValibot(
      v.object({
        name: v.pipe(v.string(), v.trim(), v.minLength(2)),
        secret: v.string(),
        bio: v.optional(v.string()),
      }),
    );
    for (const original of [zod, valibot]) {
      const view = original.mapFields(Struct.omit(["secret"]));
      const decode = Schema.decodeUnknownSync(view);
      expect(decode({ name: " Ada ", secret: "hidden" })).toEqual({
        name: "Ada",
      });
      expect(() => decode({ name: " x " })).toThrow();
      expect(() => original({ name: " Ada " })).toThrow();
      const patch = Schema.decodeUnknownSync(
        view.mapFields(Struct.map(Schema.optionalKey)),
      );
      expect(patch({})).toEqual({});
      expect(() => patch({ name: undefined })).toThrow();
      expect(() => patch({ name: "x" })).toThrow();
      expect(patch({ name: " Ada " })).toEqual({ name: "Ada" });
    }
  });

  it("keeps async field decoding and rejects unsafe whole-object projections", async () => {
    const remote = fromValibot(
      v.objectAsync({
        name: v.pipeAsync(
          v.string(),
          v.transformAsync(async (s) => s.trim()),
        ),
      }),
    );
    const view = remote.mapFields(Struct.pick(["name"]));
    expect(await Schema.decodeUnknownPromise(view)({ name: " Ada " })).toEqual({
      name: "Ada",
    });
    const checked = fromZod(z.object({ name: z.string() }).refine(() => false));
    expect(() => checked.mapFields(Struct.pick(["name"]))).toThrow(
      /plain Zod object/,
    );
    const piped = fromValibot(
      v.pipe(
        v.object({ name: v.string() }),
        v.check(() => false),
      ),
    );
    expect(() => piped.mapFields(Struct.pick(["name"]))).toThrow(
      /plain Valibot object/,
    );
    const defaults = fromZod(z.object({ name: z.string().default("guest") }));
    expect(() => defaults.mapFields(Struct.pick(["name"]))).toThrow(/default/);
    expect(defaults({})).toEqual({ name: "guest" });
    expect("mapFields" in fromValibot(v.string())).toBe(false);
    expect("mapFields" in fromZod(z.string())).toBe(false);
  });

  it("type checks projected fields from both adapters and rejects removed keys", async () => {
    const source = `import { fromZod, fromValibot } from "funkscript/schema"
import { z } from "zod"
import * as v from "valibot"

Account = fromZod(z.object({ name: z.string(), secret: z.string() }))
Product = fromValibot(v.object({ name: v.string(), secret: v.string() }))
export schema PublicAccount = Account |> pick(["name"])
export schema PublicProduct = Product |> omit(["secret"])
export schema Patch = Product |> map(optionalKey)
export schema Form = Account |> map(JSNullish)
export read = (a: PublicAccount, p: PublicProduct): String => a.name + p.name
`;
    const check = (code: string) =>
      Effect.runPromise(
        typeCheckVirtualFiles(
          { "tests/derive.fun": code },
          { compilerOptions: { rootDir: "." } },
        ),
      );
    expect((await check(source)).diagnostics).toEqual([]);
    const invalid = await check(
      source +
        "export leak = (a: PublicAccount, p: PublicProduct) => a.secret + p.secret\n",
    );
    expect(
      invalid.diagnostics.filter((d) => d.message.includes("secret")),
    ).toHaveLength(2);
  });
});
