import { describe, expect, it } from "vitest";
import { validateSyntax } from "../src/lsp/validation.js";
import {
  assertFormattingIdempotent,
  compileAndRun,
  typeCheck,
} from "./helpers/index.js";

const loops = `export tailrec count = (n: Number, total: Number): Number =>
  match
    | n <= 0 => total
    | _ => count(n - 1, total + 1)

export tailrec fib = (n: Number, a: Number, b: Number): Number =>
  match
    | n <= 0 => a
    | _ => fib(n - 1, b, a + b)

export tailrec repeat<T> = (n: Number, value: T): T =>
  next = n - 1
  => match
    | n <= 0 => value
    | _ => repeat(next, value)

export tailrec mixed = (n: Number): Number =>
  match
    | n > 0 => mixed(n - 1)
    | _ => match n
      | 0 => 10
      | _ => 20

export tailrec countdown = (n: Number): Number =>
  match n
    | 0 => 42
    | value when value > 0 => countdown(value - 1)
    | _ => 0`;

describe("tailrec", () => {
  it("runs a million iterations, preserves argument order and handles guarded pattern callbacks", async () => {
    const source = assertFormattingIdempotent(loops);
    expect(source).toContain("export tailrec count");
    const { exports, typescript } = await compileAndRun(source);
    expect(typescript).toContain("while (true)");
    expect(typescript).not.toMatch(/\b(?:count|countdown|repeat|fib)\(/);
    expect(exports.count(1000000, 0)).toBe(1000000);
    expect(exports.fib(10, 0, 1)).toBe(55);
    expect(exports.repeat(10000, "ok")).toBe("ok");
    expect(exports.mixed(50000)).toBe(10);
    expect(exports.countdown(30000)).toBe(42);
    expect(exports.countdown(-1)).toBe(0);
  });
  it("evaluates new arguments exactly once from left to right", async () => {
    const { exports } =
      await compileAndRun(`export tailrec swap = (n: Number, a: Number, b: Number, record: (x: Number) => Number): Number =>
  match
    | n <= 0 => a
    | _ => swap(n - 1, record(b), record(a), record)`);
    const seen: number[] = [];
    expect(
      exports.swap(2, 1, 2, (x: number) => {
        seen.push(x);
        return x;
      }),
    ).toBe(1);
    expect(seen).toEqual([2, 1, 1, 2]);
  });
  it("supports early returns when the existing policy enables them", async () => {
    const { exports } = await compileAndRun(
      `export tailrec early = (n: Number): Number =>
  when (n > 0) => early(n - 1)
  => n`,
      { compileOptions: { allowEarlyReturns: true } },
    );
    expect(exports.early(50000)).toBe(0);
  });
  it("type-checks the loop, generic tuple and guarded match", async () => {
    expect((await typeCheck(loops)).diagnostics).toEqual([]);
  }, 60000);
  it("applies the nesting limit to returned matches in a tailrec function", async () => {
    const checked = await typeCheck(loops, "tailrec-depth.fun", {
      maxMatchDepth: 1,
    });
    expect(checked.diagnostics).toEqual([
      expect.objectContaining({ diagnosticCode: "FS_NESTED_MATCH" }),
    ]);
  });
  it("preserves closures and nested conditions in a local function", async () => {
    const source = `export run = (start: Number): Number =>
  tailrec loop = (n: Number, saved: () => Number): Number =>
    match
      | n <= 0 => saved()
      | _ => match
        | n #= start => loop(n - 1, () => n)
        | _ => loop(n - 1, saved)
  => loop(start, () => 0)`;
    const { exports } = await compileAndRun(assertFormattingIdempotent(source));
    expect(exports.run(10000)).toBe(10000);
  });
  it.each([
    "tailrec bad = 1",
    "tailrec bad = (n: Number): Effect<Number> => bad(n)",
    "tailrec bad = (n: Number) => ts { bad(n) }",
    "tailrec bad = (n: Number) => n",
    "tailrec bad = (n: Number) => 1 + bad(n - 1)",
    "tailrec bad = (n: Number) => bad(bad(n))",
    "tailrec bad = (n: Number) => bad(n) |> increment",
    "tailrec bad = (n: Number) => () => bad(n)",
    "tailrec bad = (n: Number) => bad()",
    "tailrec bad = (n: Number) =>\n  alias = bad\n  => alias(n)",
    "tailrec bad = (n: Number) =>\n  match\n    | bad(n) => 0\n    | _ => bad(n - 1)",
    "tailrec bad = (bad: Number) => bad(1)",
    "tailrec bad = (n: Number) => effect { => bad(n) }",
  ])("rejects %s", (source: string) => {
    const { diagnostics } = validateSyntax(source, "file:///test.fun");
    expect(diagnostics[0]?.code, String(diagnostics[0]?.message ?? "")).toBe(
      "FS_NON_TAIL_RECURSION",
    );
  });
  it("reports the nested self-reference at its source position", async () => {
    const { diagnostics } = await typeCheck(
      "tailrec bad = (n: Number) => 1 + bad(n - 1)",
    );
    expect(diagnostics[0]).toMatchObject({
      diagnosticCode: "FS_NON_TAIL_RECURSION",
      line: 1,
      column: 34,
    });
  });
  it("leaves ordinary recursion intact", async () => {
    const { exports } =
      await compileAndRun(`export fact = (n: Number): Number =>
  match
    | n <= 1 => 1
    | _ => n * fact(n - 1)`);
    expect(exports.fact(5)).toBe(120);
  });
});
