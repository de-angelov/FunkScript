import { Effect, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { execute, expectCompileError, typeCheck } from "./helpers/index.js";

const source = `import { Effect } from "effect"
schema Patch = { title: JSNullish<String> }
schema Body = { article: Patch }

export nested = (body: Body) =>
  match body.article.title
    | Some(text) => text
    | None(Null) => "clear"
    | None(Undefined) => "keep"

export alias = (fields: Patch) =>
  copy = fields
  => match copy.title
    | Some(text) => text
    | None(_) => "missing"

export unpack = (fields: Patch) =>
  { title } = fields
  => match title
    | Some(text) => text
    | None(Null) => "clear"
    | None(Undefined) => "keep"

export parameter = ({ title: value }: Patch) =>
  match value
    | Some(text) => text
    | None(Null) => "clear"
    | None(Undefined) => "keep"

export typed = (load: Effect<Patch>) =>
  effect {
    { title: value } <- load
    => match value
      | Some(text) => text
      | None(Null) => "clear"
      | None(Undefined) => "keep"
  }

export bound = (fields: Patch) =>
  effect {
    title <- Effect.succeed(fields.title)
    => match title
      | Some(text) => text
      | None(Null) => "clear"
      | None(Undefined) => "keep"
  }`;

describe("JSNullish inference across bindings", () => {
  it("infers required NullishOr fields without making their keys optional", async () => {
    const code = `import { Schema } from "effect"
schema Text = String |> NullishOr
export schema Props = {
  name: String |> NullishOr
  nickname: String |> Schema.NullishOr
  bio: Text
}
export read = (props: Props) =>
  { name } = props
  => match name
    | Some(text) => text
    | None(Null) => "clear"
    | None(Undefined) => "keep"
export nickname = (props: Props) =>
  match props.nickname
    | Some(text) => text
    | None => "none"
export bio = (props: Props) =>
  match props.bio
    | Some(text) => text
    | None => "none"`;
    const checked = await typeCheck(code, "required-nullish.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const { Props, read, nickname, bio } = await execute(code);
    const decodeProps = Schema.decodeUnknownSync(Props);
    const data = { nickname: null, bio: undefined };
    expect(() => decodeProps(data)).toThrow();
    for (const [name, expected] of [
      ["", ""],
      [null, "clear"],
      [undefined, "keep"],
    ]) {
      const props = decodeProps({ ...data, name });
      expect(read(props)).toBe(expected);
      expect(nickname(props)).toBe("none");
      expect(bio(props)).toBe("none");
    }
  });

  it("does not assume user imports named NullishOr are Effect helpers", async () => {
    await expectCompileError(
      `import { NullishOr } from "./custom.js"
schema Props = { name: String |> NullishOr }
export read = (p: Props) =>
  match p.name
    | None(Null) => "clear"
    | _ => "other"`,
      /statically known JSNullish/,
    );
  });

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
      | Some(text) => text
      | None(Null) => "clear"
      | None(Undefined) => "keep"
  }`,
      /statically known JSNullish/,
      "test.fun",
      { banShadowing: false },
    );
  });
});
