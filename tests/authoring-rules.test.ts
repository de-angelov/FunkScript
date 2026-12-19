import { expect, it } from "vitest";
import { typeCheck } from "./helpers/index.js";

it("requires return annotations for exported functions in strict mode", async () => {
  const source = `export inferred = (a: Number) => a
export annotated = (): Number => 1
export contextual: () => Number = () => 2
export default () => 3`;
  const result = await typeCheck(source, "explicit.fun", {
    ruleSettings: { strict: true },
  });
  expect(
    result.diagnostics.filter(
      ({ diagnosticCode }) => diagnosticCode === "FS_REQUIRE_EXPLICIT_EXPORTS",
    ),
  ).toEqual([
    expect.objectContaining({ line: 1, category: "warning" }),
    expect.objectContaining({ line: 4, category: "warning" }),
  ]);
  expect(result.success).toBe(true);
});

it("restricts wildcard arms on value matches while permitting subjectless defaults and nested wildcards", async () => {
  const source = `export optionValue = (value: Option<Number>): Number =>
  match value
    | Some(_) => 1
    | _ => 0
export sign = (n: Number): Number =>
  match
    | n > 0 => 1
    | _ => 0`;
  const result = await typeCheck(source, "wildcards.fun", {
    ruleSettings: { noWildcardMatch: "error" },
  });
  expect(
    result.diagnostics.filter(
      ({ diagnosticCode }) => diagnosticCode === "FS_NO_WILDCARD_MATCH",
    ),
  ).toEqual([expect.objectContaining({ line: 4, category: "error" })]);
  expect(result.success).toBe(false);
});

it("requires tailrec for direct recursion and ignores shadowed or nested references", async () => {
  const source = `export sum = (n: Number): Number =>
  match
    | n <= 0 => 0
    | _ => n + sum(n - 1)
export tailrec steps = (n: Number): Number =>
  match
    | n <= 0 => 0
    | _ => steps(n - 1)
export shadow = (shadow: (n: Number) => Number): Number => shadow(1)
export captured = (n: Number): Number =>
  call = (): Number => captured(n)
  => call()`;
  const result = await typeCheck(source, "recursion.fun", {
    ruleSettings: { requireTailrec: "warning" },
  });
  expect(
    result.diagnostics.filter(
      ({ diagnosticCode }) => diagnosticCode === "FS_REQUIRE_TAILREC",
    ),
  ).toEqual([expect.objectContaining({ line: 1, category: "warning" })]);
});

it("reports global console references while allowing shadowed names and Effect Console", async () => {
  const source = `import { Console } from "effect"
export native = () => console.log("native")
export explicit = () => globalThis.console.log("global")
export shadow = (console: { log: (msg: String) => Number }): Number => console.log("local")
export effectLog = () => Console.log("effect")`;
  const result = await typeCheck(source, "console.fun", {
    ruleSettings: { noConsole: "warning" },
  });
  expect(
    result.diagnostics.filter(
      ({ diagnosticCode }) => diagnosticCode === "FS_NO_CONSOLE",
    ),
  ).toEqual([
    expect.objectContaining({ line: 2, category: "warning" }),
    expect.objectContaining({ line: 3, category: "warning" }),
  ]);
});

it("counts function lines, parameters, and stages of complete pipelines", async () => {
  const source = `bump = (n: Number): Number => n + 1
export run = (a: Number, b: Number): Number =>
  first = a + b
  => first |> bump |> bump |> bump`;
  const result = await typeCheck(source, "limits.fun", {
    ruleSettings: {
      maxFunctionLength: 2,
      maxParameters: { limit: 1, severity: "error" },
      maxPipelineLength: 1,
    },
  });
  expect(
    result.diagnostics
      .filter(({ diagnosticCode }) => diagnosticCode?.startsWith("FS_MAX_"))
      .map(({ diagnosticCode, category, line, message }) => [
        diagnosticCode,
        category,
        line,
        message,
      ]),
  ).toEqual([
    [
      "FS_MAX_FUNCTION_LENGTH",
      "warning",
      2,
      expect.stringContaining("3 lines"),
    ],
    ["FS_MAX_PARAMETERS", "error", 2, expect.stringContaining("2 parameters")],
    [
      "FS_MAX_PIPELINE_LENGTH",
      "warning",
      4,
      expect.stringContaining("3 stages"),
    ],
  ]);
});

it("finds unused locals and destructured names without treating member keys or self-references as reads", async () => {
  const source = `member = 1
raw = 2
_intentional = 3
{ a, b } = { a: 4, b: 5 }
recursive = (n: Number): Number => recursive(n - 1)
shadowed = 6
export result = (shadowed: Number) =>
  local = shadowed
  => { a, k: { member: 0 }.member }
ts { const fromTs = raw; }`;
  const result = await typeCheck(source, "unused.fun", {
    ruleSettings: { noUnusedBindings: "warning" },
  });
  const unused = result.diagnostics
    .filter(({ diagnosticCode }) => diagnosticCode === "FS_NO_UNUSED_BINDINGS")
    .map(({ line }) => line)
    .sort((a, b) => a - b);
  expect(unused).toEqual([1, 4, 5, 6, 8]);
});
