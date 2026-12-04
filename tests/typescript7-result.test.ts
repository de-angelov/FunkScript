import * as Effect from "effect/Effect";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import {
  typeCheckFiles,
  typeCheckSource,
  typeCheckVirtualFiles,
} from "../src/compiler/check.js";
import { typeCheckVirtualFiles7 } from "../src/compiler/typescript7-result.js";

it("adapts native checker results into the shared result contract", async () => {
  const file = "src/__ts7_result__/main.fun";
  const source = `import { Effect } from "effect"
schema User = { name: String, email: String }
export user: User = { name: "Ada" }
compute = () => 42
export task = Effect.succeed(compute())`;
  const files = { [file]: source };
  const old = await Effect.runPromise(
    typeCheckVirtualFiles(files, { compilerOptions: {} }),
  );
  const native = await Effect.runPromise(typeCheckVirtualFiles7(files));
  expect(native.success).toBe(false);
  expect(native.errorCount).toBe(old.errorCount);
  expect(native.warningCount).toBe(old.warningCount);
  for (const diagnostic of old.diagnostics) {
    const actual = native.diagnostics.find(
      (item) => item.code === diagnostic.code,
    );
    expect(actual).toMatchObject({
      file: diagnostic.file,
      line: diagnostic.line,
      column: diagnostic.column,
      category: diagnostic.category,
      code: diagnostic.code,
      diagnosticCode: diagnostic.diagnosticCode,
      message: diagnostic.message,
    });
    expect(actual?.frame).toContain(diagnostic.message);
    expect(native.formattedOutput).toContain(actual?.formatted);
  }
  expect(native.formattedOutput).toContain("Found 1 error and 1 warning.");
});

it("reports a clean native project without diagnostics", async () => {
  const result = await Effect.runPromise(
    typeCheckVirtualFiles7({ "valid.fun": "export value = 42" }),
  );
  expect(result).toEqual({
    success: true,
    diagnostics: [],
    errorCount: 0,
    warningCount: 0,
    formattedOutput: "",
  });
});

it("keeps parser diagnostic presentation consistent", async () => {
  const files = { "bad.fun": "export x = true && false" };
  const old = await Effect.runPromise(
    typeCheckVirtualFiles(files, { compilerOptions: {} }),
  );
  const native = await Effect.runPromise(typeCheckVirtualFiles7(files));
  expect(native.diagnostics[0]).toMatchObject({
    code: old.diagnostics[0].code,
    diagnosticCode: old.diagnostics[0].diagnosticCode,
    message: old.diagnostics[0].message,
    formatted: old.diagnostics[0].formatted,
  });
});

it("checks relative file paths from the requested project root", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "funkscript-ts7-result-"));
  try {
    await writeFile(
      path.join(cwd, "source.fun"),
      'export value: Number = "wrong"',
    );
    const result = await Effect.runPromise(
      typeCheckFiles(["source.fun"], { cwd }),
    );
    expect(result.success).toBe(false);
    expect(result.diagnostics[0]).toMatchObject({
      file: "source.fun",
      code: 2322,
    });
    await expect(
      Effect.runPromise(typeCheckFiles(["missing.fun"], { cwd })),
    ).rejects.toThrow("Failed to read file 'missing.fun'");
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

it("preserves the default for side-effect imports and honors the project setting", async () => {
  const cwd = await mkdtemp(
    path.join(tmpdir(), "funkscript-ts7-side-effects-"),
  );
  const source = 'ts { import "./styles.css"; }\nexport value = 42';
  try {
    const unchecked = await Effect.runPromise(
      typeCheckSource(source, "source.fun", { cwd }),
    );
    expect(unchecked.success).toBe(true);

    await writeFile(
      path.join(cwd, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: { noUncheckedSideEffectImports: true },
      }),
    );
    const checked = await Effect.runPromise(
      typeCheckSource(source, "source.fun", { cwd }),
    );
    expect(checked.diagnostics).toEqual([
      expect.objectContaining({ code: 2882, file: "source.fun" }),
    ]);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
