import { describe, expect, it } from "vitest";
import * as Option from "effect/Option";
import {
  fromNullishOr,
  fromNullishOrElse,
  optionTry,
  withDefault,
  withDefaults,
} from "../src/interop/runtime.js";

describe("funkscript/runtime helpers", () => {
  it("applies defaults only to undefined properties", () => {
    const props = withDefaults({ includeSprite: true, className: "" })({
      title: "Country",
      className: undefined,
    });

    expect(props).toEqual({
      title: "Country",
      includeSprite: true,
      className: "",
    });
    expect((props as { includeSprite?: boolean }).includeSprite).toBe(true);
  });

  it("keeps supplied values, including false and null", () => {
    const props = withDefaults({ includeSprite: true })({
      includeSprite: false,
      nested: null,
    });

    expect(props.includeSprite).toBe(false);
    expect(props.nested).toBeNull();
  });

  it("does not mutate the input object", () => {
    const input: { includeSprite?: boolean } = {};
    withDefaults({ includeSprite: true })(input);
    expect(input).toEqual({});
  });

  it("supports the direct two-argument form", () => {
    expect(withDefaults({ size: "sm" }, { tone: "like" })).toEqual({
      size: "sm",
      tone: "like",
    });
  });

  it("fills undefined values but keeps null and other falsey values", () => {
    expect(withDefault(undefined, "fallback")).toBe("fallback");
    expect(withDefault(false, true)).toBe(false);
    expect(withDefault(0, 5)).toBe(0);
    expect(withDefault("", "x")).toBe("");
    expect(withDefault(null, "fallback")).toBeNull();
  });

  it("still exposes the Option helpers", () => {
    expect(Option.isSome(fromNullishOr(null))).toBe(false);
    expect(fromNullishOrElse(undefined, "fallback")).toBe("fallback");
    expect(Option.isNone(optionTry(() => null))).toBe(true);
    expect(Option.getOrThrow(optionTry(() => 1))).toBe(1);
  });
});
