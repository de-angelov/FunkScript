import { describe, expect, it } from "vitest";
import { Option } from "effect";
import { compile, execute, typeCheck } from "./helpers/index.js";

describe("Some and None value constructors", () => {
  it("lowers Some(x) and None to Option.some(x) and Option.none() with auto-import", async () => {
    const source = `
export present = Some(42)
export absent: Option<Number> = None
export nested = Some(None)
export wrapped = [1, 2, 3] |> map(Some)
export find = (ok: Boolean): Option<String> =>
  match ok
    | true => Some("yes")
    | false => None
`.trim();

    const emitted = (await compile(source)).typescript;
    expect(emitted).toContain('import { Array, Option, pipe } from "effect";');
    expect(emitted).toContain("Option.some(42)");
    expect(emitted).toContain("Option.none()");
    expect(emitted).toContain("Option.some(Option.none())");
    expect(emitted).toContain("Array.map(Option.some)");

    const checked = await typeCheck(source, "option-constructors.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);

    const mod = await execute(source);
    expect(mod.present).toEqual(Option.some(42));
    expect(mod.absent).toEqual(Option.none());
    expect(mod.nested).toEqual(Option.some(Option.none()));
    expect(mod.wrapped).toEqual([
      Option.some(1),
      Option.some(2),
      Option.some(3),
    ]);
    expect(mod.find(true)).toEqual(Option.some("yes"));
    expect(mod.find(false)).toEqual(Option.none());
  });

  it("resolves bare Option pipeline stages directly on Some(x) and None", async () => {
    const source = `
export bumped = Some(41) |> map((n) => n + 1) |> getOrElse(() => 0)
export fallback = None |> getOrElse(() => "default")
export bound = Some("hello")
export shouted = bound |> map((s) => s + "!") |> getOrElse(() => "")
`.trim();

    const checked = await typeCheck(source, "option-pipelines.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);

    const mod = await execute(source);
    expect(mod.bumped).toBe(42);
    expect(mod.fallback).toBe("default");
    expect(mod.shouted).toBe("hello!");
  });

  it("reuses an existing Option import or aliases when Option is shadowed", async () => {
    const aliased = `
import { Option as Opt } from "effect"
export a = Some("ok")
export b: Opt.Option<String> = None
`.trim();
    const emittedAliased = (await compile(aliased)).typescript;
    expect(emittedAliased).toContain('Opt.some("ok")');
    expect(emittedAliased).toContain("Opt.none()");

    const shadowedOption = `
Option = { label: "local" }
export value = Some(Option.label)
export empty = None
`.trim();
    const checkedShadowed = await typeCheck(
      shadowedOption,
      "option-shadowed.fun",
    );
    expect(checkedShadowed.success, checkedShadowed.formattedOutput).toBe(true);
    const mod = await execute(shadowedOption);
    expect(mod.value).toEqual(Option.some("local"));
    expect(mod.empty).toEqual(Option.none());
  });

  it("respects user-defined Some and None bindings and ADT variants", async () => {
    const customAdt = `
schema Maybe =
  | Some(value: Number)
  | None

export made = Some(7)
export empty = None
export read = (m: Maybe) =>
  match m
    | Some(x) => x
    | None => 0
`.trim();

    const emittedAdt = (await compile(customAdt)).typescript;
    expect(emittedAdt).not.toContain("Option.some");
    expect(emittedAdt).not.toContain("Option.none");

    const checkedAdt = await typeCheck(customAdt, "custom-maybe.fun");
    expect(checkedAdt.success, checkedAdt.formattedOutput).toBe(true);
    const adtMod = await execute(customAdt);
    expect(adtMod.read(adtMod.made)).toBe(7);
    expect(adtMod.read(adtMod.empty)).toBe(0);

    const localShadow = `
Some = (n: Number) => n * 2
None = 21
export result = Some(None)
`.trim();
    const emittedLocal = (await compile(localShadow)).typescript;
    expect(emittedLocal).not.toContain("Option.some");
    expect(emittedLocal).not.toContain("Option.none");
    const checkedLocal = await typeCheck(localShadow, "local-shadow.fun");
    expect(checkedLocal.success, checkedLocal.formattedOutput).toBe(true);
    const localMod = await execute(localShadow);
    expect(localMod.result).toBe(42);
  });

  it("works cleanly alongside Option pattern matching", async () => {
    const source = `
export toggle = (opt: Option<Number>): Option<Number> =>
  match opt
    | Some(n) => None
    | None => Some(1)
`.trim();

    const checked = await typeCheck(source, "option-roundtrip.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const mod = await execute(source);
    expect(mod.toggle(Option.some(5))).toEqual(Option.none());
    expect(mod.toggle(Option.none())).toEqual(Option.some(1));
  });
});
