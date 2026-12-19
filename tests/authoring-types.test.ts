import { toLspDiagnostic } from "../src/lsp/diagnostic-presentation.js";
import { expect, it } from "vitest";
import { typeCheck } from "./helpers/index.js";

it("checks explicit interop types and only the error channel of an Effect", async () => {
  const result = await typeCheck(
    `export read = (v: JSOptional<String>) => v
export fail = (eff: Effect<String, Unknown>) => eff
export ok = (eff: Effect<Unknown, Never>) => eff
export mixed = (eff: Effect<String, (String | Never)>) => eff
export other = (v: JSNullish<Number>) => v`,
    "types.fun",
    { ruleSettings: { preferOption: "warning", requireTypedErrors: "error" } },
  );
  const warning = result.diagnostics.find(
    (d) => d.diagnosticCode === "FS_PREFER_OPTION",
  )!;
  expect(toLspDiagnostic(warning, "")).toMatchObject({
    severity: 2,
    code: "FS_PREFER_OPTION",
    data: {
      funCode: "FUN_WARNING",
      suggestedAction: expect.stringContaining("Option<T>"),
    },
  });
  expect(
    result.diagnostics
      .filter((d) => d.diagnosticCode === "FS_PREFER_OPTION")
      .map((d) => [d.line, d.category]),
  ).toEqual([
    [1, "warning"],
    [5, "warning"],
  ]);
  expect(
    result.diagnostics
      .filter((d) => d.diagnosticCode === "FS_REQUIRE_TYPED_ERRORS")
      .map((d) => [d.line, d.category]),
  ).toEqual([
    [2, "error"],
    [4, "error"],
  ]);
});
it("routes literal failures through the selected severity without duplicate diagnostics", async () => {
  const source = 'export failed = Effect.fail("oops")';
  for (const [ruleSettings, expected] of [
    [{}, ["FS_UNTYPED_ERROR"]],
    [{ requireTypedErrors: "error" }, ["FS_REQUIRE_TYPED_ERRORS"]],
    [{ requireTypedErrors: "off" }, []],
  ] as const) {
    const result = await typeCheck(source, "fail.fun", { ruleSettings });
    expect(
      result.diagnostics
        .map((d) => d.diagnosticCode)
        .filter(
          (code) =>
            code === "FS_REQUIRE_TYPED_ERRORS" || code === "FS_UNTYPED_ERROR",
        ),
    ).toEqual(expected);
  }
});
