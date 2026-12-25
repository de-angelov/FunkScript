import { describe, expect, it } from "vitest";
import * as v from "valibot";
import { Effect, Result, Schema, SchemaIssue } from "effect";
import {
  fromValibot,
  toValibot,
  fromValibotSchema,
  toValibotSchema,
} from "../src/interop/valibot.js";

describe("Effect Schema and Valibot interop", () => {
  it("keeps the original adapter names as aliases", () => {
    expect(fromValibotSchema).toBe(fromValibot);
    expect(toValibotSchema).toBe(toValibot);
  });

  it("converts Effect primitives, structs, arrays, and optional fields to Valibot", () => {
    const effectSchema = Schema.Struct({
      name: Schema.String,
      scores: Schema.Array(Schema.Number),
      note: Schema.optional(Schema.String),
    });
    const valibotSchema = toValibot(effectSchema);
    expect(
      v.safeParse(valibotSchema, { name: "Ada", scores: [1, 2] }).success,
    ).toBe(true);
    expect(v.safeParse(valibotSchema, { name: 3, scores: [] }).success).toBe(
      false,
    );
  });

  it("validates Effect tagged unions through Valibot", () => {
    const effectSchema = Schema.Union([
      Schema.Struct({ kind: Schema.Literal("text"), value: Schema.String }),
      Schema.Struct({ kind: Schema.Literal("count"), value: Schema.Number }),
    ]);
    const valibotSchema = toValibot(effectSchema);
    expect(
      v.safeParse(valibotSchema, { kind: "count", value: 4 }).success,
    ).toBe(true);
    expect(
      v.safeParse(valibotSchema, { kind: "count", value: "four" }).success,
    ).toBe(false);
  });

  it("converts Valibot schemas to Effect schemas and reports decode paths", async () => {
    const valibotSchema = v.object({
      profile: v.object({ name: v.string() }),
      values: v.array(v.number()),
      alias: v.optional(v.string()),
    });
    const effectSchema = fromValibot(valibotSchema);
    const value = { profile: { name: "Ada" }, values: [1, 2] };
    await expect(
      Effect.runPromise(Schema.decodeUnknownEffect(effectSchema)(value)),
    ).resolves.toEqual(value);
    expect(() =>
      Schema.decodeUnknownSync(effectSchema)({
        profile: { name: 1 },
        values: [],
      }),
    ).toThrow(/profile/);
  });

  it("converts Valibot unions and variants to Effect decoders", () => {
    const schema = fromValibot(
      v.variant("kind", [
        v.object({ kind: v.literal("text"), value: v.string() }),
        v.object({ kind: v.literal("count"), value: v.number() }),
      ]),
    );
    expect(
      Schema.decodeUnknownSync(schema)({ kind: "text", value: "ok" }),
    ).toEqual({ kind: "text", value: "ok" });
    expect(() =>
      Schema.decodeUnknownSync(schema)({ kind: "count", value: "bad" }),
    ).toThrow();
  });
});

describe("decoder-backed Valibot interoperability", () => {
  it("honors Effect's requested issue count in both Valibot modes", async () => {
    const fields = { name: v.string(), count: v.number() };
    const format = SchemaIssue.makeFormatterStandardSchemaV1();
    for (const source of [v.object(fields), v.objectAsync(fields)]) {
      const decode = Schema.decodeUnknownEffect(fromValibot(source));
      for (const errors of ["first", "all"] as const) {
        const result = await Effect.runPromise(
          Effect.result(decode({}, { errors })),
        );
        expect(Result.isFailure(result)).toBe(true);
        if (Result.isFailure(result))
          expect(format(result.failure.issue).issues).toHaveLength(
            errors === "first" ? 1 : 2,
          );
      }
    }
  });
  it("decodes transformations, defaults, tuples, records and nulls", () => {
    const schema = Schema.Struct({
      count: Schema.FiniteFromString,
      enabled: Schema.Boolean.pipe(
        Schema.withDecodingDefaultKey(Effect.succeed(true)),
      ),
      data: Schema.Record(
        Schema.String,
        Schema.Tuple([Schema.Int, Schema.NullOr(Schema.String)]),
      ),
    });
    const adapter = toValibot(schema);
    const input = { count: "12", data: { row: [1, null] }, extra: true };
    expect(v.parse(adapter, input)).toEqual({
      count: 12,
      enabled: true,
      data: { row: [1, null] },
    });
    expect(v.safeParse(adapter, { ...input, count: "invalid" }).success).toBe(
      false,
    );
    expect(
      v.safeParse(adapter, { ...input, data: { row: [1.5, null] } }).success,
    ).toBe(false);
  });
  it("keeps required undefined values distinct from optional keys", () => {
    const adapter = toValibot(
      Schema.Struct({
        required: Schema.Union([Schema.Undefined, Schema.String]),
        optional: Schema.optionalKey(Schema.String),
      }),
    );
    expect(v.safeParse(adapter, {}).success).toBe(false);
    expect(v.safeParse(adapter, { required: undefined }).success).toBe(true);
    expect(
      v.safeParse(adapter, { required: "ok", optional: undefined }).success,
    ).toBe(false);
  });
  it("preserves nested checks, paths, messages and abortEarly inside Valibot objects", () => {
    const inner = Schema.Struct({
      scores: Schema.Array(Schema.Number.check(Schema.isGreaterThan(0))),
    });
    const schema = v.object({ profile: toValibot(inner) });
    const input = { profile: { scores: [-1, "bad"] } };
    const result = v.safeParse(schema, input);
    expect(result.issues?.map((issue) => v.getDotPath(issue))).toEqual([
      "profile.scores.0",
      "profile.scores.1",
    ]);
    expect(result.issues?.[0].message).toContain("greater than 0");
    expect(
      v.safeParse(schema, input, { abortEarly: true }).issues,
    ).toHaveLength(1);
  });
  it("decodes recursive schemas lazily", () => {
    type Tree = { readonly label: string; readonly children: readonly Tree[] };
    const tree: Schema.Codec<Tree> = Schema.Struct({
      label: Schema.String,
      children: Schema.Array(Schema.suspend(() => tree)),
    });
    const adapter = toValibot(tree);
    const input = {
      label: "parent",
      children: [{ label: "child", children: [] }],
    };
    expect(v.parse(adapter, input)).toEqual(input);
    const result = v.safeParse(adapter, {
      ...input,
      children: [{ label: false, children: [] }],
    });
    expect(result.issues?.map((issue) => v.getDotPath(issue))).toEqual([
      "children.0.label",
    ]);
  });
  it("runs native asynchronous Effect defaults and preserves number semantics", async () => {
    const source = Schema.Struct({
      enabled: Schema.Boolean.pipe(
        Schema.withDecodingDefaultKey(Effect.promise(async () => true)),
      ),
      count: Schema.NumberFromString,
    });
    const schema = toValibot(source, { async: true });
    const result = await v.parseAsync(schema, { count: "invalid" });
    expect(result.enabled).toBe(true);
    expect(result.count).toBeNaN();
  });
  it("round-trips async validation and transformation exactly once per parse", async () => {
    let calls = 0;
    const source = v.objectAsync({
      code: v.pipeAsync(
        v.string(),
        v.checkAsync(async (value) => {
          calls++;
          return value === "ok";
        }, "Invalid code"),
        v.transformAsync(async (value) => value.toUpperCase()),
      ),
    });
    const effect = fromValibot(source);
    const decode = Schema.decodeUnknownPromise(effect);
    await expect(decode({ code: "ok" })).resolves.toEqual({ code: "OK" });
    await expect(decode({ code: "bad" })).rejects.toThrow(/Invalid code/);
    const adapter = toValibot(effect, { async: true });
    await expect(v.parseAsync(adapter, { code: "ok" })).resolves.toEqual({
      code: "OK",
    });
    const result = await v.safeParseAsync(adapter, { code: "bad" });
    expect(result.issues?.[0].message).toBe("Invalid code");
    expect(result.issues?.map((issue) => v.getDotPath(issue))).toEqual([
      "code",
    ]);
    expect(calls).toBe(4);
  });
  it("keeps synchronous Valibot schemas callable and preserves all issues", () => {
    const wrapped = fromValibot(
      v.object({ a: v.pipe(v.string(), v.transform(Number)), b: v.number() }),
    );
    expect(wrapped({ a: "3", b: 2 })).toEqual({ a: 3, b: 2 });
    const result = v.safeParse(toValibot(wrapped), { a: 3, b: null });
    expect(result.issues?.map((issue) => v.getDotPath(issue))).toEqual([
      "a",
      "b",
    ]);
  });
});
