import { describe, it, expect } from "vitest";
import { Effect, Option, Schema } from "effect";
import path from "node:path";
import {
  compileString,
  checkString,
  CompilerError,
  TypeScriptCompilationContext,
} from "../src/compiler.js";
import { Lexer } from "../src/lexer/lexer.js";
import { Parser } from "../src/parser/parser.js";
import { createElaboratedEmitter } from "../src/compiler/elaborate.js";
import {
  typeCheckSource,
  typeCheckVirtualFiles,
} from "../src/compiler/check.js";
import {
  compile,
  expectCompileError,
  execute,
  evalTypescript,
} from "./helpers/index.js";

describe("FunkScript Compiler", () => {
  it("preserves source diagnostics when comments resemble AssemblyScript blocks", () => {
    const source = "// as {\nx = )";
    const compiled = Effect.runSync(Effect.flip(compileString(source)));
    const checked = Effect.runSync(Effect.flip(checkString(source)));
    expect(compiled.source).toBe(source);
    expect(compiled.format()).toEqual(checked.format());
    expect(compiled.span?.start.line).toBe(2);
  });

  it("returns shorthand records directly from inline arrows", async () => {
    const mod = await execute(`
export createUser = (name: String, email: String) => { name, email }
export single = (name: String) => { name }
export mixed = (name: String) => { name, active: true }
export nested = (name: String) => [name] |> map((value) => { value })
`);
    expect(mod.createUser("Ada", "ada@example.com")).toEqual({
      name: "Ada",
      email: "ada@example.com",
    });
    expect(mod.single("Ada")).toEqual({ name: "Ada" });
    expect(mod.mixed("Ada")).toEqual({ name: "Ada", active: true });
    expect(mod.nested("Ada")).toEqual([{ value: "Ada" }]);
  });

  it("reuses a compilation context across different source files", async () => {
    const context = new TypeScriptCompilationContext("first.fun");
    const first = await Effect.runPromise(
      compileString("export first = 1", "first.fun", {
        context,
        sourcemap: false,
      }),
    );
    const second = await Effect.runPromise(
      compileString('export second = "ok"', "second.fun", {
        context,
        sourcemap: false,
      }),
    );
    expect(first.typescript).toContain("export const first = 1;");
    expect(second.typescript).toContain('export const second = "ok";');
  });

  it("compiles basic bindings and arithmetic", async () => {
    const code = `
export name = "Ada"
export age = 36
export nextAge = age + 1
`.trim();

    const res = await compile(code);
    expect(res.typescript).toContain(`export const name = "Ada";`);
    expect(res.typescript).toContain(`export const age = 36;`);
    expect(res.typescript).toContain(`export const nextAge = age + 1;`);
  });

  it("preserves numeric separators while evaluating their numeric value", async () => {
    const result = await compile("export total = 110_110 + 0.5_0");
    expect(result.typescript).toContain("110_110");
    expect(result.typescript).toContain("0.5_0");
  });

  it("uses Effect v4 Number.is* comparison names without legacy aliases", async () => {
    const result = await compile("export valid = 5 |> isGreaterThan(3)");
    expect(result.typescript).toContain("Number.isGreaterThan(3)");
    expect(result.typescript).not.toContain("Number.greaterThan");
  });

  it("emits native ordering operators for number comparisons", async () => {
    const result = await compile("export valid = 5 >= 3 and 2 < 4");
    expect(result.typescript).toContain("5 >= 3 && 2 < 4");
  });

  it("rejects native ordering operators for strings with an Effect Order diagnostic and doc link", async () => {
    const code = "export valid = (left: String, right: String) => left < right";
    const failure = await expectCompileError(
      code,
      "< is only available for numbers; this operand has type string. Use Order.isLessThan(String.Order)(...) or an explicit domain Order. See docs/syntax.md#42-equality-and-comparisons.",
    );

    expect((failure as any).span).toMatchObject({
      start: { offset: 48, line: 1, column: 49 },
      end: { offset: 48, line: 1, column: 49 },
    });
  });

  it("rejects unknown values in native ordering operators", async () => {
    await expectCompileError(
      "export valid = (value: Unknown) => value >= 0",
      ">= is only available for numbers; this operand has type unknown",
    );
  });

  it("suggests inclusive Effect predicates for inclusive operators", async () => {
    for (const [operator, method] of [
      [">=", "isGreaterThanOrEqualTo"],
      ["<=", "isLessThanOrEqualTo"],
    ]) {
      await expect(
        Effect.runPromise(
          compileString(
            `export invalid = (value: String) => value ${operator} "x"`,
          ),
        ),
      ).rejects.toThrow(`Order.${method}(String.Order)`);
    }
  });

  it("infers pipeline companions in funx files", async () => {
    const source =
      "ts { declare function numbers(): ReadonlyArray<number> }\nexport result = numbers() |> map((x) => x + 1)";
    const result = await Effect.runPromise(
      compileString(source, "inference.funx"),
    );
    expect(result.typescript).toContain("Array.map");
  });

  it("resolves bare pipeline stages on ReadonlyArray annotations", async () => {
    const source =
      "export result = (numbers: ReadonlyArray<Number>) => numbers |> map((x) => x + 1)";
    const result = await Effect.runPromise(
      compileString(source, "readonly-array.fun"),
    );
    expect(result.typescript).toContain("Array.map");
  });

  it("rejects ambiguous pipeline stages on mixed unions with receiver hints", async () => {
    const source =
      "ts { declare const value: ReadonlyArray<number> | string }\nexport result = value |> map((x) => x)";
    await expect(
      Effect.runPromise(compileString(source, "union.fun")),
    ).rejects.toThrow(
      "map is ambiguous for this pipeline; the receiver type string | readonly number[] matches Array. Write Array.map(...) explicitly or narrow the receiver.",
    );
    const optional =
      "ts { declare const value: import('effect').Option.Option<number> | undefined }\nexport result = value |> map((x) => x)";
    await expect(
      Effect.runPromise(compileString(optional, "optional-union.fun")),
    ).rejects.toThrow(
      "matches Option. Write Option.map(...) explicitly or narrow the receiver (or lift nullable JS values with fromNullishOr(...) first).",
    );
  });

  it("enforces numeric ordering in funx files", async () => {
    const result = await Effect.runPromise(
      compileString("export valid = 1 < 2", "comparison.funx"),
    );
    expect(result.typescript).toContain("1 < 2");
    await expect(
      Effect.runPromise(
        compileString('export invalid = "a" < "b"', "comparison.funx"),
      ),
    ).rejects.toThrow("< is only available for numbers");
  });

  it("preserves checker facts across comparison, pipeline, and interop passes", async () => {
    const code = `
ts { declare function nativeValue(): Promise<number | null> }
values = [1, 2]
export result = effect {
  value <- js nativeValue()
  => values |> Array.filter((n: Number) => n > 0)
}
`.trim();
    const result = await Effect.runPromise(
      compileString(code, "mixed-checks.fun"),
    );
    expect(result.typescript).toContain(
      "__funkscriptJs(() => nativeValue(), true)",
    );
    expect(result.typescript).toContain("Array.filter");
    expect(result.typescript).toContain("n > 0");
  });

  it("compiles lambdas and pipelines", async () => {
    const code = `
export add = (a: Number, b: Number) => a + b
export res = 5 |> add(10, _)
`.trim();

    const res = await Effect.runPromise(compileString(code));
    expect(res.typescript).toContain(`import { pipe } from "effect";`);
    expect(res.typescript).toContain(
      `export const add = (a: number, b: number) => a + b;`,
    );
    expect(res.typescript).toContain(`(__p) => add(10, __p)`);
  });

  it("compiles export default declarations", async () => {
    const resId = await Effect.runPromise(
      compileString("App = 1\nexport default App"),
    );
    expect(resId.typescript).toContain("export default App;");

    const resArrow = await Effect.runPromise(
      compileString("export default () => <div />", "app.funx"),
    );
    expect(resArrow.typescript).toContain("export default () => <div />;");

    const resLit = await Effect.runPromise(compileString("export default 42"));
    expect(resLit.typescript).toContain("export default 42;");
  });

  it("auto-resolves mapError as an Effect pipeline stage", async () => {
    const code = `export safe = Effect.fail("network") |> mapError((reason) => "mapped")`;

    const res = await Effect.runPromise(compileString(code));
    expect(res.typescript).toContain(`Effect.mapError((reason) => "mapped")`);

    const checked = await Effect.runPromise(
      typeCheckSource(code, "map-error.fun"),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);
  });

  it("rejects removed Effect aliases and suggests canonical names", async () => {
    for (const [source, replacement] of [
      [
        'export value = Effect.catchAll(Effect.fail("no"), (err) => Effect.succeed(err))',
        "Effect.catch",
      ],
      ["export value = Effect.fork(Effect.succeed(1))", "Effect.forkChild"],
      ["export value = Effect.succeed(1) |> fork", "forkChild"],
      [
        'export value = Effect.fail("no") |> catchAll((err) => Effect.succeed(err))',
        "catch",
      ],
    ] as const) {
      await expect(Effect.runPromise(compileString(source))).rejects.toThrow(
        replacement,
      );
    }
  });

  it("preserves locally bound functions named like removed aliases", async () => {
    const source = `
catchAll = (input) => input
fork = (input) => input
export value = Effect.succeed(1) |> catchAll |> fork
`.trim();
    const result = await Effect.runPromise(compileString(source));
    expect(result.typescript).toContain("catchAll,\n  fork");
  });

  it("resolves Schedule and Layer stages from their proven sources", async () => {
    const source = `
export schedule = Schedule.recurs(1) |> map((metadata) => metadata.output)
export layer = Layer.empty |> fresh
`.trim();
    const result = await Effect.runPromise(compileString(source));
    expect(result.typescript).toContain(
      "Schedule.map((metadata) => metadata.output)",
    );
    expect(result.typescript).toContain("Layer.fresh");
    const checked = await Effect.runPromise(
      typeCheckSource(source, "schedule-layer.fun"),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);
  });

  it("resolves Stream stages from a proven Stream source", async () => {
    const source = `export values = Stream.succeed(1) |> map((value) => value + 1) |> flatMap((value) => Stream.succeed(value))`;
    const result = await Effect.runPromise(compileString(source));
    expect(result.typescript).toContain("Stream.map((value) => value + 1)");
    expect(result.typescript).toContain(
      "Stream.flatMap((value) => Stream.succeed(value))",
    );
    const checked = await Effect.runPromise(
      typeCheckSource(source, "stream.fun"),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);
  });

  it("resolves schema-to-schema combinators from a proven Schema source", async () => {
    const source = `export Named = Schema.String |> annotate({ title: "Name" })`;
    const result = await Effect.runPromise(compileString(source));
    expect(result.typescript).toContain(`Schema.annotate({ title: "Name" })`);
    const checked = await Effect.runPromise(
      typeCheckSource(source, "schema-pipeline.fun"),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);
  });

  it("keeps Schema companion resolution for primitive and container schema sources", async () => {
    const schemas = [
      "Schema.String",
      "Schema.Number",
      "Schema.Boolean",
      "Schema.BigInt",
      "Schema.Array(Schema.String)",
      "Schema.Struct({ a: Schema.String })",
      "Schema.Union([Schema.String, Schema.Number])",
    ];
    for (const schema of schemas) {
      const result = await Effect.runPromise(
        compileString(
          `export Named = ${schema} |> annotate({ title: "Name" })`,
        ),
      );
      expect(result.typescript, schema).toContain(
        `Schema.annotate({ title: "Name" })`,
      );
    }
  });

  it("auto-resolves Effect operations, including names shared with Array, in Effect pipelines", async () => {
    const code = `
export transformed =
  Effect.succeed(1)
  |> map((value) => value + 1)
  |> flatMap((value) => Effect.succeed(value * 2))
  |> as("done")
  |> timeout("1 second")
`.trim();

    const res = await Effect.runPromise(compileString(code));
    expect(res.typescript).toContain(`Effect.map((value) => value + 1)`);
    expect(res.typescript).toContain(
      `Effect.flatMap((value) => Effect.succeed(value * 2))`,
    );
    expect(res.typescript).toContain(`Effect.as("done")`);
    expect(res.typescript).toContain(`Effect.timeout("1 second")`);

    const checked = await Effect.runPromise(
      typeCheckSource(code, "effect-pipeline.fun"),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);
  });

  it("uses a proven array source to resolve an otherwise ambiguous bare operation", async () => {
    const res = await Effect.runPromise(
      compileString(`export values = [1, 2] |> map((value) => value + 1)`),
    );
    expect(res.typescript).toContain(`Array.map((value) => value + 1)`);
  });

  it("proves companion modules through local pipeline bindings", async () => {
    const res = await Effect.runPromise(
      compileString(
        `
export value = Option.some(1)
export mapped = value |> map((item) => item + 1)
`.trim(),
      ),
    );
    expect(res.typescript).toContain(`Option.map((item) => item + 1)`);
    const checked = await Effect.runPromise(
      typeCheckSource(
        `
export value = Option.some(1)
export mapped = value |> map((item) => item + 1)
`.trim(),
        "option-binding.fun",
      ),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);
  });

  it("uses TypeScript inference for a pipeline source returned by a function", async () => {
    const source =
      "export make = () => Option.some(1)\nexport mapped = make() |> map((item) => item + 1)";
    const result = await Effect.runPromise(
      compileString(source, "function-result.fun"),
    );
    expect(result.typescript).toContain("Option.map((item) => item + 1)");
  });

  it("uses TypeScript inference for an imported pipeline source", async () => {
    const source =
      'import { importedOption } from "./fixtures/pipeline-companion-source.js"\nexport mapped = importedOption |> map((item) => item + 1)';
    const result = await Effect.runPromise(
      compileString(source, "tests/imported-pipeline.fun"),
    );
    expect(result.typescript).toContain("Option.map((item) => item + 1)");
  });

  it("reports an actionable diagnostic for an unproven ambiguous bare operation", async () => {
    await expect(
      Effect.runPromise(
        compileString(`export apply = (value) => value |> map((item) => item)`),
      ),
    ).rejects.toThrow(
      "map is ambiguous for this pipeline; the receiver type does not prove a companion. Type or decode the receiver, or write a qualified stage such as Array.map(...), Effect.map(...), or Option.map(...).",
    );
  });

  it("compiles pipeline placeholder binary, member, unary, and logical expressions", async () => {
    const code = `
export resAdd = 5 |> (_ + 1)
export resMember = user |> _.profile.name
export resUnary = true |> not _
export resLogical = 7 |> (_ #= 7 and _ #! 0)
export resChained = 5 |> (_ + 1) |> (_ * 2)
`.trim();

    const res = await compile(code);
    expect(res.typescript).toContain(`import { pipe } from "effect";`);
    expect(res.typescript).toContain(`pipe(\n  5,\n  (__p) => __p + 1\n)`);
    expect(res.typescript).toContain(
      `pipe(\n  user,\n  (__p) => __p.profile.name\n)`,
    );
    expect(res.typescript).toContain(`pipe(\n  true,\n  (__p) => !__p\n)`);
    expect(res.typescript).toContain(
      `pipe(\n  7,\n  (__p) => __p === 7 && __p !== 0\n)`,
    );
    expect(res.typescript).toContain(
      `pipe(\n  5,\n  (__p) => __p + 1,\n  (__p) => __p * 2\n)`,
    );

    const evaluated = evalTypescript(res.typescript, {
      scope: { user: { profile: { name: "Alice" } } },
    }).exports;
    expect(evaluated.resAdd).toBe(6);
    expect(evaluated.resMember).toBe("Alice");
    expect(evaluated.resUnary).toBe(false);
    expect(evaluated.resLogical).toBe(true);
    expect(evaluated.resChained).toBe(12);
  });

  it("compiles record schemas and tagged union schemas", async () => {
    const code = `
export schema User = {
  id: String
  name: String
}

export schema Shape =
  | Circle(radius: Number)
  | Rect(width: Number, height: Number)
  | Point
`.trim();

    const res = await Effect.runPromise(compileString(code));
    expect(res.typescript).toContain(`import { Data, Schema } from "effect";`);
    expect(res.typescript).toContain(`export const User = Schema.Struct({`);
    expect(res.typescript).toContain(`id: Schema.String`);
    expect(res.typescript).toContain(`export type Shape = Data.TaggedEnum<{`);
    expect(res.typescript).toContain(`Circle: { readonly radius: number }`);
    expect(res.typescript).toContain(
      `export const Point: Shape & { readonly _tag: "Point" } = $Shape.Point();`,
    );
    expect(res.typescript).toContain(
      `export const Shape = Schema.TaggedUnion({`,
    );
    expect(res.typescript).toContain(`Circle: { radius: Schema.Number }`);
    expect(res.typescript).toContain(`Point: {}`);
    expect(res.typescript).not.toContain("ShapeFromUnknown");
  });

  it("decodes tagged unions through their emitted Schema companion", async () => {
    const source = `
export schema Shape =
  | Circle(radius: Number)
  | Rect(width: Number, height: Number)
  | Point

export schema Drawing = { shape: Shape }
`.trim();

    const mod = await execute(source);

    expect(Schema.decodeUnknownSync(mod.Shape)({ _tag: "Point" })).toEqual({
      _tag: "Point",
    });
    expect(
      Schema.decodeUnknownSync(mod.Shape)({ _tag: "Circle", radius: 2 }),
    ).toEqual({
      _tag: "Circle",
      radius: 2,
    });
    expect(() =>
      Schema.decodeUnknownSync(mod.Shape)({ _tag: "Circle", radius: "2" }),
    ).toThrow();
    expect(() =>
      Schema.decodeUnknownSync(mod.Shape)({ _tag: "Unknown" }),
    ).toThrow();
    expect(
      Schema.decodeUnknownSync(mod.Drawing)({
        shape: { _tag: "Rect", width: 3, height: 4 },
      }),
    ).toEqual({
      shape: { _tag: "Rect", width: 3, height: 4 },
    });
    expect(() =>
      Schema.decodeUnknownSync(mod.Drawing)({
        shape: { _tag: "Rect", width: 3 },
      }),
    ).toThrow();
  });

  it("emits runtime suspended codecs for mutually recursive tagged unions", async () => {
    const source = `
export schema A =
  | ToB(value: B)
  | DoneA

export schema B =
  | ToA(value: A)
  | DoneB
`.trim();

    const res = await compile(source);
    expect(res.typescript).toContain("export type A = Data.TaggedEnum<{");
    expect(res.typescript).toContain(
      "export const A: Schema.Codec<A, unknown> = Schema.TaggedUnion({",
    );
    expect(res.typescript).toContain(
      "Schema.suspend((): Schema.Codec<B, unknown> => B)",
    );

    const checked = await Effect.runPromise(
      typeCheckSource(source, "mutually-recursive-tagged.fun"),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);

    const mod = await execute(source);
    const decodeA = Schema.decodeUnknownSync(mod.A);
    expect(
      decodeA({
        _tag: "ToB",
        value: { _tag: "ToA", value: { _tag: "DoneA" } },
      }),
    ).toEqual({
      _tag: "ToB",
      value: { _tag: "ToA", value: { _tag: "DoneA" } },
    });
    expect(() =>
      decodeA({ _tag: "ToB", value: { _tag: "Invalid" } }),
    ).toThrow();
  });

  it("defers forward references in tagged-union variant fields", async () => {
    const source = `
export schema VoteEvent =
  | Selected(country: Country)
  | Cleared

export schema Country = { code: String, likes: Number }
`.trim();

    const res = await compile(source);
    expect(res.typescript).toContain("country: Schema.suspend(() => Country)");

    const checked = await Effect.runPromise(
      typeCheckSource(source, "forward-tagged.fun"),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);

    const mod = await execute(source);
    expect(
      Schema.decodeUnknownSync(mod.VoteEvent)({
        _tag: "Selected",
        country: { code: "BG", likes: 1 },
      }),
    ).toEqual({
      _tag: "Selected",
      country: { code: "BG", likes: 1 },
    });
  });

  it("emits runtime suspended codecs for recursive tagged unions", async () => {
    const source = `
export schema Json =
  | Arr(items: Array<Json>)
  | Null
`.trim();

    const res = await compile(source);
    expect(res.typescript).toContain("export type Json = Data.TaggedEnum<{");
    expect(res.typescript).toContain(
      "export const Json: Schema.Codec<Json, unknown> = Schema.TaggedUnion({",
    );
    expect(res.typescript).toContain(
      "Schema.suspend((): Schema.Codec<Json, unknown> => Json)",
    );

    const checked = await Effect.runPromise(
      typeCheckSource(source, "recursive-tagged.fun"),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);

    const mod = await execute(source);
    const decodeJson = Schema.decodeUnknownSync(mod.Json);
    expect(
      decodeJson({
        _tag: "Arr",
        items: [{ _tag: "Null" }, { _tag: "Arr", items: [] }],
      }),
    ).toEqual({
      _tag: "Arr",
      items: [{ _tag: "Null" }, { _tag: "Arr", items: [] }],
    });
    expect(() =>
      decodeJson({ _tag: "Arr", items: [{ _tag: "Bad" }] }),
    ).toThrow();
  });

  it("preserves the specific tagged variant returned by constructors", async () => {
    const source = `
export schema Shape =
  | Circle(radius: Number)
  | Rect(width: Number, height: Number)
  | Point
schema Extract = { name: String }
export radius = Circle(2).radius
export tag = Point._tag
export circleResult = match Circle(2)
  | Circle(r) => r
  | Rect(w, _) => w
  | Point => 0
export schema Box<A> =
  | Full(value: A)
  | Empty
export contents = Full("hello").value
export boxResult = match Full(5)
  | Full(value) => value + 1
  | Empty => 0
box = Full(10)
export aliasResult = match box
  | Full(value) => value + 1
  | Empty => 0
export pipedResult = Full(8) |> match
  | Full(value) => value + 1
  | Empty => 0
export localResult = () =>
  localBox = Full(12)
  => match localBox
    | Full(value) => value + 1
    | Empty => 0
export effectResult = effect {
  value <- Effect.sync(() => Full(20))
  => match value
    | Full(content) => content + 1
    | Empty => 0
}
produce = (n: Number) => Full(n)
export functionResult = match produce(30)
  | Full(value) => value + 1
  | Empty => 0
`;
    const checked = await Effect.runPromise(
      typeCheckSource(source, "variant-precision.fun"),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);
    const checkedTsx = await Effect.runPromise(
      typeCheckSource(source, "variant-precision.funx"),
    );
    expect(checkedTsx.success, checkedTsx.formattedOutput).toBe(true);
    const values = await execute(source);
    expect(values.radius).toBe(2);
    expect(values.tag).toBe("Point");
    expect(values.contents).toBe("hello");
    expect(values.circleResult).toBe(2);
    expect(values.boxResult).toBe(6);
    expect(values.aliasResult).toBe(11);
    expect(values.pipedResult).toBe(9);
    expect(values.localResult()).toBe(13);
    expect(await Effect.runPromise(values.effectResult)).toBe(21);
    expect(values.functionResult).toBe(31);
    const invalid = await Effect.runPromise(
      typeCheckSource(
        `
schema Box<A> =
  | Full(value: A)
  | Empty
export bad = match Full("text")
  | Full(value) => value - 1
  | Empty => 0
`,
        "invalid-variant-match.fun",
      ),
    );
    expect(invalid.success).toBe(false);
  });

  it("matches imported tagged constructors across all variants", async () => {
    const files = {
      "shapes.fun": `export schema Shape =
  | Circle(radius: Number)
  | Rect(width: Number)`,
      "app.fun": `import { Shape, Circle, Rect } from "./shapes.js"
export describe = match Circle(2)
  | Circle(radius) => radius
  | Rect(width) => width`,
    };
    const result = await Effect.runPromise(
      typeCheckVirtualFiles(files, {
        compilerOptions: { rootDir: process.cwd() },
      }),
    );
    expect(result.success, result.formattedOutput).toBe(true);
  });

  it("does not impose a local union on an unrelated foreign match", async () => {
    const source = `
schema Shape =
  | Circle(radius: Number)
  | Rect(width: Number)
ts { declare function getForeign(): { _tag: "Circle"; radius: string } | { _tag: "Rect"; width: string }; }
export describe = match getForeign()
  | Circle(radius) => radius
  | Rect(width) => width
`;
    const result = await Effect.runPromise(
      typeCheckSource(source, "foreign-match.fun"),
    );
    expect(result.success, result.formattedOutput).toBe(true);
  });

  it("matches imported generic variants with inferred payload types", async () => {
    const files = {
      "box.fun": `export schema Box<A> =
  | Full(value: A)
  | Empty`,
      "app.fun": `import type { Box } from "./box.js"
import { Full, Empty } from "./box.js"
export result = Full(5) |> match
  | Full(value) => value + 1
  | Empty => 0`,
    };
    const result = await Effect.runPromise(
      typeCheckVirtualFiles(files, {
        compilerOptions: { rootDir: process.cwd() },
      }),
    );
    expect(result.success, result.formattedOutput).toBe(true);
  });

  it("matches imported constructors without importing their parent union", async () => {
    const files = {
      "box.fun": `export schema Box<A> =
  | Full(value: A)
  | Empty
export makeBox = (value: Number) => Full(value)`,
      "app.fun": `import { Full, Empty, makeBox } from "./box.js"
export result = Full("hello") |> match
  | Full(value) => value + "!"
  | Empty => "empty"
export made = match makeBox(5)
  | Full(value) => value + 1
  | Empty => 0`,
    };
    const result = await Effect.runPromise(
      typeCheckVirtualFiles(files, {
        compilerOptions: { rootDir: process.cwd() },
      }),
    );
    expect(result.success, result.formattedOutput).toBe(true);
    const tsx = await Effect.runPromise(
      typeCheckVirtualFiles(
        { "box.fun": files["box.fun"], "app.funx": files["app.fun"] },
        { compilerOptions: { rootDir: process.cwd() } },
      ),
    );
    expect(tsx.success, tsx.formattedOutput).toBe(true);
    const invalid = await Effect.runPromise(
      typeCheckVirtualFiles(
        {
          ...files,
          "app.fun": files["app.fun"].replace('value + "!"', "value - 1"),
        },
        { compilerOptions: { rootDir: process.cwd() } },
      ),
    );
    expect(invalid.success).toBe(false);
    const reexported = await Effect.runPromise(
      typeCheckVirtualFiles(
        {
          ...files,
          "barrel.fun": 'export { Full, Empty, makeBox } from "./box.js"',
          "app.fun": files["app.fun"].replace('"./box.js"', '"./barrel.js"'),
        },
        { compilerOptions: { rootDir: process.cwd() } },
      ),
    );
    expect(reexported.success, reexported.formattedOutput).toBe(true);
  });

  it("destructures imported tagged-union variants by field name", async () => {
    const messages = `export schema AppMessage =
  | AuthSucceeded(user: String, token: String)
  | CountUpdated(count: Number)
  | Empty
export makeAuth = (user: String, token: String) => AuthSucceeded(user, token)`;
    const app = `import { AppMessage, AuthSucceeded, CountUpdated, Empty, makeAuth } from "./messages.js"
export describe = (message: AppMessage) =>
  match message
    | AuthSucceeded(user, token) => user #! token
    | CountUpdated(count) => count > 0
    | Empty => false
export describeMade = match makeAuth("u", "t")
  | AuthSucceeded(user, token) => user #! token
  | CountUpdated(count) => count > 0
  | Empty => false`;
    const files = {
      "messages.fun": messages,
      "app.fun": app,
      "barrel.fun":
        'export { AppMessage, AuthSucceeded, CountUpdated, Empty, makeAuth } from "./messages.js"',
    };
    const appFromBarrel = app.replace('"./messages.js"', '"./barrel.js"');
    const result = await Effect.runPromise(
      typeCheckVirtualFiles(
        { ...files, "app.fun": appFromBarrel },
        { compilerOptions: { rootDir: process.cwd() } },
      ),
    );
    expect(result.success, result.formattedOutput).toBe(true);

    const virtualSources = new Map(
      Object.entries(files).map(([name, source]) => [
        path.resolve(name),
        source,
      ]),
    );
    const compiled = await Effect.runPromise(
      compileString(appFromBarrel, path.resolve("app.fun"), {
        sourcemap: false,
        virtualSources,
      }),
    );
    expect(compiled.typescript).not.toContain("Object.values(__match");
    expect(compiled.typescript).toContain("user: user");
    expect(compiled.typescript).toContain("token: token");
    expect(compiled.typescript).toContain("count: count");
  });

  it("emits Array schemas for fields in Schema.Struct", async () => {
    const res = await compile(`export schema Items = { items: Array<String> }`);
    expect(res.typescript).toContain(`items: Schema.Array(Schema.String)`);

    const { Items } = evalTypescript(res.typescript).exports;
    const { Schema } = await import("effect");
    expect(Schema.decodeUnknownSync(Items)({ items: ["a", "b"] })).toEqual({
      items: ["a", "b"],
    });
  });

  it("compiles canonical fromTs schemas for TypeScript types and structural schema declarations", async () => {
    const code = `
import { fromTs } from "funkscript/schema"

ts { type UserType = { id: string } }
export User = fromTs(UserType)
export schema Config = { timeout: Number }
`.trim();

    const res = await compile(code);
    expect(res.typescript).toContain(`import { Schema } from "effect";`);
    expect(res.typescript).toContain(
      `export const User = $funkscriptCallableSchema(Schema.Struct({`,
    );
    expect(res.typescript).toContain(`export type User = typeof User.Type;`);
    expect(res.typescript).not.toContain("UserFromUnknown");
    expect(res.typescript).toContain(`export const Config = Schema.Struct({`);
    expect(res.typescript).toContain(`timeout: Schema.Number`);

    const { Config, User } = evalTypescript(res.typescript).exports;
    expect(Schema.decodeUnknownSync(Config)({ timeout: 5000 })).toEqual({
      timeout: 5000,
    });
    expect(User({ id: "u1" })).toEqual({ id: "u1" });
  });

  it("compiles 'js' keyword for interop (export js and effect ingress)", async () => {
    const code = `
export js fetchUser = (id: String) =>
  effect {
    res <- js fetch("https://api.com/users/" + id)
    payload <- js res.json()
    => payload

  }
export runPromiseTest = fetchUser("123") |> runPromise
`.trim();

    const res = await Effect.runPromise(compileString(code));
    expect(res.typescript).toContain(
      `import { Effect, Schema, pipe } from "effect";`,
    );
    expect(res.typescript).toContain(
      `export const fetchUser = async (id: string) => {`,
    );
    expect(res.typescript).toContain(
      `id = Schema.decodeUnknownSync(Schema.String)(id);`,
    );
    expect(res.typescript).toContain(
      `const res = yield* __funkscriptJs(() => fetch("https://api.com/users/" + id), false);`,
    );
    expect(res.typescript).toContain(
      `const payload = yield* __funkscriptJs(() => res.json(), "unknown");`,
    );
    expect(res.typescript).toContain(`Effect.runPromise`);
  });

  it("compiles 'runPromise' and 'runSync' pipeline runners to Effect runners", async () => {
    const code = `
import { Effect } from "effect"

export eff = Effect.succeed(42)
export testPromiseBare = eff |> runPromise
export testSyncBare = eff |> runSync
`.trim();

    const res = await Effect.runPromise(compileString(code));
    expect(res.typescript).toContain(
      `export const testPromiseBare = pipe(\n  eff,\n  Effect.runPromise\n);`,
    );
    expect(res.typescript).toContain(
      `export const testSyncBare = pipe(\n  eff,\n  Effect.runSync\n);`,
    );
  });

  it.each(["runPromise", "runSync", "Effect.runPromise", "Effect.runSync"])(
    "rejects the empty pipeline runner %s()",
    async (runner) => {
      await expect(
        Effect.runPromise(
          compileString(`export result = Effect.succeed(42) |> ${runner}()`),
        ),
      ).rejects.toThrow(`Use |> ${runner} instead`);
    },
  );

  it.each(["retry", "Effect.retry"])("rejects max on %s", async (retry) => {
    await expect(
      Effect.runPromise(
        compileString(
          `export result = apiCall |> ${retry}({ backoff: "1 second", max: 1, times: 2 })`,
        ),
      ),
    ).rejects.toThrow("Use 'times' instead");
  });

  it.each([
    ['backoff: "1 second", jitter: flag', "literal true or false"],
    ['backoff: "1 second", schedule: custom', "either 'backoff' or 'schedule'"],
    ["jitter: false", "requires 'backoff'"],
    ['backoff: "1 second", max: 3', "Use 'times' instead"],
  ])("rejects invalid retry options %s", async (options, message) => {
    await expect(
      Effect.runPromise(
        compileString(`export result = apiCall |> retry({ ${options} })`),
      ),
    ).rejects.toThrow(message);
  });

  it("respects destructured and local pipeline runner bindings", async () => {
    const { typescript } = await Effect.runPromise(
      compileString(
        `
{ runSync } = helpers
export run = (input) =>
  runPromise = (x) => x
  => input |> runSync |> runPromise
`.trim(),
      ),
    );
    expect(typescript).not.toContain("Effect.run");
    expect(typescript).toContain("runSync,");
  });

  it("preserves user-defined runner and retry functions", async () => {
    const { typescript } = await Effect.runPromise(
      compileString(
        `
runSync = () => (x) => x
retry = (opts) => (x) => x
export result = 42 |> runSync() |> retry({ backoff: "1 second", max: 1 })
`.trim(),
      ),
    );
    expect(typescript).toContain("runSync()");
    expect(typescript).toContain("max: 1");
    expect(typescript).not.toContain("Effect.");
  });

  it("rejects the removed js pipeline alias with its replacement", async () => {
    await expect(
      Effect.runPromise(
        compileString("export value = Effect.succeed(1) |> js"),
      ),
    ).rejects.toThrow("use |> runPromise");
  });

  it("uses TypeScript return types to normalize nullable js results to Option", async () => {
    const code = `
ts {
declare function nullableNative(): Promise<string | null | undefined>
declare function requiredNative(): Promise<string>
declare function untrustedNative(): Promise<any>
}

export nullable = effect {
  value <- js nullableNative()
  => value
}

export required = effect {
  value <- js requiredNative()
  => value
}

export untrusted = effect {
  value <- js untrustedNative()
  => value
}
ts {
type IsUnknown<T> = unknown extends T ? ([keyof T] extends [never] ? true : false) : false;
type AssertUnknown<T extends true> = T;
type UntrustedResult = AssertUnknown<IsUnknown<Effect.Success<typeof untrusted>>>;
}
`.trim();

    const res = await Effect.runPromise(
      compileString(code, "native-interop.fun"),
    );
    expect(res.typescript).toContain(
      'import { jsInterop as __funkscriptJs } from "funkscript/js";',
    );
    expect(res.typescript).not.toContain("class JsInteropError extends Error");
    expect(res.typescript).toContain(
      "__funkscriptJs(() => nullableNative(), true)",
    );
    expect(res.typescript).toContain(
      "__funkscriptJs(() => requiredNative(), false)",
    );
    expect(res.typescript).toContain(
      '__funkscriptJs(() => untrustedNative(), "unknown")',
    );

    const checked = await Effect.runPromise(
      typeCheckSource(code, "native-interop.fun"),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);
  });

  it("preserves untrusted nullish values and maps throwing then getters to JsInteropError", async () => {
    const code = `
ts {
declare function untrusted(): unknown
declare function throwingThen(): unknown
}
export value = effect {
  result <- js untrusted()
  => result
}
export failure = effect {
  result <- js throwingThen()
  => result
}
`.trim();
    const cause = new Error("then getter failed");
    for (const value of [null, undefined, { name: "Ada" }]) {
      const output = await execute(code, {
        scope: {
          untrusted: () => value,
          throwingThen: () => ({
            get then() {
              throw cause;
            },
          }),
        },
      });
      expect(await Effect.runPromise(output.value)).toBe(value);
      const failure = (await Effect.runPromise(
        Effect.flip(output.failure),
      )) as { _tag: string; cause: unknown };
      expect(failure._tag).toBe("JsInteropError");
      expect(failure.cause).toBe(cause);
    }
  });

  it("awaits PromiseLike values with the resolved type and reads then once", async () => {
    const code = `
import { Option } from "effect"
ts {
declare function foreign(): PromiseLike<string>
declare function nullableForeign(): PromiseLike<string | null>
declare function rejectedForeign(): PromiseLike<string>
type EqualTypes<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type Assert<T extends true> = T;
type Value = Assert<EqualTypes<Effect.Success<typeof value>, string>>;
type NullableValue = Assert<EqualTypes<Effect.Success<typeof nullable>, Option.Option<string>>>;
}
export value = effect {
  result <- js foreign()
  => result
}
export nullable = effect {
  result <- js nullableForeign()
  => result
}
export rejected = effect {
  result <- js rejectedForeign()
  => result
}
`.trim();
    let reads = 0;
    const cause = new Error("thenable rejected");
    const output = await execute(code, {
      scope: {
        foreign: () => ({
          get then() {
            reads++;
            if (reads > 1) throw new Error("then read twice");
            return (resolve: (value: string) => void) => resolve("resolved");
          },
        }),
        nullableForeign: () => Promise.resolve(null),
        rejectedForeign: () => Promise.reject(cause),
      },
    });
    expect(await Effect.runPromise(output.value)).toBe("resolved");
    expect(reads).toBe(1);
    expect(
      Option.isNone(
        (await Effect.runPromise(output.nullable)) as Option.Option<unknown>,
      ),
    ).toBe(true);
    const failure = (await Effect.runPromise(Effect.flip(output.rejected))) as {
      _tag: string;
      cause: unknown;
    };
    expect(failure._tag).toBe("JsInteropError");
    expect(failure.cause).toBe(cause);
    const checked = await Effect.runPromise(
      typeCheckSource(code, "thenable.fun"),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);
  });

  it("guards synchronous throwing and non-throwing foreign JS calls with js", async () => {
    const code = `
ts {
declare function syncSuccess(): string
declare function syncNullable(): string | null
declare function syncThrow(): string
}

export runSuccess = effect {
  res <- js syncSuccess()
  => res
}

export runNullable = effect {
  res <- js syncNullable()
  => res
}

export runThrow = effect {
  res <- js syncThrow()
  => res
}
`.trim();

    const res = await Effect.runPromise(
      compileString(code, "sync-interop.fun"),
    );
    expect(res.typescript).toContain(
      "__funkscriptJs(() => syncSuccess(), false)",
    );
    expect(res.typescript).toContain(
      "__funkscriptJs(() => syncNullable(), true)",
    );
    expect(res.typescript).toContain(
      "__funkscriptJs(() => syncThrow(), false)",
    );

    const checked = await Effect.runPromise(
      typeCheckSource(code, "sync-interop.fun"),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);

    const output = await execute(code, {
      scope: {
        syncSuccess: () => "computed",
        syncNullable: () => null,
        syncThrow: () => {
          throw new Error("sync error message");
        },
      },
    });

    const successVal = await Effect.runPromise(output.runSuccess);
    expect(successVal).toBe("computed");

    const nullableVal = (await Effect.runPromise(
      output.runNullable,
    )) as Option.Option<unknown>;
    expect(Option.isNone(nullableVal)).toBe(true);

    const failureVal = (await Effect.runPromise(
      Effect.flip(output.runThrow),
    )) as { _tag: string; cause: { message: string } };
    expect(failureVal._tag).toBe("JsInteropError");
    expect(failureVal.cause.message).toBe("sync error message");

    // Rejects redundant js.try with clear guidance
    await expectCompileError(
      "res = js.try(myFunction)",
      "FunkScript has no 'js.try'; use 'js <expr>'",
    );
  });

  it("preserves unions of native Promise return types", async () => {
    const code = `
import { Option } from "effect"
ts {
declare function nativeUnion(): Promise<{ status: 200 }> | Promise<{ status: 404 }>
declare function nullableUnion(): Promise<string> | Promise<null>
}
export required = effect {
  result <- js nativeUnion()
  => result
}
export nullable = effect {
  result <- js nullableUnion()
  => result
}
ts {
type EqualTypes<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type Assert<T extends true> = T;
type RequiredResult = Assert<EqualTypes<Effect.Success<typeof required>, { status: 200 } | { status: 404 }>>;
type NullableResult = Assert<EqualTypes<Effect.Success<typeof nullable>, Option.Option<string>>>;
}
`.trim();
    const compiled = await Effect.runPromise(
      compileString(code, "promise-union.fun"),
    );
    expect(compiled.typescript).toContain(
      "__funkscriptJs(() => nativeUnion(), false)",
    );
    expect(compiled.typescript).toContain(
      "__funkscriptJs(() => nullableUnion(), true)",
    );
    const checked = await Effect.runPromise(
      typeCheckSource(code, "promise-union.fun"),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);
  });

  it("compiles 'ts' keyword for TypeScript escape hatches", async () => {
    const code = `
ts { interface CustomBuffer { size: number } }

schema UserMap = ts { Record<string, unknown> }

export createBuffer = ts { Buffer.from('hello') }
`.trim();

    const res = await Effect.runPromise(compileString(code));
    expect(res.typescript).toContain(`interface CustomBuffer { size: number }`);
    expect(res.typescript).toContain(`Record<string, unknown>`);
    expect(res.typescript).toContain(
      `export const createBuffer = Buffer.from('hello');`,
    );
  });

  it("compiles brace-delimited 'ts' block escape hatches", async () => {
    const code = `
ts {
  interface MultiLineConfig {
    readonly host: string;
    readonly port: number;
  }
}

export host = "localhost"
`.trim();

    const res = await Effect.runPromise(compileString(code));
    expect(res.typescript).toContain(`interface MultiLineConfig {`);
    expect(res.typescript).toContain(`readonly host: string;`);
    expect(res.typescript).toContain(`readonly port: number;`);
  });

  it("rejects removed quoted and indentation-based ts escapes", async () => {
    await expect(
      Effect.runPromise(
        compileString('schema Legacy = ts "Record<string, unknown>"'),
      ),
    ).rejects.toThrow("Expected '{ ... }' after 'ts'");
    await expect(
      Effect.runPromise(compileString("ts\n  interface Legacy {}")),
    ).rejects.toThrow("Expected '{ ... }' after 'ts'");
  });

  it("compiles effect blocks with direct service calls", async () => {
    const code = `
export getUser = (id: String) =>
  effect {
    user <- UserRepo.find(id)
    _ <- Console.log(user)
    => user
  }
`.trim();

    const res = await Effect.runPromise(compileString(code));
    expect(res.typescript).toMatch(/import \{.*Effect.*\} from "effect";/);
    expect(res.typescript).toContain(`Effect.scoped(Effect.gen(function* () {`);
    expect(res.typescript).toContain(
      `const user = yield* (yield* UserRepo).find(id);`,
    );
    expect(res.typescript).toContain(`yield* Console.log(user);`);
    expect(res.typescript).toContain(`return user;`);
  });

  it("emits a returning effect bind like an explicit bind and return", async () => {
    const source = `
export lookup = (found: Boolean): Effect<Number, String> => effect {
  input <- Effect.succeed(found)
  => result <- match input
    | true => Effect.succeed(42)
    | false => Effect.fail("missing")
}
`.trim();
    const expanded = source
      .replace("=> result <-", "result <-")
      .replace("\n}", "\n  => result\n}");
    const { typescript } = await compile(source);
    expect(typescript).toBe((await compile(expanded)).typescript);

    const { lookup } = evalTypescript(typescript).exports;
    await expect(Effect.runPromise(lookup(true))).resolves.toBe(42);
    expect(await Effect.runPromise(Effect.flip(lookup(false)))).toBe("missing");
  });

  it("does not resolve Effect submodule APIs as services", async () => {
    const code = `
import { HttpClient } from "effect/http"

export fetch =
  effect {
    response <- HttpClient.get("https://example.com")
    => response
  }
`.trim();

    const res = await Effect.runPromise(compileString(code));
    expect(res.typescript).toContain(
      `const response = yield* HttpClient.get("https://example.com");`,
    );
    expect(res.typescript).not.toContain("yield* (yield* HttpClient)");
  });

  it("compiles brace-delimited effects as pipeline expressions", async () => {
    const res = await Effect.runPromise(
      compileString(
        `result = effect {\n  user <- fetchUser()\n  => user |> summarize\n}`,
      ),
    );
    expect(res.typescript).toContain("Effect.gen(function* () {");
    expect(res.typescript).toContain("const user = yield* fetchUser();");
    expect(res.typescript).toContain("summarize");
  });

  it("keeps explicitly qualified non-companion pipeline stages intact", async () => {
    const result = await Effect.runPromise(
      compileString("export result = value |> Custom.transform(1)"),
    );
    expect(result.typescript).toContain("Custom.transform(1)");
  });

  it("compiles conditional when blocks inside effect blocks and rejects early returns", async () => {
    const code = `
export conditionalBlock = (enabled: Boolean) =>
  effect {
    when (enabled) {
      selected = "inside"
    }
    => "done"
  }
`.trim();

    const res = await Effect.runPromise(compileString(code));
    expect(res.typescript).toMatch(
      /if \(enabled\) \{\s+const selected = "inside";\s+\}/,
    );
    expect(res.typescript).toContain(`return "done";`);

    const badCode = `
export early = (skip: Boolean) =>
  effect {
    when (skip) => "early"
    => "done"
  }
`.trim();
    await expect(Effect.runPromise(compileString(badCode))).rejects.toThrow(
      "Early returns ('when (...) =>') are disabled by default",
    );
  });

  it("scopes effect blocks only when they can require a Scope", async () => {
    const scopedCode = `
export run = effect {
  x <- Effect.succeed(10)
  => x
}
`.trim();
    const resScoped = await Effect.runPromise(compileString(scopedCode));
    expect(resScoped.typescript).not.toContain(`Effect.scoped(`);
    expect(resScoped.typescript).toContain(`Effect.gen(function* () {`);

    const resourceCode = `
export runResource = effect {
  handle <- Effect.acquireRelease(Effect.succeed(10), (_) => Effect.void)
  => handle
}
`.trim();
    const resResource = await Effect.runPromise(compileString(resourceCode));
    expect(resResource.typescript).toContain(
      `Effect.scoped(Effect.gen(function* () {`,
    );

    const unscopedCode = `
export run = effect (unscoped) {
  x <- Effect.succeed(10)
  => x
}
`.trim();
    const resUnscoped = await Effect.runPromise(compileString(unscopedCode));
    expect(resUnscoped.typescript).not.toContain(`Effect.scoped(`);
    expect(resUnscoped.typescript).toContain(`Effect.gen(function* () {`);
  });

  it("elides nested Effect.scoped wrappers without disturbing following declarations", async () => {
    const code = `
export repo = effect {
  x <- Effect.succeed(0)
  => {
    get: () => effect {
      value <- Effect.succeed(x)
      => value
    }
  }
}

export after = (x: Number) => x + 1
`.trim();
    const res = await Effect.runPromise(compileString(code));
    expect(res.typescript).not.toContain("Effect.scoped(");
    expect(res.typescript).toContain(
      "export const after = (x: number) => x + 1;",
    );
  });

  it("flattens scope-free Effect.fn generators", async () => {
    const code = `
export load = (id: String) =>
  effect {
    value <- Effect.succeed(id)
    => value
  }
`.trim();
    const res = await Effect.runPromise(compileString(code));
    expect(res.typescript).toContain(
      `Effect.fn("load")(function* (id: string) {`,
    );
    expect(res.typescript).not.toContain("return Effect.gen(");
  });

  it("keeps scoped effect functions wrapped around their generator", async () => {
    const code = `
export withResource = (id: String) =>
  effect {
    handle <- Effect.acquireRelease(Effect.succeed(id), (_) => Effect.void)
    => handle
  }
`.trim();
    const res = await Effect.runPromise(compileString(code));
    expect(res.typescript).toContain(
      `Effect.fn("withResource")((id: string) => {`,
    );
    expect(res.typescript).toContain("Effect.scoped(Effect.gen(function* () {");
  });

  it("compiles structured concurrency par blocks with unbounded and custom concurrency", async () => {
    const parDefaultCode = `
export fetchBoth = par {
  users <- fetchUsers()
  posts <- fetchPosts()
}
`.trim();
    const resDefault = await Effect.runPromise(compileString(parDefaultCode));
    expect(resDefault.typescript).toContain(
      `Effect.all({\n      users: fetchUsers(),\n      posts: fetchPosts()\n    }, { concurrency: "unbounded" })`,
    );

    const parCustomCode = `
export fetchBoth = par (2) {
  users <- fetchUsers()
  posts <- fetchPosts()
  => { users, posts }
}
`.trim();
    const resCustom = await Effect.runPromise(compileString(parCustomCode));
    expect(resCustom.typescript).toContain(
      `Effect.all({\n      users: fetchUsers(),\n      posts: fetchPosts()\n    }, { concurrency: 2 })`,
    );

    const parMappedCode = `
export sum = par {
  a <- getA()
  b <- getB()
  => a + b
}
`.trim();
    const resMapped = await Effect.runPromise(compileString(parMappedCode));
    expect(resMapped.typescript).toContain(
      `Effect.map(Effect.all({\n      a: getA(),\n      b: getB()\n    }, { concurrency: "unbounded" }), ({ a, b }) => a + b)`,
    );
  });

  it("rejects early returns inside par blocks", async () => {
    const code = `
export bad = par {
  when (true) => 1
  a <- getA()
}
`.trim();
    await expect(Effect.runPromise(compileString(code))).rejects.toThrow(
      "Early return 'when (...) =>' is rejected inside 'par' blocks",
    );
  });

  it("compiles retry pipeline stage with jittered exponential backoff default", async () => {
    const defaultJitterCode = `
export fetchWithRetry = apiCall |> retry({ backoff: "100 millis", times: 3 })
`.trim();
    const resDefault = await Effect.runPromise(
      compileString(defaultJitterCode),
    );
    expect(resDefault.typescript).toContain(
      `import { Effect, Schedule, pipe } from "effect";`,
    );
    expect(resDefault.typescript).toContain(`Effect.retry({`);
    expect(resDefault.typescript).toContain(
      `schedule: Schedule.jittered(Schedule.exponential("100 millis"))`,
    );
    expect(resDefault.typescript).toContain(`times: 3`);

    const disabledJitterCode = `
export fetchWithRetry = apiCall |> retry({ backoff: "100 millis", times: 3, jitter: false })
`.trim();
    const resDisabled = await Effect.runPromise(
      compileString(disabledJitterCode),
    );
    expect(resDisabled.typescript).toContain(
      `schedule: Schedule.exponential("100 millis")`,
    );
    expect(resDisabled.typescript).not.toContain(`Schedule.jittered`);
  });

  it("compiles deep Mutative spreads", async () => {
    const code = `
export updateCity = (user: User, city: String) =>
  => {
    ...user
    address.city: city
  }
`.trim();

    const res = await Effect.runPromise(compileString(code));
    expect(res.typescript).toContain(`import { create } from "mutative";`);
    expect(res.typescript).toContain(`create(user, (draft) => {`);
    expect(res.typescript).toContain(`draft.address.city = city;`);
  });

  it("checks pipeline mut recipes without returning the draft proxy", async () => {
    const code = `
tasks = ["existing"]
item = "new"
updated = tasks |> mut (draft) =>
  draft.push(item)
  draft
`.trim();

    const res = await Effect.runPromise(compileString(code));
    expect(res.typescript).toContain("draft.push(item);");
    expect(res.typescript).not.toContain("return draft;");

    const checked = await Effect.runPromise(
      typeCheckSource(code, "mut-recipe.fun"),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);
  });

  it("supports member and index assignments in mut draft blocks", async () => {
    const code = `
profile = { name: "Ada", tags: ["old"] }
updated = profile |> mut (draft) =>
  draft.name = "Grace"
  draft.tags[0] = "new"
  draft
`.trim();
    const res = await Effect.runPromise(compileString(code));
    expect(res.typescript).toContain('draft.name = "Grace";');
    expect(res.typescript).toContain('draft.tags[0] = "new";');
    const checked = await Effect.runPromise(
      typeCheckSource(code, "mut-assignment.fun"),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);
  });

  it("deduplicates generated Effect imports against user imports during checking", async () => {
    const code = `
import { Effect } from "effect"
export task = Effect.succeed(1)
`.trim();
    const result = await Effect.runPromise(
      typeCheckSource(code, "effect-import-dedup.fun"),
    );
    expect(result.success, result.formattedOutput).toBe(true);
    expect(result.formattedOutput).not.toContain("TS2300");
  });

  describe("Complex pattern matching code generation", () => {
    it("compiles constructor pattern matching with field unpack and guards using ts-pattern", async () => {
      const code = `
export describeShape = (shape: Shape) =>
  match shape
    | Circle(r) when r |> Number.isGreaterThan(0) => r * 2
    | Rect(w, h) => w * h
    | Point => 0
    | _ => -1
`.trim();

      const res = await Effect.runPromise(compileString(code));
      expect(res.typescript).toContain(
        `import { match, P } from "ts-pattern";`,
      );
      expect(res.typescript).toContain(`match(shape)`);
      expect(res.typescript).toContain(`.with({ _tag: "Circle" }`);
      expect(res.typescript).toContain(`const [r] = Object.values(__match0);`);
      expect(res.typescript).toContain(`.with({ _tag: "Rect" }`);
      expect(res.typescript).toContain(
        `const [w, h] = Object.values(__match0);`,
      );
      expect(res.typescript).toContain(
        `.with({ _tag: "Point" }, () => 0 as const)`,
      );
      expect(res.typescript).toContain(`.otherwise(() => -1 as const)`);
    });

    it("compiles exhaustive pattern matching without otherwise arm", async () => {
      const code = `
export getArea = (shape: Shape) =>
  match shape
    | Circle(r) => r * r
    | Rect(w, h) => w * h
    | Point => 0
`.trim();

      const res = await Effect.runPromise(compileString(code));
      expect(res.typescript).toContain(`.exhaustive()`);
      expect(res.typescript).not.toContain(`.otherwise`);
    });

    it("compiles literal pattern matching (numbers and booleans)", async () => {
      const code = `
export httpStatus = (code: Number) =>
  match code
    | 200 => "ok"
    | 404 => "not found"
    | _ => "error"

export boolToString = (flag: Boolean) =>
  match flag
    | true => "yes"
    | false => "no"
`.trim();

      const res = await Effect.runPromise(compileString(code));
      expect(res.typescript).toContain(`.with(200, () => "ok" as const)`);
      expect(res.typescript).toContain(
        `.with(404, () => "not found" as const)`,
      );
      expect(res.typescript).toContain(`.otherwise(() => "error" as const)`);
      expect(res.typescript).toContain(`.with(true, () => "yes" as const)`);
      expect(res.typescript).toContain(`.otherwise(() => "no" as const)`);
    });

    it("compiles subjectless boolean match expressions to ternary chains", async () => {
      const code = `
export classify = (score: Number) =>
  match
    | score |> Number.isGreaterThan(90) => "A"
    | score |> Number.isGreaterThan(80) => "B"
    | _ => "C"
`.trim();

      const res = await Effect.runPromise(compileString(code));
      expect(res.typescript).toContain(`Number.isGreaterThan(90)`);
      expect(res.typescript).toContain(`? "A" :`);
      expect(res.typescript).toContain(`Number.isGreaterThan(80)`);
      expect(res.typescript).toContain(`? "B" : "C"`);
    });

    it("compiles subjectless match arm with block body to an IIFE", async () => {
      const code = `
export check = (flag: Boolean) =>
  match
    | flag =>
      step1 = 1
      step1 + 10
    | _ => 0
`.trim();

      const res = await Effect.runPromise(compileString(code));
      expect(res.typescript).toContain(`(() => {`);
      expect(res.typescript).toContain(`const step1 = 1;`);
      expect(res.typescript).toContain(`return step1 + 10;`);
    });
  });

  describe("Error declarations, services, and typed holes code generation", () => {
    it("compiles error declarations to Schema.TaggedError", async () => {
      const code = `
export error UserNotFound = { id: String, code: Number }
`.trim();

      const res = await compile(code);
      expect(res.typescript).toContain(`import { Schema } from "effect";`);
      expect(res.typescript).toContain(
        `export class UserNotFound$Class extends Schema.TaggedError<UserNotFound$Class>()("UserNotFound", {\n  id: Schema.String,\n  code: Schema.Number\n}) {}`,
      );
      expect(res.typescript).toContain(
        "type UserNotFound$Args = ConstructorParameters<typeof UserNotFound$Class>[0];",
      );
      expect(res.typescript).toContain(
        "export const UserNotFound = globalThis.Object.assign(function (args: UserNotFound$Args): UserNotFound {",
      );

      const { UserNotFound } = evalTypescript(res.typescript).exports;
      const error = UserNotFound({ id: "u1", code: 404 });
      expect(error).toBeInstanceOf(Error);
      expect(error.id).toBe("u1");
    });

    it("compiles service declarations with custom tag to Context.Service", async () => {
      const code = `
export service PaymentGateway "custom/payment/gateway" = {
  charge: (amount: Number) => Effect<Receipt, PaymentFailed>
}
`.trim();

      const res = await Effect.runPromise(compileString(code));
      expect(res.typescript).toContain(
        `import { Context, Effect } from "effect";`,
      );
      expect(res.typescript).toContain(
        `export class PaymentGateway extends Context.Service<PaymentGateway, {`,
      );
      expect(res.typescript).toContain(`}>()("custom/payment/gateway") {}`);
      expect(res.typescript).toContain(
        `readonly charge: (amount: number) => Effect.Effect<Receipt, PaymentFailed>;`,
      );
    });

    it("rejects retired 'extern' keyword during compilation", async () => {
      const code = `
export extern "stripe" service StripeClient {
  constructEvent: (body: String) => Effect<String>
}
`.trim();

      await expect(Effect.runPromise(compileString(code))).rejects.toThrow(
        /FunkScript has retired 'extern service'/,
      );
    });

    it("rejects typed holes by default and compiles them with allowHoles", async () => {
      const code = `
export unfinished = () => ??? "implement later"
`.trim();

      const failure = await Effect.runPromise(Effect.flip(compileString(code)));
      expect(failure).toBeInstanceOf(CompilerError);
      expect(failure.message).toContain(
        "Typed hole 'implement later' is unfinished code. Implement this expression before building or type-checking.",
      );

      const res = await Effect.runPromise(
        compileString(code, "test.fun", { allowHoles: true }),
      );
      expect(res.typescript).toContain(
        `throw new Error("Typed hole reached: implement later");`,
      );
    });
  });

  describe("Compiler Error Diagnostics", () => {
    it("fails with CompilerError diagnostic when encountering banned keywords", async () => {
      const failure = await Effect.runPromise(
        Effect.flip(compileString(`let x = 10`)),
      );
      expect(failure).toBeInstanceOf(CompilerError);
      expect(failure.message).toContain("FunkScript has no 'let'");

      const failureFn = await Effect.runPromise(
        Effect.flip(compileString(`fn add(a, b) => a + b`)),
      );
      expect(failureFn).toBeInstanceOf(CompilerError);
      expect(failureFn.message).toContain(
        "FunkScript functions use the arrow syntax: 'name = (args) => body'",
      );
    });

    it("fails with CompilerError diagnostic when encountering banned symbols", async () => {
      const failure1 = await Effect.runPromise(
        Effect.flip(compileString(`res = a && b`)),
      );
      expect(failure1).toBeInstanceOf(CompilerError);
      expect(failure1.message).toContain("FunkScript logical AND is 'and'");

      const failure2 = await Effect.runPromise(
        Effect.flip(compileString(`res = !a`)),
      );
      expect(failure2).toBeInstanceOf(CompilerError);
      expect(failure2.message).toContain("FunkScript logical NOT is 'not'");
    });

    it("reports ambiguous indentation as a CompilerError", async () => {
      const failure = await Effect.runPromise(
        Effect.flip(
          compileString(
            "f = () =>\n  when true\n      x = 1\n     y = 2\n  => 0\n",
          ),
        ),
      );
      expect(failure).toBeInstanceOf(CompilerError);
      expect(failure.message).toContain("Indentation");
    });

    it("fails with CompilerError diagnostic when encountering syntax errors in parser", async () => {
      const failure = await Effect.runPromise(
        Effect.flip(compileString(`schema User`)),
      );
      expect(failure).toBeInstanceOf(CompilerError);
      expect(failure.message).toContain("Expected '=' after schema name");
    });

    it("fails with CompilerError diagnostic for non-final bare expression in effect block", async () => {
      const code = `
getUser = () =>
  effect {
    Console.log("test")
    "done"
  }
`;
      const failure = await Effect.runPromise(Effect.flip(compileString(code)));
      expect(failure).toBeInstanceOf(CompilerError);
      expect(failure.message).toContain(
        "Non-final bare expression in effect block is not executed",
      );
    });

    it("fails with CompilerError diagnostic when effect block misses return expression", async () => {
      const code = `
getUser = () =>
  effect {
    user <- UserRepo.find("123")
  }
`;
      const failure = await Effect.runPromise(Effect.flip(compileString(code)));
      expect(failure).toBeInstanceOf(CompilerError);
      expect(failure.message).toContain(
        "Effect block must end with an explicit",
      );
    });

    it("verifies checkString returns AST on success and CompilerError on failure", async () => {
      const validCode = `x = 42\ny = x + 1`;
      const ast = await Effect.runPromise(checkString(validCode));
      expect(ast.kind).toBe("Program");
      expect(ast.body.length).toBe(2);

      const invalidCode = `var x = 42`;
      const failure = await Effect.runPromise(
        Effect.flip(checkString(invalidCode)),
      );
      expect(failure).toBeInstanceOf(CompilerError);
      expect(failure.message).toContain("FunkScript has no 'var'");
    });

    it("automatically emits new for standard constructors like Set and Map without new keyword", async () => {
      const code = `
export s = Set([1, 2, 3])
export m = Map([["a", 1]])
export u = Option.try(() => URL("https://example.com"))
export schema ItemMap = Map<String, Number>
export schema TagSet = Set<String>
`.trim();
      const res = await Effect.runPromise(compileString(code));
      expect(res.typescript).toContain(`export const s = new Set([1, 2, 3]);`);
      expect(res.typescript).toContain(
        `export const m = new Map([["a", 1]] as any);`,
      );
      expect(res.typescript).toContain(
        `export const u = optionTry(() => new URL("https://example.com"));`,
      );
      expect(res.typescript).toContain(
        `export type ItemMap = ReadonlyMap<string, number>;`,
      );
      expect(res.typescript).toContain(
        `export type TagSet = ReadonlySet<string>;`,
      );
    });

    it("formats CompilerError with @babel/code-frame pointing to offending token", async () => {
      const code = `
export foo = 1
export bar = var bad = 2
`;
      const failure = await Effect.runPromise(
        Effect.flip(compileString(code, "test.fun")),
      );
      expect(failure).toBeInstanceOf(CompilerError);
      expect(failure.span).toBeDefined();
      const formatted = failure.format();
      expect(formatted).toContain("CompilerError");
      expect(formatted).toContain("FunkScript has no 'var'");
      expect(formatted).toContain("var bad = 2");
      expect(formatted).toContain(">");
    });

    it("scopes primitiveIdentifiers per function so f(x: Number) does not leak into g(x: User)", async () => {
      const code = `
schema User = {
  id: Number
}

export f = (x: Number) => x + 1

export g = (x: User, y: User) => x @= y
`.trim();
      const res = await compile(code);
      expect(res.typescript).toContain("referenceEquals(x, y)");

      const checked = await Effect.runPromise(
        typeCheckSource(code, "primitive-scope.fun"),
      );
      expect(checked.success, checked.formattedOutput).toBe(true);
    });

    it("safely unpacks optional RecordPattern, ArrayPattern, and WildcardPattern in params and bindings", async () => {
      const code = `
export readHost = ({ server: { host, port }, tags: [first, ...rest], ignored: _ }: Config) =>
  => {
    host: Option.getOrElse(host, "localhost"),
    port: Option.getOrElse(port, 8080),
    first: Option.getOrElse(first, "none"),
    restCount: Option.getOrElse(Option.map(rest, (items) => items.length), 0)
  }

export { server: { host: boundHost }, tags: [head], ignored: _ }: Config = rawConfig
`.trim();
      const span = {
        start: { offset: 0, line: 1, column: 1 },
        end: { offset: 0, line: 1, column: 1 },
      };
      const id = (name: string) => ({
        kind: "Identifier" as const,
        name,
        span,
      });
      const ref = (name: string) => ({
        kind: "TypeReferenceNode" as const,
        name: { kind: "UpperIdentifier" as const, name, span },
        span,
      });
      const importedRecordContracts = new Map([
        [
          "Config",
          {
            kind: "RecordTypeNode" as const,
            fields: [
              {
                kind: "RecordTypeField" as const,
                name: id("server"),
                optional: true,
                typeAnnotation: {
                  kind: "RecordTypeNode" as const,
                  fields: [
                    {
                      kind: "RecordTypeField" as const,
                      name: id("host"),
                      optional: false,
                      typeAnnotation: ref("String"),
                      span,
                    },
                    {
                      kind: "RecordTypeField" as const,
                      name: id("port"),
                      optional: true,
                      typeAnnotation: ref("Number"),
                      span,
                    },
                  ],
                  span,
                },
                span,
              },
              {
                kind: "RecordTypeField" as const,
                name: id("tags"),
                optional: true,
                typeAnnotation: {
                  kind: "ArrayTypeNode" as const,
                  elementType: ref("String"),
                  span,
                },
                span,
              },
              {
                kind: "RecordTypeField" as const,
                name: id("ignored"),
                optional: true,
                typeAnnotation: ref("String"),
                span,
              },
            ],
            span,
          },
        ],
      ]);

      const program = new Parser(new Lexer(code).tokenize()).parse();
      const emitted = createElaboratedEmitter(program, program, {
        importedRecordContracts,
      }).emit();
      expect(emitted).not.toContain("const { host");
      expect(emitted).not.toContain("const [first");
      expect(emitted).not.toContain("const [head");
      expect(emitted).not.toContain("const  =");
      expect(emitted).toContain("Option.map(");
      expect(emitted).toContain("Option.flatMap(");
    });
  });
});

it("executes Effect Result helpers in the default test runtime", async () => {
  const { run } = await execute(`import { Result } from "effect"
export run = Result.succeed(42)`);
  expect(run).toMatchObject({ _tag: "Success", success: 42 });
});

it("preserves exponentiation precedence and parenthesizes unary left operands", async () => {
  const exports = await execute(`
export addPow = (1 + 2) ** 3
export mulPow = (2 * 3) ** 2
export leftAssocPow = (2 ** 3) ** 2
export rightAssocPow = 2 ** 3 ** 2
export negPow = (-3) ** 2
`);
  expect(exports.addPow).toBe(27);
  expect(exports.mulPow).toBe(36);
  expect(exports.leftAssocPow).toBe(64);
  expect(exports.rightAssocPow).toBe(512);
  expect(exports.negPow).toBe(9);
});

it("clears shadowed primitiveIdentifiers when destructuring records or arrays", async () => {
  const res = await Effect.runPromise(
    compileString(`
schema Box = { value: Number }
export f = (x: Number) => x
export sameBox = (holder: { x: Box }, other: Box) =>
  { x } = holder
  => x #= other
`),
  );
  expect(res.typescript).toContain("Equal.equals(x, other)");
});
