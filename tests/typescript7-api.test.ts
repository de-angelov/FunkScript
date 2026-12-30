import * as Effect from "effect/Effect";
import { TraceMap } from "@jridgewell/trace-mapping";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { API, ModuleKind, ModuleResolutionKind } from "typescript71/sync";
import { createFileSystemLayer } from "typescript71/fs";
import { expect, it } from "vitest";
import { compileString } from "../src/compiler.js";
import { mapGeneratedDiagnosticLocation } from "../src/compiler/diagnostics.js";
import { resolveVirtualFunModule } from "../src/compiler/modules/resolution.js";
import { TypeScript7Context } from "../src/compiler/typescript7-context.js";
import { checkTypeScript7 } from "../src/compiler/typescript7-check.js";

it("preserves TypeScript 7 diagnostic chains and maps missing matches", async () => {
  const file = "tests/fixtures/diagnostic-catalog/missing-match-arm.fun";
  const fixed = "tests/fixtures/diagnostic-catalog/missing-match-arm.fixed.fun";
  const files = { [file]: await readFile(file, "utf8") };
  const native = await checkTypeScript7(files);
  const next = native.find((diagnostic) => diagnostic.code === 2349);
  expect(next).toMatchObject({ file, line: 7, column: 3 });
  expect(next!.message).toContain("NonExhaustiveError");
  expect(next!.message).toContain("Overnight");
  expect(
    await checkTypeScript7({ [fixed]: await readFile(fixed, "utf8") }),
  ).toEqual([]);
});

it("maps the location of a missing record field", async () => {
  const file = "tests/fixtures/diagnostic-catalog/missing-record-field.fun";
  const fixedFile =
    "tests/fixtures/diagnostic-catalog/missing-record-field.fixed.fun";
  const files = { [file]: await readFile(file, "utf8") };
  const native = await checkTypeScript7(files);
  const next = native.find((diagnostic) => diagnostic.code === 2741);
  expect(next).toMatchObject({ file, line: 2, column: 8 });
  expect(
    await checkTypeScript7({ [fixedFile]: await readFile(fixedFile, "utf8") }),
  ).toEqual([]);
});

it("maps native TypeScript diagnostics from a real multi-file FunkScript project", async () => {
  const files = {
    "src/__ts7_parity__/values.fun": "export value: Number = 42",
    "src/__ts7_parity__/main.fun":
      'import { value } from "./values.fun"\nexport result: String = value',
  };
  const native = await checkTypeScript7(files);
  expect(native).toHaveLength(1);
  expect(native[0]).toMatchObject({
    file: "src/__ts7_parity__/main.fun",
    line: 2,
    column: 8,
    code: 2322,
  });
  const fixed = {
    ...files,
    "src/__ts7_parity__/main.fun": files["src/__ts7_parity__/main.fun"].replace(
      "String",
      "Number",
    ),
  };
  expect(await checkTypeScript7(fixed)).toEqual([]);
});

it("keeps real TypeScript imports ahead of virtual FunkScript imports", () => {
  const root = mkdtempSync(path.join(tmpdir(), "funkscript-ts7-"));
  const main = path.join(root, "main.fun.ts");
  const virtual = path.join(root, "value.fun.ts");
  writeFileSync(
    path.join(root, "value.ts"),
    'export const value: string = "real";',
  );
  const context = new TypeScript7Context({ cwd: root });
  try {
    const program = context.update(
      new Map([
        [
          main,
          'import { value } from "./value.js"; export const result: string = value;',
        ],
        [virtual, "export const value: number = 1;"],
      ]),
    );
    expect(program.getSemanticDiagnostics(main)).toEqual([]);
  } finally {
    context.close();
    rmSync(root, { recursive: true, force: true });
  }
});

it("keeps import and require resolutions separate within one snapshot", () => {
  const root = mkdtempSync(path.join(tmpdir(), "funkscript-ts7-modes-"));
  const packageDir = path.join(root, "node_modules", "mode-fixture");
  const main = path.join(root, "main.fun.ts");
  mkdirSync(packageDir, { recursive: true });
  writeFileSync(
    path.join(packageDir, "package.json"),
    JSON.stringify({
      name: "mode-fixture",
      exports: { import: "./esm.d.mts", require: "./cjs.d.cts" },
    }),
  );
  writeFileSync(
    path.join(packageDir, "esm.d.mts"),
    'export type Value = "esm";',
  );
  writeFileSync(
    path.join(packageDir, "cjs.d.cts"),
    'export type Value = "cjs";',
  );

  const context = new TypeScript7Context({ cwd: root });
  try {
    const program = context.update(
      new Map([
        [
          main,
          `import type { Value as Esm } from "mode-fixture" with { "resolution-mode": "import" };
import type { Value as Cjs } from "mode-fixture" with { "resolution-mode": "require" };
export const esm: Esm = "esm";
export const cjs: Cjs = "cjs";`,
        ],
      ]),
    );
    expect(program.getSemanticDiagnostics(main)).toEqual([]);
  } finally {
    context.close();
    rmSync(root, { recursive: true, force: true });
  }
});

it("uses the requested project tsconfig and supports explicit compiler overrides", () => {
  const cwd = mkdtempSync(path.join(process.cwd(), ".tmp-ts7-config-"));
  const file = path.join(cwd, "main.fun.ts");
  writeFileSync(
    path.join(cwd, "tsconfig.json"),
    '{ "compilerOptions": { "strict": false } }',
  );
  try {
    const relaxed = new TypeScript7Context({ cwd });
    try {
      const program = relaxed.update(
        new Map([[file, "export const value: number = null;"]]),
      );
      expect(program.getSemanticDiagnostics(file)).toEqual([]);
    } finally {
      relaxed.close();
    }
    const strict = new TypeScript7Context({
      cwd,
      compilerOptions: { strict: true },
    });
    try {
      const program = strict.update(
        new Map([[file, "export const value: number = null;"]]),
      );
      expect(
        program
          .getSemanticDiagnostics(file)
          .map((diagnostic) => diagnostic.code),
      ).toContain(2322);
    } finally {
      strict.close();
    }
    const isolated = new TypeScript7Context({ cwd, useProjectConfig: false });
    try {
      const program = isolated.update(
        new Map([[file, "export const value: number = null;"]]),
      );
      expect(
        program
          .getSemanticDiagnostics(file)
          .map((diagnostic) => diagnostic.code),
      ).toContain(2322);
    } finally {
      isolated.close();
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

it("resolves path aliases from the requested project's tsconfig", () => {
  const cwd = mkdtempSync(path.join(process.cwd(), ".tmp-ts7-paths-"));
  const file = path.join(cwd, "main.fun.ts");
  mkdirSync(path.join(cwd, "lib"));
  writeFileSync(
    path.join(cwd, "lib", "value.ts"),
    "export const value: number = 42;",
  );
  writeFileSync(
    path.join(cwd, "tsconfig.json"),
    '{ "compilerOptions": { "paths": { "@lib/*": ["./lib/*"] } } }',
  );
  const context = new TypeScript7Context({ cwd });
  try {
    const program = context.update(
      new Map([
        [
          file,
          'import { value } from "@lib/value.js"; export const result: number = value;',
        ],
      ]),
    );
    expect(program.getSemanticDiagnostics(file)).toEqual([]);
  } finally {
    context.close();
    rmSync(cwd, { recursive: true, force: true });
  }
});

it("resolves virtual directory indexes in an existing directory", () => {
  const root = mkdtempSync(path.join(tmpdir(), "funkscript-ts7-"));
  const main = path.join(root, "main.fun.ts");
  const index = path.join(root, "nested", "index.fun.ts");
  mkdirSync(path.dirname(index));
  const context = new TypeScript7Context({ cwd: root });
  try {
    const program = context.update(
      new Map([
        [
          main,
          'import { value } from "./nested"; export const result: number = value;',
        ],
        [index, "export const value: number = 1;"],
      ]),
    );
    expect(program.getSemanticDiagnostics(main)).toEqual([]);
  } finally {
    context.close();
    rmSync(root, { recursive: true, force: true });
  }
});

it("updates and closes a TypeScript 7 virtual project", () => {
  const root = path.resolve("__typescript7_context_project__");
  const main = path.join(root, "main.ts");
  const values = path.join(root, "values.fun.ts");
  const source =
    'import { value } from "./values.js"; export const result: string = value;';
  const context = new TypeScript7Context({
    compilerOptions: { rootDir: undefined },
  });
  try {
    const invalid = context.update(
      new Map([
        [main, source],
        [values, "export const value: number = 1;"],
      ]),
    );
    expect(
      invalid.getSemanticDiagnostics(main).map((error) => error.code),
    ).toEqual([2322]);
    const valid = context.update(
      new Map([
        [main, source],
        [values, 'export const value: string = "ok";'],
      ]),
    );
    expect(valid.id).toEqual(invalid.id);
    expect(valid.getSemanticDiagnostics(main)).toEqual([]);
    const missing = context.update(new Map([[main, source]]));
    expect(
      missing.getSemanticDiagnostics(main).map((error) => error.code),
    ).toEqual([2307]);
    const restored = context.update(
      new Map([
        [main, source],
        [values, 'export const value: string = "back";'],
      ]),
    );
    expect(restored.id).toEqual(invalid.id);
    expect(restored.getSemanticDiagnostics(main)).toEqual([]);
  } finally {
    context.close();
  }
  context.close();
  expect(() => context.update(new Map())).toThrow("context is closed");
});

it("resolves distinct virtual source paths and rejects ambiguous modules", () => {
  const root = path.resolve("__typescript7_virtual_project__");
  const importer = path.join(root, "main.fun.ts");
  const fun = path.join(root, "value.fun.ts");
  const funx = path.join(root, "value.funx.tsx");
  const directoryIndex = path.join(root, "nested", "index.fun.ts");
  const files = new Set([fun, directoryIndex]);
  const resolve = (specifier: string) =>
    resolveVirtualFunModule(importer, specifier, (file) => files.has(file));

  expect(resolve("./value.fun")).toBe(fun);
  expect(resolve("./value.js")).toBe(fun);
  expect(resolve("./nested")).toBe(directoryIndex);
  expect(resolve("effect")).toBeUndefined();
  const realTypeScript = path.join(root, "value.ts");
  const withCompanion = (specifier: string) =>
    resolveVirtualFunModule(
      importer,
      specifier,
      (file) => files.has(file),
      (file) => file === realTypeScript,
    );
  expect(withCompanion("./value.js")).toBeUndefined();
  expect(withCompanion("./value.fun")).toBe(fun);
  files.add(funx);
  expect(resolve("./value.js")).toBeUndefined();
  expect(resolve("./value.funx")).toBe(funx);
});

it("checks generated virtual FunkScript imports with TypeScript 7 snapshots", async () => {
  const directory = path.resolve("__typescript7_virtual_project__");
  const mainFile = path.join(directory, "main.fun.ts");
  const valuesFile = path.join(directory, "values.fun.ts");
  const mainSource =
    'import { value } from "./values.fun"\nexport result: String = value';
  const valuesSource = "export value: Number = 42";
  const main = await Effect.runPromise(compileString(mainSource));
  const values = await Effect.runPromise(compileString(valuesSource));
  const options = {
    strict: true,
    module: ModuleKind.NodeNext,
    moduleResolution: ModuleResolutionKind.NodeNext,
    skipLibCheck: true,
  };
  const api = new API();
  const virtualFiles = new Set([mainFile, valuesFile]);
  const resolver = api.createModuleResolver(options, {
    resolveModuleName: (name, containingDirectory) => {
      const resolvedFileName = resolveVirtualFunModule(
        path.join(containingDirectory, "__importer__.ts"),
        name,
        (file) => virtualFiles.has(file),
      );
      return resolvedFileName ? { resolvedFileName } : undefined;
    },
  });
  const snapshot = api.createSnapshot({
    fileSystem: createFileSystemLayer([
      [mainFile, main.typescript],
      [valuesFile, values.typescript],
    ]),
    createPrograms: [
      {
        rootFiles: [mainFile, valuesFile],
        compilerOptions: options,
        options: { moduleResolver: resolver },
      },
    ],
  });

  try {
    const program = snapshot.operation.createdPrograms[0];
    const errors = program.getSemanticDiagnostics(mainFile);
    expect(errors.map((error) => error.code)).toEqual([2322]);
    expect(errors[0]!.fileName).toBe(mainFile);
    expect(errors[0]!.text).toContain("number");
    expect(main.map).toBeDefined();
    expect(
      mapGeneratedDiagnosticLocation(
        {
          start: errors[0]!.pos,
          length: errors[0]!.end - errors[0]!.pos,
          position: errors[0]!.startPosition!,
          message: errors[0]!.text,
        },
        "main.fun",
        mainSource,
        new TraceMap(main.map!.toString()),
        main.typescript,
      ),
    ).toMatchObject({ file: "main.fun", line: 2, column: 8 });
    const checker = snapshot.getProject(program.id)!.checker;
    const position = main.typescript.lastIndexOf("value");
    const type = checker.getTypeAtPosition(mainFile, position);
    expect(type).toBeDefined();
    expect(checker.typeToString(type!)).toBe("number");

    api.runWithTemporaryFileUpdate(
      snapshot,
      mainFile,
      main.typescript.replace("result: string", "result: number"),
      (updated) => {
        expect(
          updated.getProgram(program.id)!.getSemanticDiagnostics(mainFile),
        ).toEqual([]);
      },
    );
    api.runWithTemporaryFileUpdate(
      snapshot,
      valuesFile,
      'export const value: string = "updated";',
      (updated) => {
        const updatedProgram = updated.getProgram(program.id)!;
        expect(updatedProgram.getSemanticDiagnostics(mainFile)).toEqual([]);
        const updatedChecker = updated.getProject(program.id)!.checker;
        const updatedType = updatedChecker.getTypeAtPosition(
          mainFile,
          position,
        );
        expect(updatedChecker.typeToString(updatedType!)).toBe("string");
      },
    );
    expect(
      program.getSemanticDiagnostics(mainFile).map((error) => error.code),
    ).toEqual([2322]);
  } finally {
    snapshot.dispose();
    resolver.dispose();
    api.close();
  }
});

it("checks generated Effect types and JSX with TypeScript 7", async () => {
  const root = path.resolve("__typescript7_effect_project__");
  const effectFile = path.join(root, "effect.fun.ts");
  const jsxFile = path.join(root, "component.funx.tsx");
  const jsxDeclarations = path.join(root, "jsx.d.ts");
  const effect = await Effect.runPromise(
    compileString(
      'import { Effect } from "effect"\nexport result: Effect<Number> = Effect.succeed("wrong")',
      "effect.fun",
    ),
  );
  const component = await Effect.runPromise(
    compileString(
      'export component = () => <div title="hello" />',
      "component.funx",
    ),
  );
  const context = new TypeScript7Context();
  try {
    const program = context.update(
      new Map([
        [effectFile, effect.typescript],
        [jsxFile, component.typescript],
        [
          jsxDeclarations,
          "declare namespace JSX { interface IntrinsicElements { div: { title: string } } }",
        ],
      ]),
    );
    const errors = program.getSemanticDiagnostics(effectFile);
    expect(errors.map((error) => error.code)).toEqual([2322]);
    expect(errors[0]!.text).toContain("string");
    expect(program.getSemanticDiagnostics(jsxFile)).toEqual([]);
  } finally {
    context.close();
  }
});
