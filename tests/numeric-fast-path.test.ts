import { describe, expect, it, vi } from "vitest";
import { validateOperators } from "../src/compiler/operator-validation.js";
import { Emitter } from "../src/emitter/emitter.js";
import { Lexer } from "../src/lexer/lexer.js";
import { Parser } from "../src/parser/parser.js";
import { validateNumericComparisons } from "../src/compiler/numeric-comparisons.js";
import { validateStringConversions } from "../src/compiler/string-conversions.js";
import { TypeScriptCompilationContext } from "../src/compiler/typescript-context.js";
import { TypeScript7Context } from "../src/compiler/typescript7-context.js";
import * as path from "node:path";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

function validate(source: string, check = validateNumericComparisons): void {
  const ast = new Parser(
    new Lexer(source, "test.fun").tokenize(),
    "test.fun",
    source,
  ).parse();
  check({
    ast,
    source,
    context: new TypeScriptCompilationContext("numeric-fast-path-test.ts"),
  });
}

describe("numeric comparison fast path", () => {
  it("skips operator emission for files without relevant expressions", () => {
    const emit = vi.spyOn(Emitter.prototype, "emit");
    try {
      validate("export x = 1", validateOperators);
      expect(emit).not.toHaveBeenCalled();
      validate(
        "export compare = (a: Number, b: Number) => a <= b",
        validateOperators,
      );
      expect(emit).toHaveBeenCalledTimes(1);
    } finally {
      emit.mockRestore();
    }
  });
  it("checks unsaved imported types and enforces strict nullability", () => {
    const root = mkdtempSync(path.join(tmpdir(), "funkscript-ts7-numeric-"));
    const previousCwd = process.cwd();
    try {
      process.chdir(root);
      writeFileSync(
        path.join(root, "tsconfig.json"),
        '{"compilerOptions":{"strict":false,"strictNullChecks":false,"paths":{"@value":["./value.ts"]}}}',
      );
      const source =
        'import { value } from "./value.fun"\nexport compare = () => value() < 5';
      const main = path.join(root, "main.fun");
      const ast = new Parser(
        new Lexer(source, main).tokenize(),
        main,
        source,
      ).parse();
      const context = new TypeScriptCompilationContext(main);
      const imported = path.join(root, "value.ts");
      context.setAuxiliarySources(
        new Map([[imported, "export const value = (): number => 42;"]]),
      );
      expect(() =>
        validateNumericComparisons({ ast, source, context }),
      ).not.toThrow();
      context.setAuxiliarySources(
        new Map([[imported, 'export const value = (): string => "bad";']]),
      );
      expect(() =>
        validateNumericComparisons({ ast, source, context }),
      ).toThrow(/operand has type string/);
      context.setAuxiliarySources(
        new Map([
          [
            imported,
            "export const value = (): number | undefined => undefined;",
          ],
        ]),
      );
      expect(() =>
        validateNumericComparisons({ ast, source, context }),
      ).toThrow(/only available for numbers/);
      const aliasedSource =
        'import { value } from "@value"\nexport compare = () => value() < 5';
      const aliasedAst = new Parser(
        new Lexer(aliasedSource, main).tokenize(),
        main,
        aliasedSource,
      ).parse();
      context.setAuxiliarySources(
        new Map([[imported, "export const value = (): number => 42;"]]),
      );
      expect(() =>
        validateNumericComparisons({
          ast: aliasedAst,
          source: aliasedSource,
          context,
        }),
      ).toThrow(/only available for numbers/);
    } finally {
      process.chdir(previousCwd);
      rmSync(root, { recursive: true, force: true });
    }
  });
  it("checks direct primitive parameters without constructing a TypeScript program", () => {
    const update = vi.spyOn(TypeScript7Context.prototype, "update");
    try {
      expect(() =>
        validate("export compare = (a: Number, b: Number) => a < b"),
      ).not.toThrow();
      expect(() =>
        validate("export compare = (a: String, b: String) => a < b"),
      ).toThrow(
        "< is only available for numbers; this operand has type string.",
      );
      expect(update).not.toHaveBeenCalled();
    } finally {
      update.mockRestore();
    }
  });

  it("checks a numeric parameter against a literal in a pipeline callback without a full program", () => {
    const source = readFileSync(
      new URL("./fixtures/benchmarks/pipeline.fun", import.meta.url),
      "utf8",
    );
    const update = vi.spyOn(TypeScript7Context.prototype, "update");
    try {
      expect(() => validate(source)).not.toThrow();
      expect(update).not.toHaveBeenCalled();
    } finally {
      update.mockRestore();
    }
  });

  it("points at the first nonnumeric operand", () => {
    const source = "export compare = (a: Number, b: String) => a < b";
    const update = vi.spyOn(TypeScript7Context.prototype, "update");
    try {
      try {
        validate(source);
        throw new Error("Expected a comparison diagnostic");
      } catch (error: any) {
        expect(error.message).toContain("operand has type string");
        expect(error.span.start.offset).toBe(source.lastIndexOf("b"));
      }
      expect(update).not.toHaveBeenCalled();
    } finally {
      update.mockRestore();
    }
  });

  it("falls back to TypeScript for expressions and non-primitive or optional parameters", () => {
    const update = vi.spyOn(TypeScript7Context.prototype, "update");
    try {
      expect(() =>
        validate("export compare = (a: Number, b: Number) => a + 1 < b"),
      ).not.toThrow();
      for (const source of [
        "export compare = <A>(a: A, b: A) => a < b",
        "export compare = (a: Option<Number>, b: Option<Number>) => a < b",
        "export compare = (a: String, b: Number) => a < (b + 1)",
      ])
        expect(() => validate(source)).toThrow(/only available for numbers/);
      expect(update).toHaveBeenCalledTimes(4);
    } finally {
      update.mockRestore();
    }
  });
});

describe("addition without implicit string conversion", () => {
  it.each([
    'export mixed = "34" + 2',
    'export mixed = 2 + "34"',
    'export mixed = effect {\n  => "34" + 2\n}',
    "export mixed = (prefix: String, count: Number) => prefix + count",
    'export mixed = (n: Number) => effect {\n  => "count: " + n\n}',
    'export mixed = (n: Number) => "n=" + (n + 1)',
  ])("rejects %s", (source) => {
    expect(() => validate(source, validateStringConversions)).toThrow(
      /string interpolation/,
    );
  });
  it("allows explicit interpolation, arithmetic and text concatenation", () => {
    validate(
      'export sum = (n: Number) => n + 2\nexport label = (name: String) => "Hi " + name\nexport text = (n: Number) => "Count: {n}"',
      validateStringConversions,
    );
  });
});
