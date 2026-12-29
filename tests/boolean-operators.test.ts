import { describe, expect, it } from "vitest";
import { Effect } from "effect";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { compileString } from "../src/compiler.js";
import { typeCheckSource } from "../src/compiler/check.js";
import { TypeScriptCompilationContext } from "../src/compiler/typescript-context.js";

const compile = (code: string) =>
  Effect.runPromise(compileString(code, "boolean-test.fun"));

describe("boolean-only 'and' / 'or' enforcement", () => {
  it("uses unsaved auxiliary TypeScript imports when checking operands", async () => {
    const root = await mkdtemp(
      path.join(tmpdir(), "funkscript-boolean-overlay-"),
    );
    try {
      const file = path.join(root, "main.fun");
      const context = new TypeScriptCompilationContext(file);
      context.setAuxiliarySources(
        new Map([
          [
            path.join(root, "predicate.ts"),
            "export const valid = (): boolean => true;",
          ],
        ]),
      );
      const source =
        'import { valid } from "./predicate.js"\nexport check = (flag: Boolean) => flag and valid()';
      await expect(
        Effect.runPromise(compileString(source, file, { context })),
      ).resolves.toBeDefined();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
  it("resolves imported TypeScript return types from the source project", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "funkscript-boolean-ts7-"));
    try {
      await writeFile(
        path.join(root, "predicate.ts"),
        "export const valid = (): boolean => true;\nexport const invalid = (): string => 'no';\n",
      );
      const file = path.join(root, "main.fun");
      const valid =
        'import { valid } from "./predicate.js"\nexport check = (flag: Boolean) => flag and valid()';
      const invalid =
        'import { invalid } from "./predicate.js"\nexport check = (flag: Boolean) => flag and invalid()';
      await expect(
        Effect.runPromise(compileString(valid, file)),
      ).resolves.toBeDefined();
      await expect(
        Effect.runPromise(compileString(invalid, file)),
      ).rejects.toThrow(/Logical 'and' requires boolean operands/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
  it("allows boolean operands for 'and' and 'or'", async () => {
    const code = `export check = (a: Boolean, b: Boolean) => (a and b) or (not a)`;
    const compiled = await compile(code);
    expect(compiled.typescript).toContain("&&");
    expect(compiled.typescript).toContain("||");
    const checked = await Effect.runPromise(
      typeCheckSource(code, "boolean-ok.fun"),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);
  });

  it("rejects string fallback with 'or'", async () => {
    await expect(
      compile(`export nameOr = (value: Option<String>) => value or "anon"`),
    ).rejects.toThrow(/Logical 'or' requires boolean operands/);
  });

  it("rejects optional string fallback with 'or'", async () => {
    await expect(
      compile(`export fallback = (x: JSNullish<String>) => x or "default"`),
    ).rejects.toThrow(/Logical 'or' requires boolean operands/);
  });

  it("rejects ternary-style 'cond and a or b'", async () => {
    await expect(
      compile(`export pick = (flag: Boolean) => flag and "yes" or "no"`),
    ).rejects.toThrow(/Logical '(and|or)' requires boolean operands/);
  });

  it("rejects 'and' with JSX element", async () => {
    await expect(
      Effect.runPromise(
        compileString(
          `export View = (show: Boolean) => <div>{show and <span>Hi</span>}</div>`,
          "boolean-jsx.funx",
        ),
      ),
    ).rejects.toThrow(/Logical '(and|or)' requires boolean operands/);
  });

  it("allows type-guard calls as 'and' operands", async () => {
    const code = `export check = (value: Unknown) => Array.isArray(value) and (value.length > 0)`;
    const compiled = await compile(code);
    expect(compiled.typescript).toContain("&&");
    const checked = await Effect.runPromise(
      typeCheckSource(code, "boolean-type-guard.fun"),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);
  });
});

it.each(["\n", "\r\n", "\r"])(
  "locates invalid operands after %j",
  async (eol) => {
    const source = `x = 1${eol}y = x or true`;
    await expect(compile(source)).rejects.toMatchObject({
      span: { start: { line: 2, column: 5, offset: source.lastIndexOf("x") } },
    });
  },
);
