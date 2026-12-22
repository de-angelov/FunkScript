import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  compileFunkScript,
  formatFunkScript,
  FUNKSCRIPT_VERSION,
} from "../site/src/lib/funkscript-browser.js";
import { PLAYGROUND_EXAMPLES } from "../site/src/lib/playground-examples.js";
import {
  decodeShareState,
  encodeShareState,
  formatTokens,
  lineColToOffset,
} from "../site/src/lib/playground-helpers.js";

describe("playground browser compiler", () => {
  it("matches the package version", () => {
    const pkg = JSON.parse(
      readFileSync(new URL("../package.json", import.meta.url), "utf8"),
    ) as { version: string };
    expect(FUNKSCRIPT_VERSION).toBe(pkg.version);
  });

  it("compiles a .fun program and returns TypeScript, AST, and tokens", () => {
    const result = compileFunkScript(
      [
        'import { Array } from "effect"',
        "export doubleAll = (xs: Array<Number>) =>",
        "  xs |> Array.map((x: Number) => x * 2)",
      ].join("\n"),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.targetExtension).toBe(".ts");
    expect(result.typescript).toContain("Array.map");
    expect(result.ast).toBeTruthy();
    expect(Array.isArray(result.tokens)).toBe(true);
    expect(result.tokens.length).toBeGreaterThan(0);
  });

  it("compiles a .funx program to .tsx when jsx is enabled", () => {
    const result = compileFunkScript(
      'export Badge = (label: String) => <span className="badge">{label}</span>',
      { jsx: true },
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.targetExtension).toBe(".tsx");
    expect(result.typescript).toContain(
      '<span className="badge">{label}</span>',
    );
  });

  it("maps repeated names to their own TypeScript declarations and uses", () => {
    const source = [
      "export numeric = (value: Number) => value + 1",
      "export textual = (value: String) => value",
    ].join("\n");
    const plain = compileFunkScript(source);
    const result = compileFunkScript(source, {
      includeIdentifierOffsets: true,
    });

    expect(plain.ok && result.ok).toBe(true);
    if (!plain.ok || !result.ok) return;
    expect(result.typescript).toBe(plain.typescript);
    expect(plain.identifierOffsets).toBeUndefined();
    const sourceOffsets = [...source.matchAll(/\bvalue\b/g)].map(
      (match) => match.index,
    );
    const outputOffsets = [...result.typescript.matchAll(/\bvalue\b/g)].map(
      (match) => match.index,
    );
    expect(sourceOffsets).toHaveLength(4);
    expect(outputOffsets).toHaveLength(4);
    expect(
      sourceOffsets.map((offset) => result.identifierOffsets?.get(offset)),
    ).toEqual(outputOffsets);
  });

  it("loads the companion for annotated parameters and local Effect functions", () => {
    const source = `import { Effect } from "effect"

export clean = (names: Array<String>) =>
  names |> map((name) => name |> trim)

greeting = () => Effect.succeed("Ada")

export main = greeting() |> map((name) => name |> trim)`;
    const result = compileFunkScript(source);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.typescript).toContain("Array.map");
    expect(result.typescript).toContain("String.trim");
    expect(result.typescript).toContain("Effect.map");
  });

  it("supports modularEffectImports option", () => {
    const source = [
      'import { Console } from "effect"',
      'export main = Console.log("hi")',
    ].join("\n");

    const barrel = compileFunkScript(source, { modularEffectImports: false });
    const modular = compileFunkScript(source, { modularEffectImports: true });

    expect(barrel.ok).toBe(true);
    expect(modular.ok).toBe(true);
    if (!barrel.ok || !modular.ok) return;

    expect(barrel.typescript).toContain('from "effect"');
    expect(modular.typescript).toContain('from "effect/Console"');
  });

  it("preserves multiline string/template contents in browser indent shim", () => {
    const source = [
      "export poem = () =>",
      "  ts {",
      "    const text = `line one",
      "line two`;",
      "    return text;",
      "  }",
    ].join("\n");

    const result = compileFunkScript(source);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.typescript).toContain("`line one\nline two`");
  });

  it("reports structured LexerError diagnostics with line and column", () => {
    const result = compileFunkScript("fn bad(x: Number) => x");

    expect(result.ok).toBe(false);
    if (result.ok) return;

    expect(result.error.phase).toBe("lex");
    expect(result.error.line).toBe(1);
    expect(result.error.column).toBe(1);
    expect(result.error.formatted).toContain("LexerError");
  });

  it("reports structured ParseError diagnostics", () => {
    const result = compileFunkScript("add = (a: number) => a");

    expect(result.ok).toBe(false);
    if (result.ok) return;

    expect(result.error.phase).toBe("parse");
    expect(result.error.line).toBe(1);
    expect(result.error.formatted).toContain("ParseError");
  });

  it("reports a clean emit error for AssemblyScript blocks in the browser", () => {
    const result = compileFunkScript(
      "as {\n  export function add(a: i32, b: i32): i32 { return a + b; }\n}",
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;

    expect(result.error.phase).toBe("emit");
    expect(result.error.message).toContain("AssemblyScript");
  });

  it("formats valid FunkScript source and reports errors on invalid input", () => {
    const ok = formatFunkScript("add=(a:Number,b:Number)=>a+b");
    expect(ok).toEqual({
      ok: true,
      formatted: "add = (a: Number, b: Number) => a + b\n",
    });

    const bad = formatFunkScript("fn nope() => 1");
    expect(bad.ok).toBe(false);
    if (bad.ok) return;
    expect(bad.error.line).toBe(1);
  });

  it("compiles and formats every playground preset example", () => {
    expect(PLAYGROUND_EXAMPLES.length).toBeGreaterThanOrEqual(4);
    for (const example of PLAYGROUND_EXAMPLES) {
      const compiled = compileFunkScript(example.code, { jsx: example.jsx });
      expect(compiled.ok, `compile failed for ${example.id}`).toBe(true);

      const formatted = formatFunkScript(example.code, { jsx: example.jsx });
      expect(formatted.ok, `format failed for ${example.id}`).toBe(true);
    }
  });
});

describe("playground UI helpers", () => {
  it("round-trips shareable URL state", () => {
    const code = 'export greet = (name: String) => "Hello, {name}!"\n';
    const encoded = encodeShareState(code, true);
    expect(decodeShareState(`#code=${encoded}`)).toEqual({ code, jsx: true });
    expect(decodeShareState("#other=123")).toBeNull();
    expect(decodeShareState("#code=!!!invalid!!!")).toBeNull();
  });

  it("maps 1-based line and column to document offsets safely", () => {
    const lines = [
      { from: 0, to: 10 },
      { from: 11, to: 25 },
    ];
    const doc = {
      lines: lines.length,
      length: 25,
      line: (n: number) => lines[n - 1]!,
    };

    expect(lineColToOffset(doc, 2, 4)).toEqual({ from: 14, to: 15 });
    expect(lineColToOffset(doc, 99, 1)).toEqual({ from: 0, to: 1 });
  });

  it("formats token lists for the Tokens inspector tab", () => {
    const text = formatTokens([
      {
        type: "Identifier",
        value: "x",
        span: { start: { line: 1, column: 1 } },
      },
      { type: "Equals", value: "=", span: { start: { line: 1, column: 3 } } },
    ]);

    expect(text).toContain('1:1   Identifier       "x"');
    expect(text).toContain('1:3   Equals           "="');
  });
});

it("reports mixed literal addition in an Effect and preserves the source location", () => {
  const result = compileFunkScript('export main = effect {\n  => "34" + 2\n}');
  expect(result).toMatchObject({
    ok: false,
    error: {
      phase: "emit",
      line: 2,
      message: expect.stringContaining("string interpolation"),
    },
  });
});
