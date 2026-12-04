import * as Effect from "effect/Effect";
import { mkdir, mkdtemp, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import {
  typeCheckFiles,
  typeCheckSource,
  createTypeCheckCache,
  typeCheckVirtualFiles,
} from "../src/compiler/check.js";
import { TypeScript7CheckSession } from "../src/compiler/typescript7-check-session.js";

it("updates the editor snapshot and rebuilds when a declaration changes, appears, or disappears", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "funkscript-ts7-editor-"));
  const session = new TypeScript7CheckSession(cwd, true);
  const cache = createTypeCheckCache();
  const declaration = path.join(cwd, "dep.d.ts");
  let reused: boolean | undefined;
  const check = (value: number) =>
    Effect.runPromise(
      typeCheckSource(
        `import { accept } from "./dep.js"\nexport result = accept(${value})`,
        "source.fun",
        {
          cwd,
          cache,
          typeScriptSession: session,
          onTypeScriptTiming: (timing) => {
            reused = timing.reusedSnapshot;
          },
        },
      ),
    );
  try {
    expect((await check(1)).diagnostics.map(({ code }) => code)).toContain(
      2307,
    );
    expect(reused).toBe(false);
    await writeFile(
      declaration,
      "export function accept(value: number): number;",
    );
    expect((await check(1)).success).toBe(true);
    expect(reused).toBe(false);
    expect((await check(2)).success).toBe(true);
    expect(reused).toBe(true);

    const { atime, mtime } = await stat(declaration);
    await writeFile(
      declaration,
      "export function accept(value: string): string;",
    );
    await utimes(declaration, atime, mtime);
    expect((await check(2)).diagnostics.map(({ code }) => code)).toContain(
      2345,
    );
    expect(reused).toBe(false);
    await rm(declaration);
    expect((await check(2)).diagnostics.map(({ code }) => code)).toContain(
      2307,
    );
    expect(reused).toBe(false);
  } finally {
    session.close();
    await rm(cwd, { recursive: true, force: true });
  }
}, 60000);

it("reloads extended TypeScript configuration before updating an editor snapshot", async () => {
  const cwd = await mkdtemp(
    path.join(tmpdir(), "funkscript-ts7-editor-config-"),
  );
  const session = new TypeScript7CheckSession(cwd, false);
  const cache = createTypeCheckCache();
  const source = 'ts { import "./styles.css"; }\nexport value = 42';
  const config = path.join(cwd, "base.json");
  const check = () =>
    Effect.runPromise(
      typeCheckSource(source, "source.fun", {
        cwd,
        cache,
        typeScriptSession: session,
      }),
    );
  try {
    await writeFile(
      path.join(cwd, "tsconfig.json"),
      '{"extends": "./base.json"}',
    );
    await writeFile(
      config,
      '{"compilerOptions": {"noUncheckedSideEffectImports": false}}',
    );
    expect((await check()).success).toBe(true);
    await writeFile(
      config,
      '{"compilerOptions": {"noUncheckedSideEffectImports": true}}',
    );
    expect((await check()).diagnostics.map(({ code }) => code)).toContain(2882);
  } finally {
    session.close();
    await rm(cwd, { recursive: true, force: true });
  }
}, 60000);

it("adapts native checker results into the shared result contract", async () => {
  const file = "src/__ts7_result__/main.fun";
  const source = `import { Effect } from "effect"
schema User = { name: String, email: String }
export user: User = { name: "Ada" }
compute = () => 42
export task = Effect.succeed(compute())`;
  const files = { [file]: source };
  const result = await Effect.runPromise(typeCheckVirtualFiles(files));
  expect(result).toMatchObject({
    success: false,
    errorCount: 1,
    warningCount: 1,
    diagnostics: [
      expect.objectContaining({
        file,
        line: 3,
        category: "error",
        diagnosticCode: "TS2741",
        frame: expect.stringContaining("missing the required field 'email'"),
      }),
      expect.objectContaining({
        file,
        line: 5,
        category: "warning",
        code: "EAGER_SUCCEED",
      }),
    ],
    formattedOutput: expect.stringContaining("Found 1 error and 1 warning."),
  });
});

it("reports a clean native project without diagnostics", async () => {
  const result = await Effect.runPromise(
    typeCheckVirtualFiles({ "valid.fun": "export value = 42" }),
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
  const result = await Effect.runPromise(typeCheckVirtualFiles(files));
  expect(result.diagnostics).toEqual([
    expect.objectContaining({
      diagnosticCode: "FS_SYNTAX",
      message: expect.stringContaining("logical AND is 'and'"),
      formatted: expect.stringContaining("Replace '&&' with 'and'"),
    }),
  ]);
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

it("uses explicit compiler options for cached checks in the requested project", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "funkscript-ts7-options-"));
  const cache = createTypeCheckCache();
  try {
    await mkdir(path.join(cwd, "types", "local"), { recursive: true });
    await writeFile(
      path.join(cwd, "types", "local", "index.d.ts"),
      "declare const localValue: number;",
    );
    await writeFile(
      path.join(cwd, "values.d.ts"),
      "export const offset: number;",
    );
    const source =
      'import { offset } from "@app/values"\nexport imported: Number = offset\nexport value: Number = localValue';
    const compilerOptions = {
      typeRoots: ["./types"],
      types: ["local"],
      paths: { "@app/*": ["./*.d.ts"] },
    };
    const accepted = await Effect.runPromise(
      typeCheckSource(source, "source.fun", { cwd, cache, compilerOptions }),
    );
    expect(accepted.success, accepted.formattedOutput).toBe(true);
    const rejected = await Effect.runPromise(
      typeCheckSource(source, "source.fun", {
        cwd,
        cache,
        compilerOptions: { ...compilerOptions, types: [] },
      }),
    );
    expect(rejected.diagnostics).toEqual([
      expect.objectContaining({
        code: 2304,
        message: expect.stringContaining("localValue"),
      }),
    ]);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
