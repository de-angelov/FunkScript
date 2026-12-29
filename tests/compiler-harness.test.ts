import { Schema } from "effect";
import { describe, it, expect } from "vitest";
import {
  compile,
  compileFailure,
  expectCompileError,
  compileAndRun,
  execute,
  evalExpression,
  evalTypescript,
  typeCheck,
  expectNoDiagnostics,
  expectDiagnostic,
  assertFormattingIdempotent,
  assertFormat,
  assertFormattingIdempotentFile,
} from "./helpers/index.js";

describe("Reusable Compiler Test Harness", () => {
  describe("Compilation helpers", () => {
    it("compiles FunkScript code without manual Effect runner boilerplate", async () => {
      const res = await compile("export a = 10\nexport b = a + 5");
      expect(res.typescript).toContain("export const a = 10;");
      expect(res.typescript).toContain("export const b = a + 5;");
    });

    it("captures compilation failures cleanly", async () => {
      const failure = await compileFailure('export invalid = "a" < "b"');
      expect(failure.message).toContain("< is only available for numbers");
      expect((failure as any).span).toBeDefined();
    });

    it("asserts compilation errors with expectCompileError", async () => {
      const failure = await expectCompileError(
        'export invalid = (s: String) => s > "x"',
        "> is only available for numbers",
      );
      expect(failure.message).toContain("Order.isGreaterThan(String.Order)");
    });
  });

  describe("Execution and Compile-and-Run helpers", () => {
    it("preserves module-like text and ignores declarations in comments", () => {
      const text = 'import { Foo } from "lib"; export const ghost = 1;';
      const result = evalTypescript(`// export const ignored = 1;
import { Result } from "effect";
export const note = '${text}';
export const value = Result.succeed(42);`);
      expect(result.exports).toEqual({
        note: text,
        value: expect.objectContaining({ success: 42 }),
      });
    });
    it("resolves renamed exports while keeping injected names local to each evaluation", () => {
      const code = "const Result = custom; export { Result as answer };";
      for (const custom of [42, 7]) {
        const evaluated = evalTypescript(code, {
          scope: { custom },
          expression: "Result",
        });
        expect(evaluated).toEqual({
          exports: { answer: custom },
          result: custom,
        });
      }
    });

    it("exposes destructured bindings and default values, excluding type-only exports", () => {
      const code = `export type Label = string;
export const { value: label, count } = {value:"items",count:2};
const defaultExport = label;
export default defaultExport;`;
      expect(evalTypescript(code).exports).toEqual({
        label: "items",
        count: 2,
        default: "items",
      });
      expect(evalTypescript(code, { exports: ["count"] }).exports).toEqual({
        count: 2,
      });
    });
    it("compiles and executes arithmetic and lambdas", async () => {
      const code = `
export add = (a: Number, b: Number) => a + b
export sum = add(15, 27)
`;
      const exports = await execute(code);
      expect(exports.sum).toBe(42);
      expect(exports.add(3, 4)).toBe(7);
    });

    it("compiles and runs schemas and decodes input", async () => {
      const code = `
export schema User = {
  id: String
  name: String
}
`;
      const exports = await execute(code);
      expect(exports.User).toBeDefined();
      expect(
        Schema.decodeUnknownSync(exports.User)({ id: "u-123", name: "Alice" }),
      ).toEqual({
        id: "u-123",
        name: "Alice",
      });
    });

    it("injects custom external scope into execution environment", async () => {
      const code = `
export res = "{user.profile.name} ({user.age + 1})"
`;
      const exports = await execute(code, {
        scope: {
          user: { profile: { name: "Bob" }, age: 29 },
        },
      });
      expect(exports.res).toBe("Bob (30)");
    });

    it("evaluates custom expressions directly within compiled module scope", async () => {
      const code = `
export multiply = (x: Number, y: Number) => x * y
`;
      const val = await evalExpression<number>(code, "multiply(6, 7)");
      expect(val).toBe(42);
    });

    it("returns a source map when requested without changing runtime exports", async () => {
      const source = "export value = 42";
      const result = await compileAndRun(source, {
        filename: "mapped.fun",
        compileOptions: { sourcemap: true },
      });
      expect(result.exports.value).toBe(42);
      expect(JSON.parse(result.sourceMap!)).toMatchObject({
        version: 3,
        sources: ["mapped.fun"],
        sourcesContent: [source],
      });
    });

    it("returns compiled typescript alongside evaluation results in compileAndRun", async () => {
      const res = await compileAndRun(
        'export greet = (name: String) => "Hello, " + name',
      );
      expect(res.sourceMap).toBeUndefined();
      expect(res.typescript).toContain("export const greet");
      expect(res.exports.greet("World")).toBe("Hello, World");
    });
  });

  describe("Diagnostics and type check assertions", () => {
    it("asserts zero diagnostics on valid source code", async () => {
      const result = await expectNoDiagnostics(`
export num: Number = 42
export msg: String = "valid"
`);
      expect(result.success).toBe(true);
    });

    it("matches specific diagnostic expectations", async () => {
      const diag = await expectDiagnostic(
        'count: Number = "invalid-type"',
        "Type 'string' is not assignable to type 'number'",
      );
      expect(diag.category).toBe("error");
    });
  });

  describe("Formatting idempotence helpers", () => {
    it("asserts formatting matches expected string and is idempotent", () => {
      const formatted = assertFormat(
        "export   value =    123",
        "export value = 123\n",
      );
      expect(formatted).toBe("export value = 123\n");
    });

    it("asserts idempotence of an unformatted source snippet", () => {
      const pass = assertFormattingIdempotent(
        "export updated = { ...user, role }",
      );
      expect(pass).toContain("export updated =");
    });

    it("asserts idempotence of sample files on disk", () => {
      assertFormattingIdempotentFile("examples/hello.fun");
    });
  });
});

it("resolves Effect aliases without overriding an explicit fixture or leaking imports", async () => {
  const { answer } = await execute(
    'import { Result as R } from "effect"\nexport answer = R.succeed(2)',
  );
  expect(answer.success).toBe(2);
  const code =
    'import * as R from "effect/Result"; export const answer=R.succeed(3);';
  expect(evalTypescript(code).exports.answer.success).toBe(3);
  const scope = { R: { succeed: () => 42 } };
  expect(evalTypescript(code, { scope }).exports.answer).toBe(42);
  expect(evalTypescript("export const missing=typeof R;").exports.missing).toBe(
    "undefined",
  );
});

it("evaluates anonymous default functions and classes alongside user bindings", async () => {
  const fn = evalTypescript(
    "export const defaultExport = 41; export default async function(){ return defaultExport + 1; }",
  ).exports;
  expect(fn.defaultExport).toBe(41);
  expect(await fn.default()).toBe(42);
  const klass = evalTypescript(
    "export default class extends Array { first(){return this[0]} }",
  ).exports.default;
  expect(new klass(3, 5).first()).toBe(3);
  const gen = evalTypescript("export default function*(){yield 42}").exports
    .default;
  expect([...gen()]).toEqual([42]);
});
