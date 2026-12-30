import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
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
    "schema Service = { run: (values: Map<String, Number>) => Effect<String, String> }\nexport decode = (input: Unknown) => ServiceDecodeChecked(input)",
  ],
])("preserves actionable %s errors", async (code, source) => {
  const file = "src/__ts7_contracts__/contract.fun";
  const inputs = { [file]: source };
  const native = await checkTypeScript7(inputs);
  expect(native.find((item) => item.presentation.code === code)).toMatchObject({
    file,
    line: 2,
    presentation: {
      code,
      diagnosticCode: `FS_${code}`,
      explanation: expect.stringContaining("decoder"),
    },
  });
});

it("does not report contract decoder errors for locally defined functions", async () => {
  const file = "src/__ts7_contracts__/shadow.fun";
  const source =
    'schema Props = { label: Option<String>, onChange: Option<(value: String) => Void> }\nexport read = (PropsFromUnknown: (value: String) => String) => PropsFromUnknown("ok")';
  expect(await checkTypeScript7({ [file]: source })).toEqual([]);
});

it("presents every diagnostic in the catalog", async () => {
  const directory = "tests/fixtures/diagnostic-catalog";
  const cases: {
    source: string;
    code: string;
    line: number;
    column: number;
    message: string;
    help?: string;
    hintKind?: string;
  }[] = JSON.parse(await readFile(`${directory}/catalog.json`, "utf8"));
  const inputs = Object.fromEntries(
    await Promise.all(
      cases.map(async ({ source }) => {
        const file = `${directory}/${source}`;
        return [file, await readFile(file, "utf8")] as const;
      }),
    ),
  );
  const diagnostics = await checkTypeScript7(inputs);
  for (const { source, code, line, column, message, help, hintKind } of cases) {
    const file = `${directory}/${source}`;
    const actual = diagnostics.find(
      (item) => item.file === file && item.presentation.diagnosticCode === code,
    );
    expect(actual, source).toMatchObject({
      line,
      column,
      presentation: {
        message: expect.stringContaining(message),
        ...(help ? { suggestedAction: expect.stringContaining(help) } : {}),
      },
    });
    if (hintKind)
      expect(actual?.presentation.repairHints[0]?.kind).toBe(hintKind);
  }
}, 30000);

it("keeps imported error names readable in Effect diagnostics", async () => {
  const files = {
    "src/__ts7_errors__/errors.fun": "export error Boom = { message: String }",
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
export error Boom = { message: String }
export failWithBoom = (): Effect<String, Boom, Never> => Effect.fail(Boom({ message: "failure" }))
export operation = (): Effect<Number, Never, Never> => failWithBoom()`;
  const diagnostics = await checkTypeScript7({ [file]: source });
  expect(diagnostics).toHaveLength(1);
  expect(diagnostics[0]!.presentation.diagnosticCode).toBe("TS2322");
  expect(diagnostics[0]!.presentation.message).toContain("not assignable");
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
