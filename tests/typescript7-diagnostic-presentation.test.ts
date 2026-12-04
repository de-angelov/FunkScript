import * as Effect from "effect/Effect";
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { typeCheckVirtualFiles } from "../src/compiler/check.js";
import { checkTypeScript7 } from "../src/compiler/typescript7-check.js";

it("accepts every corrected program in the diagnostic catalog", async () => {
  const directory = "tests/fixtures/diagnostic-catalog";
  const cases: { fixed: string }[] = JSON.parse(
    await readFile(`${directory}/catalog.json`, "utf8"),
  );
  const inputs = Object.fromEntries(
    await Promise.all(
      cases.map(async ({ fixed }) => {
        const file = `${directory}/${fixed}`;
        return [file, await readFile(file, "utf8")] as const;
      }),
    ),
  );
  expect(await checkTypeScript7(inputs)).toEqual([]);
}, 30000);

it.each([
  [
    "CONTRACT_DECODER",
    "schema Props = { label: Option<String>, onChange: Option<(value: String) => Void> }\nexport decode = (value: Unknown) => PropsFromUnknown(value)",
  ],
  [
    "CHECKED_DECODER_UNSUPPORTED",
    "schema Service = { run: Option<(value: String) => Effect<String, String>> }\nexport decode = (input: Unknown) => ServiceDecodeChecked(input)",
  ],
])("preserves actionable %s errors", async (code, source) => {
  const file = "src/__ts7_contracts__/contract.fun";
  const inputs = { [file]: source };
  const previous = await Effect.runPromise(
    typeCheckVirtualFiles(inputs, { compilerOptions: {} }),
  );
  const native = await checkTypeScript7(inputs);
  const old = previous.diagnostics.find((item) => item.code === code);
  const next = native.find((item) => item.presentation.code === code);
  expect(old).toBeDefined();
  expect(next).toBeDefined();
  expect(next).toMatchObject({ file, line: old!.line, column: old!.column });
  expect(next!.presentation).toMatchObject({
    code: old!.code,
    diagnosticCode: old!.diagnosticCode,
    message: old!.message,
    explanation: old!.explanation,
  });
});

it("does not report contract decoder errors for locally defined functions", async () => {
  const file = "src/__ts7_contracts__/shadow.fun";
  const source =
    'schema Props = { label: Option<String>, onChange: Option<(value: String) => Void> }\nexport read = (PropsFromUnknown: (value: String) => String) => PropsFromUnknown("ok")';
  expect(await checkTypeScript7({ [file]: source })).toEqual([]);
});

it.each(["boolean-operator", "boolean-or", "boolean-not"])(
  "preserves FunkScript parser diagnostics for %s",
  async (fixture) => {
    const file = `tests/fixtures/diagnostic-catalog/${fixture}.fun`;
    const source = await readFile(file, "utf8");
    const previous = await Effect.runPromise(
      typeCheckVirtualFiles({ [file]: source }, { compilerOptions: {} }),
    );
    const next = await checkTypeScript7({ [file]: source });
    expect(next).toHaveLength(1);
    expect(previous.diagnostics).toHaveLength(1);
    const old = previous.diagnostics[0];
    expect(next[0]).toMatchObject({
      file,
      line: old.line,
      column: old.column,
      code: old.code,
      message: old.message,
    });
    expect(next[0].presentation).toMatchObject({
      diagnosticCode: old.diagnosticCode,
      explanation: old.explanation,
      suggestedAction: old.suggestedAction,
    });
    expect(next[0].presentation.repairHints[0].kind).toBe(
      "replace-banned-syntax",
    );
  },
);

it.each([
  ["missing-record-field", "TS2741"],
  ["missing-match-arm", "FS_NON_EXHAUSTIVE_MATCH"],
  ["missing-boolean-arm", "FS_NON_EXHAUSTIVE_MATCH"],
  ["unhandled-effect-error", "FS_UNHANDLED_ERROR"],
  ["missing-record-fields", "TS2739"],
  ["nested-effect-error", "FS_UNHANDLED_ERROR"],
  ["missing-several-arms", "FS_NON_EXHAUSTIVE_MATCH"],
])("preserves diagnostic presentation for %s", async (fixture, code) => {
  const file = `tests/fixtures/diagnostic-catalog/${fixture}.fun`;
  const source = await readFile(file, "utf8");
  const inputs = { [file]: source };
  const previous = await Effect.runPromise(
    typeCheckVirtualFiles(inputs, { compilerOptions: {} }),
  );
  const next = await checkTypeScript7(inputs);
  const expected = previous.diagnostics.find(
    (item) => item.diagnosticCode === code,
  );
  const actual = next.find((item) => item.presentation.diagnosticCode === code);
  expect(expected).toBeDefined();
  expect(actual).toBeDefined();
  expect(actual!.presentation).toMatchObject({
    code: expected!.code,
    diagnosticCode: expected!.diagnosticCode,
    message: expected!.message,
    explanation: expected!.explanation,
    suggestedAction: expected!.suggestedAction,
  });
  expect(actual).toMatchObject({
    line: expected!.line,
    column: expected!.column,
  });
  if (code === "FS_NON_EXHAUSTIVE_MATCH") {
    expect(actual!.presentation.funCode).toBe("FUN_NON_EXHAUSTIVE_MATCH");
    expect(actual!.presentation.repairHints[0].kind).toBe("add-match-arms");
    expect(actual!.presentation.repairHints[0].edits).not.toHaveLength(0);
  }
});

it("keeps imported error names readable in Effect diagnostics", async () => {
  const files = {
    "src/__ts7_errors__/errors.fun": "export error Boom(message: String)",
    "src/__ts7_errors__/use.fun": `import { Effect } from "effect"
import { Boom as Failure } from "./errors.fun"
export failWithBoom = () => Effect.fail(Failure({ message: "failure" }))
export operation = (): Effect<Number, Never, Never> => failWithBoom()`,
  };
  const diagnostics = await checkTypeScript7(files);
  const error = diagnostics.find(
    (item) => item.presentation.diagnosticCode === "FS_UNHANDLED_ERROR",
  );
  expect(error?.presentation.message).toBe(
    "Effect error channel mismatch: expected never, got Boom.",
  );
});

it("keeps the original type error if success and error channels both differ", async () => {
  const file = "src/__ts7_errors__/mixed.fun";
  const source = `import { Effect } from "effect"
export error Boom(message: String)
export failWithBoom = (): Effect<String, Boom, Never> => Effect.fail(Boom({ message: "failure" }))
export operation = (): Effect<Number, Never, Never> => failWithBoom()`;
  const diagnostics = await checkTypeScript7({ [file]: source });
  expect(diagnostics).toHaveLength(1);
  expect(diagnostics[0].presentation.diagnosticCode).toBe("TS2322");
  expect(diagnostics[0].presentation.message).toContain("not assignable");
});

it("does not rewrite unrelated generated $Class names as FunkScript errors", async () => {
  const file = "src/__ts7_errors__/external.fun";
  const source = `import { Effect } from "effect"
ts { class External$Class extends Error {} }
export fail = (): Effect<Number, Never, Never> => Effect.fail(ts { new External$Class() })`;
  const diagnostics = await checkTypeScript7({ [file]: source });
  const failure = diagnostics.find(
    (item) => item.presentation.diagnosticCode === "FS_UNHANDLED_ERROR",
  );
  expect(failure?.presentation.message).toContain("External$Class");
});
