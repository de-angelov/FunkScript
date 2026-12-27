import { describe, expect, it } from "vitest";
import { Effect, String as EffectString, pipe } from "effect";
import ts from "typescript";
import { compileString } from "../src/compiler.js";
import { typeCheckSource } from "../src/compiler/check.js";
import * as esToolkit from "es-toolkit";

async function compileAndEval<T>(
  code: string,
): Promise<{ typescript: string; result: T }> {
  const compileResult = await Effect.runPromise(compileString(code));
  const tsCode = compileResult.typescript;

  // Verify type checking passes
  const checkResult = await Effect.runPromise(
    typeCheckSource(code, "test.fun"),
  );
  expect(
    checkResult.success,
    `Type checking failed with diagnostics: ${JSON.stringify(checkResult.diagnostics)}`,
  ).toBe(true);

  // Transpile TypeScript to JavaScript to strip type annotations
  const { outputText: jsTranspiled } = ts.transpileModule(tsCode, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  });

  // Evaluate emitted JavaScript code by stripping imports and exports
  const evalCode = jsTranspiled
    .replace(/^import\s+[^;]+;\s*$/gm, "")
    .replace(/\bexport\s+const\s+/g, "const ")
    .replace(/\bexport\s+/g, "");

  // Create an evaluation context with pipe, Effect String, and es-toolkit utilities available
  const contextKeys = ["pipe", "String", "slug", ...Object.keys(esToolkit)];
  const contextValues = [
    pipe,
    EffectString,
    esToolkit.kebabCase,
    ...Object.values(esToolkit),
  ];

  const fn = new Function(
    ...contextKeys,
    `${evalCode}\nreturn typeof result !== "undefined" ? result : undefined;`,
  );
  const result = fn(...contextValues);

  return { typescript: tsCode, result };
}

describe("es-toolkit pipeline integration", () => {
  describe("pure string utilities in pipelines", () => {
    it("supports slug pipeline operations", async () => {
      const code = 'export result = "Hello World From FunkScript!" |> slug';
      const { typescript, result } = await compileAndEval<string>(code);

      expect(typescript).toContain(
        'import { kebabCase as slug } from "es-toolkit";',
      );
      expect(typescript).toContain(
        'pipe(\n  "Hello World From FunkScript!",\n  slug\n)',
      );
      expect(result).toBe("hello-world-from-funk-script");
    });

    it("supports camelCase pipeline operations", async () => {
      const code = 'export result = "order_fulfillment_service" |> camelCase';
      const { typescript, result } = await compileAndEval<string>(code);

      expect(typescript).toContain('import { camelCase } from "es-toolkit";');
      expect(result).toBe("orderFulfillmentService");
    });

    it("supports snakeCase pipeline operations", async () => {
      const code = 'export result = "orderFulfillmentService" |> snakeCase';
      const { typescript, result } = await compileAndEval<string>(code);

      expect(typescript).toContain('import { snakeCase } from "es-toolkit";');
      expect(result).toBe("order_fulfillment_service");
    });

    it("supports kebabCase pipeline operations", async () => {
      const code = 'export result = "Order Fulfillment Service" |> kebabCase';
      const { typescript, result } = await compileAndEval<string>(code);

      expect(typescript).toContain('import { kebabCase } from "es-toolkit";');
      expect(result).toBe("order-fulfillment-service");
    });

    it("supports pascalCase and capitalize pipeline operations", async () => {
      const code = 'export result = "hello world" |> pascalCase';
      const { typescript, result } = await compileAndEval<string>(code);

      expect(typescript).toContain('import { pascalCase } from "es-toolkit";');
      expect(result).toBe("HelloWorld");
    });

    it("chains Effect string combinators and es-toolkit string operations", async () => {
      const code =
        'export result = "   DeepMind FunkScript Pipeline   " |> trim |> slug';
      const { typescript, result } = await compileAndEval<string>(code);

      expect(typescript).toContain('import { String, pipe } from "effect";');
      expect(typescript).toContain(
        'import { kebabCase as slug } from "es-toolkit";',
      );
      expect(result).toBe("deep-mind-funk-script-pipeline");
    });
  });

  describe("math utilities with data-last calling conventions", () => {
    it("supports clamp in data-last pipelines", async () => {
      const code = "export result = 15 |> clamp(0, 10)";
      const { typescript, result } = await compileAndEval<number>(code);

      expect(typescript).toContain('import { clamp } from "es-toolkit";');
      expect(typescript).toContain("(__p) => clamp(__p, 0, 10)");
      expect(result).toBe(10);
    });

    it("supports clamp with negative bounds and in-range values", async () => {
      const code1 = "export result = -5 |> clamp(0, 10)";
      const { result: res1 } = await compileAndEval<number>(code1);
      expect(res1).toBe(0);

      const code2 = "export result = 7 |> clamp(0, 10)";
      const { result: res2 } = await compileAndEval<number>(code2);
      expect(res2).toBe(7);
    });

    it("supports round in data-last pipelines with precision argument", async () => {
      const code = "export result = 3.14159265 |> round(2)";
      const { typescript, result } = await compileAndEval<number>(code);

      expect(typescript).toContain('import { round } from "es-toolkit";');
      expect(typescript).toContain("(__p) => round(__p, 2)");
      expect(result).toBe(3.14);
    });

    it("supports round as a bare identifier in pipelines defaulting to 0 decimals", async () => {
      const code = "export result = 5.67 |> round";
      const { typescript, result } = await compileAndEval<number>(code);

      expect(typescript).toContain('import { round } from "es-toolkit";');
      expect(typescript).toContain("pipe(\n  5.67,\n  round\n)");
      expect(result).toBe(6);
    });

    it("supports inRange in data-last pipelines", async () => {
      const codeTrue = "export result = 5 |> inRange(0, 10)";
      const { result: resTrue } = await compileAndEval<boolean>(codeTrue);
      expect(resTrue).toBe(true);

      const codeFalse = "export result = 15 |> inRange(0, 10)";
      const { result: resFalse } = await compileAndEval<boolean>(codeFalse);
      expect(resFalse).toBe(false);
    });

    it("chains multiple math operations in a single pipeline", async () => {
      const code = "export result = 25.6789 |> clamp(0, 10) |> round(1)";
      const { typescript, result } = await compileAndEval<number>(code);

      expect(typescript).toContain(
        'import { clamp, round } from "es-toolkit";',
      );
      expect(result).toBe(10);

      const code2 = "export result = 5.6789 |> clamp(0, 10) |> round(2)";
      const { result: res2 } = await compileAndEval<number>(code2);
      expect(res2).toBe(5.68);
    });

    it("supports array math utilities in pipelines", async () => {
      const code = "export result = [10, 20, 30, 40] |> sum";
      const { typescript, result } = await compileAndEval<number>(code);

      expect(typescript).toContain('import { sum } from "es-toolkit";');
      expect(result).toBe(100);

      const codeMean = "export result = [10, 20, 30] |> mean";
      const { result: resMean } = await compileAndEval<number>(codeMean);
      expect(resMean).toBe(20);
    });
  });

  describe("timing helpers with data-last calling conventions", () => {
    it("supports debounce in data-last pipelines", async () => {
      const code = "export result = ((x: Number) => x * 2) |> debounce(100)";
      const { typescript, result } = await compileAndEval<any>(code);

      expect(typescript).toContain('import { debounce } from "es-toolkit";');
      expect(typescript).toContain("(__p) => debounce(__p, 100)");
      expect(typeof result).toBe("function");
    });

    it("supports throttle in data-last pipelines", async () => {
      const code = "export result = ((x: Number) => x * 2) |> throttle(50)";
      const { typescript, result } = await compileAndEval<any>(code);

      expect(typescript).toContain('import { throttle } from "es-toolkit";');
      expect(typescript).toContain("(__p) => throttle(__p, 50)");
      expect(typeof result).toBe("function");
    });
  });

  describe("ambient direct calls outside pipelines", () => {
    it("resolves es-toolkit functions called directly without manual imports", async () => {
      const code = `
export title = slug("Direct Call")
export clamped = clamp(15, 0, 10)
export rounded = round(1.2345, 2)
export result = "{title}:{clamped}:{rounded}"
`;
      const { typescript, result } = await compileAndEval<string>(code);

      expect(typescript).toContain(
        'import { clamp, kebabCase as slug, round } from "es-toolkit";',
      );
      expect(result).toBe("direct-call:10:1.23");
    });

    it("does not duplicate imports when user explicitly imports from es-toolkit", async () => {
      const code = `
import { clamp } from "es-toolkit"
export result = 15 |> clamp(0, 10)
`;
      const { typescript, result } = await compileAndEval<number>(code);

      const matches = typescript.match(/from "es-toolkit"/g);
      expect(matches?.length).toBe(1);
      expect(result).toBe(10);
    });
  });

  describe("strict zero-alias companion resolution for proven vs unproven receivers", () => {
    const compileOnly = (code: string) =>
      Effect.runPromise(compileString(code, "strict-pipeline.fun"));

    it.each(["Array.map", "map"])(
      "preserves contextual callback types through %s",
      async (outerMap) => {
        const source = `export result = [[1]] |> ${outerMap}((row) => row |> map((n) => n + 1))`;
        const checked = await Effect.runPromise(
          typeCheckSource(source, "contextual-pipeline.fun"),
        );
        expect(checked.success, checked.formattedOutput).toBe(true);

        const invalid = await Effect.runPromise(
          typeCheckSource(
            source.replace("n + 1", "n.toUpperCase()"),
            "contextual-pipeline.fun",
          ),
        );
        expect(invalid.diagnostics).toContainEqual(
          expect.objectContaining({
            code: 2339,
            message: expect.stringContaining("'number'"),
          }),
        );
      },
    );

    describe("Struct (pick / omit)", () => {
      it("resolves pick and omit for proven record literals, typed records, Record<K, V>, and unwrapped Option records", async () => {
        const literalCode = `
export result = { a: 1, b: 2, c: 3 } |> pick("a", "b") |> omit("b")
`;
        const compiled = await compileOnly(literalCode);
        expect(compiled.typescript).toContain('Struct.pick(["a", "b"])');
        expect(compiled.typescript).toContain('Struct.omit(["b"])');
        const checked = await Effect.runPromise(
          typeCheckSource(literalCode, "struct-literal.fun"),
        );
        expect(checked.success, checked.formattedOutput).toBe(true);

        const paramCode = `
export selectFields = (user: { name: String, age: Number, role: String }) =>
  user |> pick("name", "age") |> omit("age")

export selectMap = (scores: Record<String, Number>) =>
  scores |> pick("alice")
`;
        const compiledParams = await compileOnly(paramCode);
        expect(compiledParams.typescript).toContain(
          'Struct.pick(["name", "age"])',
        );
        expect(compiledParams.typescript).toContain('Struct.omit(["age"])');
        expect(compiledParams.typescript).toContain('Struct.pick(["alice"])');
        const checkedParams = await Effect.runPromise(
          typeCheckSource(paramCode, "struct-param.fun"),
        );
        expect(checkedParams.success, checkedParams.formattedOutput).toBe(true);

        const unwrappedCode = `
import { Option } from "effect"

export firstUser = (maybeUser: Option<{ name: String, role: String }>) =>
  maybeUser |> getOrThrow |> pick("name")
`;
        const compiledUnwrapped = await compileOnly(unwrappedCode);
        expect(compiledUnwrapped.typescript).toContain("Option.getOrThrow");
        expect(compiledUnwrapped.typescript).toContain('Struct.pick(["name"])');
      });

      it("rejects pick and omit on unproven (any / unknown) and non-record receivers", async () => {
        await expect(
          compileOnly(`export f = (x) => x |> pick("a")`),
        ).rejects.toThrow(
          "pick requires a proven record or Struct receiver type",
        );

        await expect(
          compileOnly(`export f = (x: Unknown) => x |> omit("a")`),
        ).rejects.toThrow(
          "omit requires a proven record or Struct receiver type",
        );

        await expect(
          compileOnly(`export f = (n: Number) => n |> pick("a")`),
        ).rejects.toThrow(
          "pick requires a proven record or Struct receiver type",
        );

        await expect(
          compileOnly(`export f = (arr: Array<Number>) => arr |> omit("a")`),
        ).rejects.toThrow(
          "omit requires a proven record or Struct receiver type",
        );

        await expect(
          compileOnly(
            `import { Option } from "effect"\nexport f = (opt: Option<Number>) => opt |> pick("a")`,
          ),
        ).rejects.toThrow(
          "pick requires a proven record or Struct receiver type",
        );
      });

      it("allows explicit Struct.pick and Struct.omit qualification on unproven receivers", async () => {
        const compiled = await compileOnly(`
export f = (x) => x |> Struct.pick(["a"])
export g = (x) => x |> Struct.omit("b")
`);
        expect(compiled.typescript).toContain('Struct.pick(["a"])');
        expect(compiled.typescript).toContain('Struct.omit(["b"])');
      });
    });

    describe("between and Number companion stages", () => {
      it("resolves between for proven Number and DateTime receivers", async () => {
        const code = `
import { DateTime } from "effect"

export numBetween = (score: Number, lo: Number, hi: Number) =>
  score |> between({ minimum: lo, maximum: hi })

export dtBetween = (t: DateTime.Utc, lo: DateTime.Utc, hi: DateTime.Utc) =>
  t |> between({ minimum: lo, maximum: hi })

export stepNum = (n: Number) =>
  n |> increment |> decrement
`;
        const compiled = await compileOnly(code);
        expect(compiled.typescript).toContain(
          "Number.between({ minimum: lo, maximum: hi })",
        );
        expect(compiled.typescript).toContain(
          "DateTime.between({ minimum: lo, maximum: hi })",
        );
        expect(compiled.typescript).toContain("Number.increment");
        expect(compiled.typescript).toContain("Number.decrement");

        const checked = await Effect.runPromise(
          typeCheckSource(code, "between-proven.fun"),
        );
        expect(checked.success, checked.formattedOutput).toBe(true);
      });

      it("rejects between, isLessThan, increment, and decrement on unproven or ambiguous receivers", async () => {
        await expect(
          compileOnly(`export f = (x) => x |> between(1, 10)`),
        ).rejects.toThrow(
          "between is ambiguous for this pipeline; write Number.between(...) or DateTime.between(...)",
        );

        await expect(
          compileOnly(`export f = (x: Unknown) => x |> between(1, 10)`),
        ).rejects.toThrow(
          "between is ambiguous for this pipeline; write Number.between(...) or DateTime.between(...)",
        );

        await expect(
          compileOnly(
            `import { DateTime } from "effect"\nexport f = (x: Number | DateTime.Utc, a: Number, b: Number) => x |> between(a, b)`,
          ),
        ).rejects.toThrow(
          "between is ambiguous for this pipeline; write Number.between(...) or DateTime.between(...)",
        );

        await expect(
          compileOnly(`export f = (x) => x |> isLessThan(5)`),
        ).rejects.toThrow(
          "isLessThan is ambiguous for this pipeline; write Number.isLessThan(...) or DateTime.isLessThan(...)",
        );

        await expect(
          compileOnly(`export f = (s: String) => s |> between("a", "z")`),
        ).rejects.toThrow(
          "only available for supported ordered types (Number, DateTime)",
        );

        await expect(
          compileOnly(`export f = (x) => x |> increment`),
        ).rejects.toThrow("increment requires a proven Number receiver type");

        await expect(
          compileOnly(`export f = (x: Unknown) => x |> decrement`),
        ).rejects.toThrow("decrement requires a proven Number receiver type");
      });
    });

    describe("Duration companion stages", () => {
      it("resolves Duration helpers only for proven Number receivers", async () => {
        const code = `
export d1 = 2 |> seconds
export d2 = (n: Number) => n |> millis
export d3 = (xs: Array<Number>) => xs |> length |> minutes
`;
        const compiled = await compileOnly(code);
        expect(compiled.typescript).toContain("Duration.seconds");
        expect(compiled.typescript).toContain("Duration.millis");
        expect(compiled.typescript).toContain("Duration.minutes");

        const checked = await Effect.runPromise(
          typeCheckSource(code, "duration-proven.fun"),
        );
        expect(checked.success, checked.formattedOutput).toBe(true);
      });

      it("rejects Duration helpers on unproven or non-Number receivers unless explicitly qualified", async () => {
        await expect(
          compileOnly(`export f = (x) => x |> seconds`),
        ).rejects.toThrow("seconds requires a proven Number receiver type");

        await expect(
          compileOnly(`export f = (x: Unknown) => x |> millis`),
        ).rejects.toThrow("millis requires a proven Number receiver type");

        await expect(
          compileOnly(`export f = (s: String) => s |> hours`),
        ).rejects.toThrow("hours requires a proven Number receiver type");

        const explicit = await compileOnly(
          `export f = (x: Number) => x |> Duration.seconds`,
        );
        expect(explicit.typescript).toContain("Duration.seconds");
      });
    });

    describe("es-toolkit stages", () => {
      it("resolves es-toolkit, DateTime.clamp, and Stream.debounce for proven receiver types", async () => {
        const code = `
import { DateTime, Stream } from "effect"

export s = (text: String) => text |> camelCase
export n = (val: Number) => val |> clamp(0, 10) |> round(1)
export total = (nums: Array<Number>) => nums |> sum
export debouncedFn = (action: (x: Number) => Number) => action |> debounce(100)
export clampedDt = (dt: DateTime.Utc, min: DateTime.Utc, max: DateTime.Utc) =>
  dt |> clamp({ minimum: min, maximum: max })
export debouncedStream = (stream: Stream.Stream<Number>) =>
  stream |> debounce("100 millis")
`;
        const compiled = await compileOnly(code);
        expect(compiled.typescript).toContain("camelCase");
        expect(compiled.typescript).toContain("clamp(__p, 0, 10)");
        expect(compiled.typescript).toContain("round(__p, 1)");
        expect(compiled.typescript).toContain("sum");
        expect(compiled.typescript).toContain("debounce(__p, 100)");
        expect(compiled.typescript).toContain("DateTime.clamp");
        expect(compiled.typescript).toContain("Stream.debounce");

        const checked = await Effect.runPromise(
          typeCheckSource(code, "es-toolkit-proven.fun"),
        );
        expect(checked.success, checked.formattedOutput).toBe(true);
      });

      it("rejects bare es-toolkit stages on unproven or mismatched receivers", async () => {
        await expect(
          compileOnly(`export f = (x) => x |> camelCase`),
        ).rejects.toThrow("camelCase requires a proven String receiver type");

        await expect(
          compileOnly(`export f = (x: Unknown) => x |> slug`),
        ).rejects.toThrow("slug requires a proven String receiver type");

        await expect(
          compileOnly(`export f = (n: Number) => n |> slug`),
        ).rejects.toThrow("slug requires a proven String receiver type");

        await expect(
          compileOnly(`export f = (x) => x |> clamp(0, 10)`),
        ).rejects.toThrow(
          "clamp is ambiguous for this pipeline; write Math.clamp(...) or DateTime.clamp(...)",
        );

        await expect(
          compileOnly(`export f = (x: Unknown) => x |> round(2)`),
        ).rejects.toThrow("round requires a proven Number receiver type");

        await expect(
          compileOnly(`export f = (s: String) => s |> inRange(0, 10)`),
        ).rejects.toThrow("inRange requires a proven Number receiver type");

        await expect(compileOnly(`export f = (x) => x |> sum`)).rejects.toThrow(
          "sum requires a proven Array receiver type",
        );

        await expect(
          compileOnly(`export f = (x) => x |> debounce(100)`),
        ).rejects.toThrow(
          "debounce is ambiguous for this pipeline; write Stream.debounce(...) or type the receiver as a function",
        );

        await expect(
          compileOnly(`export f = (n: Number) => n |> throttle(50)`),
        ).rejects.toThrow(
          "throttle is ambiguous for this pipeline; write Stream.throttle(...) or type the receiver as a function",
        );
      });

      it("allows explicit Math.clamp and String.slug qualification on unproven receivers", async () => {
        const compiled = await compileOnly(`
export f = (x) => x |> Math.clamp(0, 10)
export g = (x) => x |> String.slug
`);
        expect(compiled.typescript).toContain("(__p) => clamp(__p, 0, 10)");
        expect(compiled.typescript).toContain("kebabCase as slug");
      });
    });
  });
});
