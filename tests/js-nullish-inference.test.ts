import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { execute, expectCompileError, typeCheck } from "./helpers/index.js";

const source = `import { Effect } from "effect"
schema Patch = { title?: JSNullish<String> }
schema Body = { article: Patch }

export nested = (body: Body) =>
  match body.article.title
    | Success(text) => text
    | Failure(Null) => "clear"
    | Failure(Undefined) => "keep"

export alias = (fields: Patch) =>
  copy = fields
  => match copy.title
    | Success(text) => text
    | Failure(_) => "missing"

export unpack = (fields: Patch) =>
  { title } = fields
  => match title
    | Success(text) => text
    | Failure(Null) => "clear"
    | Failure(Undefined) => "keep"

export parameter = ({ title: value }: Patch) =>
  match value
    | Success(text) => text
    | Failure(Null) => "clear"
    | Failure(Undefined) => "keep"

export typed = (load: Effect<Patch>) =>
  effect {
    { title: value } <- load
    => match value
      | Success(text) => text
      | Failure(Null) => "clear"
      | Failure(Undefined) => "keep"
  }

export bound = (fields: Patch) =>
  effect {
    title <- Effect.succeed(fields.title)
    => match title
      | Success(text) => text
      | Failure(Null) => "clear"
      | Failure(Undefined) => "keep"
  }`;

describe("JSNullish inference across bindings", () => {
  it("keeps raw values through member access, aliases, destructuring and effect binds", async () => {
    const checked = await typeCheck(source, "inferred-nullish.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const { nested, alias, unpack, parameter, typed, bound } =
      await execute(source);
    for (const [fields, expected] of [
      [{ title: "new" }, "new"],
      [{ title: "" }, ""],
      [{ title: null }, "clear"],
      [{ title: undefined }, "keep"],
      [{}, "keep"],
    ] as const) {
      expect(nested({ article: fields })).toBe(expected);
      expect(alias(fields)).toBe(fields.title ?? "missing");
      expect(unpack(fields)).toBe(expected);
      expect(parameter(fields)).toBe(expected);
      await expect(
        Effect.runPromise(typed(Effect.succeed(fields))),
      ).resolves.toBe(expected);
      await expect(Effect.runPromise(bound(fields))).resolves.toBe(expected);
    }
  });

  it("keeps diagnostics for same-named unhandled values and raw Effect.succeed returns", async () => {
    const checked = await typeCheck(
      `${source}

export ignored = (fields: Patch) =>
  { title } = fields
  => "unused"

export leaking = (fields: Patch) => Effect.succeed(fields.title)`,
      "unhandled.fun",
    );
    const messages = checked.diagnostics
      .filter((d) => d.code === "UNHANDLED_NULLISH")
      .map((d) => d.message);
    expect(messages).toHaveLength(2);
    expect(messages).toContainEqual(expect.stringContaining("Binding 'title'"));
    expect(messages).toContainEqual(
      expect.stringContaining("Argument to 'Effect.succeed'"),
    );
  });

  it("does not reuse a shadowed outer type for an unknown effect result", async () => {
    await expectCompileError(
      `import { Effect } from "effect"
export check = (title: JSNullish<String>, input: Unknown) =>
  effect {
    title <- Effect.succeed(input)
    => match title
      | Success(text) => text
      | Failure(Null) => "clear"
      | Failure(Undefined) => "keep"
  }`,
      /statically known JSNullish/,
    );
  });
});
