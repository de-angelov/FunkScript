import { evalTypescript } from "./helpers/compiler.js";
import { describe, expect, it } from "vitest";
import { Effect, Schema } from "effect";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { compileString } from "../src/compiler.js";
import { assertFormattingIdempotent } from "./helpers/conformance.js";

const CONFORMANCE_ROOT = path.resolve("tests/fixtures/conformance");
const RULE_DIRECTORIES = [
  "explicit-returns",
  "numeric-comparisons",
  "pipelines",
  "schemas",
] as const;

async function verifyPositiveFixture(
  ruleDir: string,
  fixtureName: string,
  options?: {
    evalExports?: string[];
    scope?: Record<string, any>;
    verifyEval?: (exports: Record<string, any>) => Promise<void> | void;
  },
) {
  const fixturePath = path.join(ruleDir, `${fixtureName}.fun`);
  const expectedPath = path.join(ruleDir, `${fixtureName}.expected.ts`);

  const source = await fs.readFile(fixturePath, "utf-8");
  const expected = await fs.readFile(expectedPath, "utf-8");

  assertFormattingIdempotent(source);

  const result = await Effect.runPromise(compileString(source, fixturePath));
  expect(
    result.typescript.trim(),
    `Emitted TypeScript for fixture ${fixturePath} does not match ${expectedPath}`,
  ).toBe(expected.trim());

  if (options?.evalExports && options.verifyEval) {
    const { exports: exported } = evalTypescript(result.typescript, {
      exports: options.evalExports,
      ...(options.scope !== undefined ? { scope: options.scope } : {}),
    });
    await options.verifyEval(exported);
  }
}

async function verifyNegativeFixture(ruleDir: string, fixtureName: string) {
  const fixturePath = path.join(ruleDir, `${fixtureName}.fun`);
  const expectedErrorPath = path.join(ruleDir, `${fixtureName}.expected.error`);

  const source = await fs.readFile(fixturePath, "utf-8");
  const expectedError = await fs.readFile(expectedErrorPath, "utf-8");

  let thrownError: any;
  try {
    await Effect.runPromise(compileString(source, fixturePath));
  } catch (err) {
    thrownError = err;
  }

  expect(
    thrownError,
    `Expected compilation of fixture ${fixturePath} to fail with an error`,
  ).toBeDefined();

  expect(
    thrownError.message.trim(),
    `Diagnostic message for fixture ${fixturePath} does not match ${expectedErrorPath}`,
  ).toBe(expectedError.trim());
}

describe("language conformance fixture suite", () => {
  describe("fixture organization and layout integrity", () => {
    it("verifies every rule directory has isolated positive and negative fixtures with adjacent expected files", async () => {
      for (const rule of RULE_DIRECTORIES) {
        const dir = path.join(CONFORMANCE_ROOT, rule);
        const entries = await fs.readdir(dir);
        const funFiles = entries.filter((f) => f.endsWith(".fun"));

        expect(
          funFiles.length,
          `Rule directory '${rule}' must contain at least 2 .fun fixture files (positive and negative)`,
        ).toBeGreaterThanOrEqual(2);

        let hasPositive = false;
        let hasNegative = false;

        for (const funFile of funFiles) {
          const base = funFile.slice(0, -4);
          const hasExpectedTs = entries.includes(`${base}.expected.ts`);
          const hasExpectedError = entries.includes(`${base}.expected.error`);

          expect(
            hasExpectedTs || hasExpectedError,
            `Fixture ${funFile} in ${rule} must have an adjacent .expected.ts or .expected.error file`,
          ).toBe(true);

          if (hasExpectedTs) hasPositive = true;
          if (hasExpectedError) hasNegative = true;
        }

        expect(
          hasPositive,
          `Rule directory '${rule}' must contain at least one positive fixture (.expected.ts)`,
        ).toBe(true);
        expect(
          hasNegative,
          `Rule directory '${rule}' must contain at least one negative fixture (.expected.error)`,
        ).toBe(true);
      }
    });
  });

  describe("Rule: Explicit Returns", () => {
    const dir = path.join(CONFORMANCE_ROOT, "explicit-returns");

    it("verifies effect block with explicit '=>' return compiles, matches expected TypeScript, and evaluates correctly", async () => {
      await verifyPositiveFixture(dir, "effect-block-explicit-return", {
        evalExports: ["compute"],
        verifyEval: async ({ compute }) => {
          const result = await Effect.runPromise(compute);
          expect(result).toBe(42);
        },
      });
    });

    it("verifies function block with explicit '=>' return compiles, matches expected TypeScript, and evaluates correctly", async () => {
      await verifyPositiveFixture(dir, "function-block-explicit-return", {
        evalExports: ["calculate"],
        verifyEval: ({ calculate }) => {
          expect(calculate(5)).toBe(12);
        },
      });
    });

    it("reports diagnostic when effect block is missing explicit '=>' return", async () => {
      await verifyNegativeFixture(dir, "missing-effect-return");
    });

    it("reports diagnostic when function block is missing explicit '=>' return", async () => {
      await verifyNegativeFixture(dir, "missing-function-return");
    });
  });

  describe("Rule: Numeric-Only Comparisons", () => {
    const dir = path.join(CONFORMANCE_ROOT, "numeric-comparisons");

    it("verifies numeric comparison compiles, matches expected TypeScript, and evaluates correctly", async () => {
      await verifyPositiveFixture(dir, "valid-numeric-comparison", {
        evalExports: ["inRange"],
        verifyEval: ({ inRange }) => {
          expect(inRange(50)).toBe(true);
          expect(inRange(-1)).toBe(false);
          expect(inRange(100)).toBe(false);
        },
      });
    });

    it("reports diagnostic when non-numeric operands are used with relational comparison operator", async () => {
      await verifyNegativeFixture(dir, "rejected-string-comparison");
    });
  });

  describe("Rule: Type-Directed Pipelines", () => {
    const dir = path.join(CONFORMANCE_ROOT, "pipelines");

    it("verifies explicitly qualified pipeline compiles, matches expected TypeScript, and evaluates correctly", async () => {
      await verifyPositiveFixture(dir, "explicit-qualification", {
        evalExports: ["apply"],
        verifyEval: ({ apply }) => {
          expect(apply([1, 2, 3])).toEqual([2, 3, 4]);
        },
      });
    });

    it("reports diagnostic for rejected ambiguous bare operation in pipeline", async () => {
      await verifyNegativeFixture(dir, "ambiguous-bare-operation");
    });
  });

  describe("Rule: Schemas", () => {
    const dir = path.join(CONFORMANCE_ROOT, "schemas");

    it("verifies record schema compiles, matches expected TypeScript, and decodes successfully", async () => {
      await verifyPositiveFixture(dir, "record-schema", {
        evalExports: ["User"],
        verifyEval: ({ User }) => {
          const decoded = Schema.decodeUnknownSync(User)({
            id: "user-1",
            name: "Alice",
          });
          expect(decoded).toEqual({ id: "user-1", name: "Alice" });
          expect(() => Schema.decodeUnknownSync(User)({ id: 123 })).toThrow();
        },
      });
    });

    it("verifies tagged union schema compiles, matches expected TypeScript, and constructs variants", async () => {
      await verifyPositiveFixture(dir, "tagged-union-schema", {
        evalExports: ["Circle", "Rect", "Shape"],
        verifyEval: ({ Circle, Rect, Shape }) => {
          const c = Circle(5);
          expect(c).toEqual({ _tag: "Circle", radius: 5 });
          const r = Rect(10, 20);
          expect(r).toEqual({ _tag: "Rect", width: 10, height: 20 });
          expect(
            Schema.decodeUnknownSync(Shape)({ _tag: "Circle", radius: 5 }),
          ).toEqual({
            _tag: "Circle",
            radius: 5,
          });
          expect(() =>
            Schema.decodeUnknownSync(Shape)({ _tag: "Circle", radius: "5" }),
          ).toThrow();
          expect(
            Schema.decodeUnknownSync(Shape)({
              _tag: "Rect",
              width: 1,
              height: 2,
            }),
          ).toEqual({
            _tag: "Rect",
            width: 1,
            height: 2,
          });
        },
      });
    });

    it("verifies branded schema compiles, matches expected TypeScript, and decodes successfully", async () => {
      await verifyPositiveFixture(dir, "branded-schema", {
        evalExports: ["UserId"],
        verifyEval: ({ UserId }) => {
          const u = Schema.decodeUnknownSync(UserId)("user-1");
          expect(u).toBe("user-1");
          expect(UserId.make("user-2")).toBe("user-2");
          expect(() => Schema.decodeUnknownSync(UserId)(123)).toThrow();
        },
      });
    });

    it("reports diagnostic when deprecated 'type' keyword is used instead of 'schema'", async () => {
      await verifyNegativeFixture(dir, "rejected-type-keyword");
    });

    it("reports diagnostic when schema name is not UpperCamelCase", async () => {
      await verifyNegativeFixture(dir, "lowercase-schema-name");
    });
  });
});
