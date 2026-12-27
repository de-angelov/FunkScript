import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import { compile, execute, typeCheck } from "./helpers/index.js";

describe("JSNullish interop", () => {
  it("emits raw TypeScript nullish types for parameters and record fields", async () => {
    const source = `export schema Props = { text: JSNullish<String> }
export pass = (value: JSNullish<String>): JSNullish<String> => value`;
    const compiled = await compile(source, "js-nullish.fun");
    expect(compiled.typescript).toContain("string | null | undefined");
    const checked = await typeCheck(source, "js-nullish.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const { pass, Props } = await execute(source);
    const decodeProps = Schema.decodeUnknownSync(Props);
    expect(pass("hello")).toBe("hello");
    expect(pass(null)).toBeNull();
    expect(pass(undefined)).toBeUndefined();
    expect(decodeProps({})).toStrictEqual({});
    expect(decodeProps({ text: undefined })).toStrictEqual({
      text: undefined,
    });
    expect(decodeProps({ text: null })).toStrictEqual({ text: null });
    expect(decodeProps({ text: "hello" })).toStrictEqual({ text: "hello" });
  });

  it("allows omitted fields in nested and generic records while keeping required keys strict", async () => {
    const source = `export schema Box<A> = { value: JSNullish<A> }
export schema Patch = { profile: { bio: JSNullish<String> }, tags: Array<JSNullish<String>>, required: String |> NullishOr }
export empty: Box<String> = {}
export input: SchemaInput<Patch> = { profile: {}, tags: [], required: "x" }`;
    const checked = await typeCheck(source, "nullish-keys.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const { Patch } = await execute(source);
    const decodePatch = Schema.decodeUnknownSync(Patch);
    const valid = { profile: {}, tags: [null, "ok"], required: null };
    expect(decodePatch(valid)).toStrictEqual(valid);
    expect(() => decodePatch({ profile: {}, tags: [] })).toThrow();
    expect(() => decodePatch({ profile: {}, required: null })).toThrow();
  });

  it("keeps raw values when reading React props with a callback", async () => {
    const source = `schema Props = { text: JSNullish<String>, onClick: () => String }
export read = (props: Props) =>
  match props.text
    | Some(text) => text
    | None(Null) => "clear"
    | None(Undefined) => "keep"
export empty = read({ onClick: () => "ok" })`;
    const checked = await typeCheck(source, "nullish-contract.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const { read, empty } = await execute(source);
    expect(empty).toBe("keep");
    expect(read({ text: null })).toBe("clear");
    expect(read({ text: "" })).toBe("");
  });

  it("keeps standalone JSNullish parameters required", async () => {
    const checked = await typeCheck(
      "read = (text: JSNullish<String>) => text\nexport invalid = read()",
      "nullish-required.fun",
    );
    expect(checked.success).toBe(false);
    expect(checked.formattedOutput).toMatch(/Expected 1 argument/i);
  });

  it("requires one type argument", async () => {
    const checked = await typeCheck(
      "export pass = (x: JSNullish) => x",
      "bad-nullish.fun",
    );
    expect(checked.success).toBe(false);
    expect(checked.formattedOutput).toContain(
      "requires exactly one type argument",
    );
  });

  it("keeps a nullable callback distinct from a callback returning a nullable value", async () => {
    const source = `export pass = (value: JSNullish<() => String>): JSNullish<() => String> => value`;
    const compiled = await compile(source, "js-nullish-callback.fun");
    expect(compiled.typescript).toContain("(() => string) | null | undefined");
    const checked = await typeCheck(source, "js-nullish-callback.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const { pass } = await execute(source);
    expect(pass(null)).toBeNull();
    expect(pass(() => "hello")()).toBe("hello");
  });

  it("rejects declarations that collide with the built-in type", async () => {
    for (const source of [
      "export schema JSNullish<A> = { value: A }",
      'import { Something as JSNullish } from "./other.js"',
    ]) {
      const checked = await typeCheck(source, "js-nullish-collision.fun");
      expect(checked.success).toBe(false);
      expect(checked.formattedOutput).toContain("built-in interop type");
    }
  });

  it("preserves raw nullish values when forwarding JSX props", async () => {
    const source = `export Target = (props: { text: JSNullish<String> }) => <div />
export Wrapper = (props: { text: JSNullish<String> }) => <Target {...props} />
export Empty = () => <Target />
export Explicit = () => <Target text={ts { null }} />`;
    const checked = await typeCheck(source, "js-nullish-jsx.funx");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const compiled = await compile(source, "js-nullish-jsx.funx");
    expect(compiled.typescript).toContain("text?: (string | null | undefined)");
    expect(compiled.typescript).toContain("<Target {...props} />");
  });

  it("passes a raw value to a foreign JSX component", async () => {
    const source = `ts {
  declare function Foreign(props: { text: string | null | undefined }): import("react").ReactNode;
}
export Wrapper = (props: { text: JSNullish<String> }) => <Foreign text={props.text} />`;
    const checked = await typeCheck(source, "js-nullish-foreign.funx");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const compiled = await compile(source, "js-nullish-foreign.funx");
    expect(compiled.typescript).toContain("text={props.text}");
  });

  it("matches generic and unknown payloads without claiming nullish values succeed", async () => {
    const source = `export inspect = <A>(value: JSNullish<A>) =>
  match value
    | Some(payload) => "value"
    | None(Null) => "null"
    | None(Undefined) => "undefined"
export inspectUnknown = (value: JSNullish<Unknown>) => inspect(value)`;
    const checked = await typeCheck(source, "js-nullish-generic.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const { inspect } = await execute(source);
    expect(inspect(0)).toBe("value");
    expect(inspect(null)).toBe("null");
    expect(inspect(undefined)).toBe("undefined");
  });

  it("narrows the success payload when absence branches come first", async () => {
    const source = `export inspect = (value: JSNullish<String>) =>
  match value
    | None(Null) => "null"
    | None(Undefined) => "undefined"
    | Some(payload) => payload`;
    const checked = await typeCheck(source, "js-nullish-order.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const { inspect } = await execute(source);
    expect(inspect("ok")).toBe("ok");
    expect(inspect(null)).toBe("null");
    expect(inspect(undefined)).toBe("undefined");
  });
});
