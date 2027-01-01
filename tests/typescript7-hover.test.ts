import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { hoverSymbolTypeScript7 } from "../src/lsp/hover-ts7.js";

it("keeps imported types and documentation in native hover results", () => {
  const directory = mkdtempSync(join(tmpdir(), "funkscript-ts7-hover-"));
  try {
    writeFileSync(
      join(directory, "library.ts"),
      "/** Retrieve a number. */\nexport function load(id: string): number { return id.length; }",
    );
    const result = hoverSymbolTypeScript7(
      join(directory, "main.ts"),
      'import { load } from "./library.js";\nexport const result = load("a");',
      "load",
      { line: 1, character: 22 },
    );
    expect(result?.type).toContain("id: string");
    expect(result?.type).toContain("number");
    expect(result?.docs).toContain("Retrieve a number.");

    writeFileSync(
      join(directory, "library.ts"),
      "/** Retrieve text. */\nexport function load(id: string): string { return id; }",
    );
    const edited = hoverSymbolTypeScript7(
      join(directory, "main.ts"),
      'import { load } from "./library.js";\nexport const result = load("a");',
      "load",
      { line: 1, character: 22 },
    );
    expect(edited?.type).toBe("(id: string) => string");
    expect(edited?.docs).toContain("Retrieve text.");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

it("falls back to an on-disk module when a virtual dependency is removed", () => {
  const directory = mkdtempSync(join(tmpdir(), "funkscript-ts7-hover-disk-"));
  try {
    const file = join(directory, "entry.ts");
    const dependency = join(directory, "dependency.ts");
    const source =
      'import { value } from "./dependency.js";\nexport const result = value;';
    const hover = (auxiliary?: ReadonlyMap<string, string>) =>
      hoverSymbolTypeScript7(
        file,
        source,
        "result",
        { line: 1, character: 16 },
        undefined,
        auxiliary,
      )?.type;

    writeFileSync(dependency, 'export const value: string = "disk";');
    expect(
      hover(new Map([[dependency, "export const value: number = 1;"]])),
    ).toBe("number");
    expect(hover()).toBe("string");

    writeFileSync(dependency, "export const value: boolean = true;");
    expect(hover()).toBe("boolean");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

it("reveals an on-disk module that appears after a virtual dependency is removed", () => {
  const directory = mkdtempSync(join(tmpdir(), "funkscript-ts7-hover-reveal-"));
  try {
    const file = join(directory, "entry.ts");
    const dependency = join(directory, "dependency.ts");
    const source =
      'import { value } from "./dependency.js";\nexport const result = value;';
    const hover = (auxiliary?: ReadonlyMap<string, string>) =>
      hoverSymbolTypeScript7(
        file,
        source,
        "result",
        { line: 1, character: 16 },
        undefined,
        auxiliary,
      )?.type;

    expect(
      hover(new Map([[dependency, "export const value: number = 1;"]])),
    ).toBe("number");
    expect(hover()).toBe("any");

    writeFileSync(dependency, "export const value: boolean = true;");
    expect(hover()).toBe("boolean");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

it("sees a disk dependency appear and disappear in the shared snapshot", () => {
  const directory = mkdtempSync(join(tmpdir(), "funkscript-ts7-hover-create-"));
  try {
    const file = join(directory, "entry.ts");
    const dependency = join(directory, "dependency.ts");
    const source =
      'import { value } from "./dependency.js";\nexport const result = value;';
    const hover = () =>
      hoverSymbolTypeScript7(file, source, "result", {
        line: 1,
        character: 16,
      });

    expect(hover()?.type).toBe("any");
    writeFileSync(dependency, 'export const value: string = "disk";');
    expect(hover()?.type).toBe("string");
    rmSync(dependency);
    expect(hover()?.type).toBe("any");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

it("distinguishes shadowed symbols using the generated cursor position", () => {
  const file = join(process.cwd(), "hover-position.ts");
  const source =
    'const value = "text";\nfunction f() { const value = 42; return value; }';
  const hover = (text: string, line: number, character: number) =>
    hoverSymbolTypeScript7(file, text, "value", { line, character });
  expect(hover(source, 0, 6)?.type).toBe('"text"');
  expect(hover(source, 1, 40)?.type).toBe("42");
  expect(hover(source, 0, 6)?.type).toBe('"text"');
  expect(
    hover(
      "const value = true;\nfunction f() { const value = 42; return value; }",
      0,
      6,
    )?.type,
  ).toBe("true");
});

it("deduplicates repeated JSDoc tags", () => {
  const directory = mkdtempSync(join(tmpdir(), "funkscript-ts7-tags-"));
  try {
    writeFileSync(
      join(directory, "library.ts"),
      "/** Load.\n * @param id identifier\n * @param id identifier\n * @param id other\n * @param id other\n */\nexport function load(id: string): number { return id.length; }",
    );
    const result = hoverSymbolTypeScript7(
      join(directory, "main.ts"),
      'import { load } from "./library.js";\nexport const x = load("a");',
      "load",
      { line: 1, character: 20 },
    );
    expect(result?.tags).toBe("@param id identifier\n@param id other");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

it("marks failed imported type resolution instead of presenting it as any", () => {
  const source =
    'import { missing } from "./__no_such_file__.js";\nexport const result = missing;';
  const result = hoverSymbolTypeScript7(
    join(process.cwd(), "hover-missing.ts"),
    source,
    "missing",
    { line: 1, character: 22 },
  );
  expect(result?.unresolved).toBe(true);
});

it("updates the shared snapshot when virtual file sets and disk dependencies change", () => {
  const directory = mkdtempSync(join(tmpdir(), "funkscript-ts7-hover-set-"));
  try {
    const first = join(directory, "first.ts");
    const second = join(directory, "second.ts");
    const firstDependency = join(directory, "first-dep.ts");
    const secondDependency = join(directory, "second-dep.ts");
    const source = (specifier: string, name: string) =>
      `import { value } from "./${specifier}.js";\nexport const ${name} = value;`;
    const hover = (
      file: string,
      text: string,
      name: string,
      auxiliary?: ReadonlyMap<string, string>,
    ) =>
      hoverSymbolTypeScript7(
        file,
        text,
        name,
        { line: 1, character: 16 },
        undefined,
        auxiliary,
      )?.type;

    expect(
      hover(
        first,
        source("first-dep", "firstValue"),
        "firstValue",
        new Map([[firstDependency, 'export const value: string = "a";']]),
      ),
    ).toBe("string");
    expect(
      hover(
        second,
        source("second-dep", "secondValue"),
        "secondValue",
        new Map([[secondDependency, "export const value: number = 2;"]]),
      ),
    ).toBe("number");
    expect(
      hover(
        first,
        source("first-dep", "firstValue"),
        "firstValue",
        new Map([[firstDependency, "export const value: boolean = true;"]]),
      ),
    ).toBe("boolean");

    writeFileSync(secondDependency, "export const value: number = 7;");
    expect(
      hover(second, source("second-dep", "secondValue"), "secondValue"),
    ).toBe("number");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
