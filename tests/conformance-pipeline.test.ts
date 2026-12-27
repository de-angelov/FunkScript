import { describe, expect, it } from "vitest";
import { Effect } from "effect";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { compileString } from "../src/compiler.js";

const FIXTURES_DIR = path.resolve("tests/fixtures/conformance/pipelines");

describe("type-directed pipeline resolution conformance", () => {
  it("reports actionable diagnostic for rejected ambiguous bare operation fixture", async () => {
    const fixturePath = path.join(FIXTURES_DIR, "ambiguous-bare-operation.fun");
    const expectedErrorPath = path.join(
      FIXTURES_DIR,
      "ambiguous-bare-operation.expected.error",
    );

    const source = await fs.readFile(fixturePath, "utf-8");
    const expectedError = await fs.readFile(expectedErrorPath, "utf-8");

    let thrownError: any;
    try {
      await Effect.runPromise(compileString(source, fixturePath));
    } catch (err) {
      thrownError = err;
    }

    expect(
      thrownError,
      `Expected compilation of fixture ${fixturePath} to fail with an ambiguous pipeline diagnostic`,
    ).toBeDefined();

    expect(
      thrownError.message.trim(),
      `Diagnostic message for fixture ${fixturePath} does not match ${expectedErrorPath}`,
    ).toBe(expectedError.trim());

    expect(
      thrownError.message,
      `Diagnostic message for fixture ${fixturePath} must contain actionable suggestion`,
    ).toContain(
      "map is ambiguous for this pipeline; the receiver type does not prove a companion. Type or decode the receiver, or write a qualified stage such as Array.map(...), Effect.map(...), or Option.map(...).",
    );
  }, 60000);

  it("updates/clears companion and type across unwrapping and predicate stages", async () => {
    const source = `
import { Option } from "effect"

export f = (nums: Array<Number>) =>
  nums |> head |> getOrElse(() => 10) |> isLessThan(5)

export g = (nums: Array<Number>) =>
  nums |> head |> Option.isSome
`.trim();
    const result = await Effect.runPromise(
      compileString(source, "src/unwrap.fun"),
    );
    expect(result.typescript).toContain("Array.head");
    expect(result.typescript).toContain("Option.getOrElse");
    expect(result.typescript).toContain("Number.isLessThan");
    expect(result.typescript).toContain("Option.isSome");
  }, 60000);

  it("respects function-local shadowing of pipeline stage names and direct calls", async () => {
    const source = `
export f = (trim: (s: String) => String, s: String) =>
  s |> trim

export g = (map: (a: Number, b: Number) => Number, x: Number, y: Number) =>
  map(x, y)
`.trim();
    const result = await Effect.runPromise(
      compileString(source, "src/shadow.fun"),
    );
    expect(result.typescript).toMatch(/pipe\(\s*s,\s*trim\s*\)/);
    expect(result.typescript).toContain("map(x, y)");
    expect(result.typescript).not.toContain("Array.map(x, y)");
  }, 60000);

  it("scopes bindingCompanions per function/block instead of leaking across functions", async () => {
    const source = `
import { Option } from "effect"

export f1 = () =>
  x = [1, 2] |> Array.map((n) => n + 1)
  => x

export f2 = (x: Option.Option<Number>) =>
  x |> getOrElse(() => 0)
`.trim();
    const result = await Effect.runPromise(
      compileString(source, "src/scope-leak.fun"),
    );
    expect(result.typescript).toContain("Array.map");
    expect(result.typescript).toContain("Option.getOrElse");
  }, 60000);
});
