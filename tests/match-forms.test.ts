import { match } from "ts-pattern";
import { evalCommonJs } from "./helpers/commonjs.js";
import { describe, it, expect } from "vitest";
import { Effect, Equal, Data, pipe, Option } from "effect";
import { compileString, CompilerError } from "../src/compiler.js";
import { typeCheckSource } from "../src/compiler/check.js";
import { format } from "../src/formatter/index.js";
import * as runtime from "../src/interop/runtime.js";

function evaluateTsFunction(tsCode: string, fnName: string) {
  return evaluateTsExports(tsCode)[fnName];
}

function evaluateTsExports(code: string) {
  return evalCommonJs(code, (id) =>
    id === "funkscript/runtime" ? runtime : require(id),
  );
}

describe("Equality Type Constraints & Match Forms Test Suite Matrix (TASK-026)", () => {
  describe("1. Reference Identity Type Constraints (@= and @!)", () => {
    it("rejects reference equality on primitive number literals", async () => {
      const code1 = "x = 1 @= 2";
      const failure1 = await Effect.runPromise(
        Effect.flip(compileString(code1)),
      );
      expect(failure1).toBeInstanceOf(CompilerError);
      expect(failure1.message).toContain(
        "Reference identity operator '@=' cannot be used with primitive values",
      );

      const code2 = "x = 10 @! 20";
      const failure2 = await Effect.runPromise(
        Effect.flip(compileString(code2)),
      );
      expect(failure2).toBeInstanceOf(CompilerError);
      expect(failure2.message).toContain(
        "Reference identity operator '@!' cannot be used with primitive values",
      );
    });

    it("rejects reference equality on primitive string literals", async () => {
      const code = 'res = "hello" @= "world"';
      const failure = await Effect.runPromise(Effect.flip(compileString(code)));
      expect(failure).toBeInstanceOf(CompilerError);
      expect(failure.message).toContain(
        "Reference identity operator '@=' cannot be used with primitive values",
      );
    });

    it("rejects reference equality on boolean literals", async () => {
      const code = "res = true @! false";
      const failure = await Effect.runPromise(Effect.flip(compileString(code)));
      expect(failure).toBeInstanceOf(CompilerError);
      expect(failure.message).toContain(
        "Reference identity operator '@!' cannot be used with primitive values",
      );
    });

    it("rejects reference equality on expressions with primitive literals", async () => {
      const code1 = "checkZero = (x) => x @= 0";
      const failure1 = await Effect.runPromise(
        Effect.flip(compileString(code1)),
      );
      expect(failure1).toBeInstanceOf(CompilerError);
      expect(failure1.message).toContain(
        "Reference identity operator '@=' cannot be used with primitive values",
      );

      const code2 = 'checkEmpty = (x) => "" @! x';
      const failure2 = await Effect.runPromise(
        Effect.flip(compileString(code2)),
      );
      expect(failure2).toBeInstanceOf(CompilerError);
      expect(failure2.message).toContain(
        "Reference identity operator '@!' cannot be used with primitive values",
      );
    });

    it("rejects reference equality on typed primitive variables", async () => {
      const code = `
export checkNums = (a: Number, b: Number): Boolean => a @= b
`.trim();
      const failure = await Effect.runPromise(Effect.flip(compileString(code)));
      expect(failure).toBeInstanceOf(CompilerError);
      expect(failure.message).toContain(
        "Reference identity operator '@=' cannot be used with primitive values",
      );
    });

    it("allows reference equality on reference objects, schemas, and untyped parameters", async () => {
      const code = `
schema Point = { x: Number, y: Number }
export checkPointRef = (p1: Point, p2: Point) => p1 @= p2
export checkPointRefNeq = (p1: Point, p2: Point) => p1 @! p2
export checkGeneric = (a, b) => a @= b
`.trim();
      const res = await Effect.runPromise(compileString(code));
      expect(res.typescript).toContain("referenceEquals(p1, p2)");
      expect(res.typescript).toContain("(!referenceEquals(p1, p2))");
      expect(res.typescript).toContain("referenceEquals(a, b)");
    });
  });

  describe("2. Structural Equality '#=' Semantics across Schemas, , & Tagged Unions", () => {
    it("lowers nested schema equality to Effect's Equal.equals", async () => {
      const code = `
schema Geo = { lat: Number, lng: Number }
schema Venue = { name: String, location: Geo }

export compareVenues = (v1: Venue, v2: Venue) => v1 #= v2
export compareVenuesNeq = (v1: Venue, v2: Venue) => v1 #! v2
`.trim();
      const res = await Effect.runPromise(compileString(code));
      expect(res.typescript).toContain(
        'import { Equal, Schema } from "effect";',
      );
      expect(res.typescript).toContain("Equal.equals(v1, v2)");
      expect(res.typescript).toContain("(!Equal.equals(v1, v2))");
    });

    it("evaluates structural equality on nested Data structures with Equal.equals", () => {
      const geo1 = { lat: 48.8566, lng: 2.3522 };
      const geo2 = { lat: 48.8566, lng: 2.3522 };
      const geo3 = { lat: 51.5074, lng: -0.1278 };

      const venue1 = { name: "Louvre", location: geo1 };
      const venue2 = { name: "Louvre", location: geo2 };
      const venue3 = { name: "Louvre", location: geo3 };

      // Structural value equality
      expect(Equal.equals(venue1, venue2)).toBe(true);
      expect(Equal.equals(venue1, venue3)).toBe(false);

      // Reference identity differs
      expect(venue1 === venue2).toBe(false);
      expect(venue1 === venue1).toBe(true);
    });

    it("evaluates structural equality on recursive tagged unions with Equal.equals", () => {
      type Tree = Data.TaggedEnum<{
        Leaf: { readonly value: number };
        Node: { readonly left: Tree; readonly right: Tree };
      }>;
      const $Tree = Data.taggedEnum<Tree>();

      const t1 = $Tree.Node({
        left: $Tree.Leaf({ value: 1 }),
        right: $Tree.Leaf({ value: 2 }),
      });
      const t2 = $Tree.Node({
        left: $Tree.Leaf({ value: 1 }),
        right: $Tree.Leaf({ value: 2 }),
      });
      const t3 = $Tree.Node({
        left: $Tree.Leaf({ value: 1 }),
        right: $Tree.Leaf({ value: 99 }),
      });

      expect(Equal.equals(t1, t2)).toBe(true);
      expect(Equal.equals(t1, t3)).toBe(false);
      expect(t1 === t2).toBe(false);
    });
  });

  describe("3. Match Form 1: Value Matching (Tagged Unions & Structural Patterns)", () => {
    it("binds fixed array elements without using an overridden iterator", async () => {
      const source = `export sum = (values: Array<Number>): Number =>
  match values
    | [first, second] when first > 0 => first + second + values.length
    | [first, second] => first + second
    | _ => 0`;
      const compiled = await Effect.runPromise(
        compileString(source, "array-bindings.fun"),
      );
      const checked = await Effect.runPromise(
        typeCheckSource(source, "array-bindings.fun"),
      );
      expect(checked.success, checked.formattedOutput).toBe(true);
      expect(compiled.typescript).toContain(
        "({ 0: first, 1: second }, values) =>",
      );
      const sum = evaluateTsFunction(compiled.typescript, "sum");
      const values = [2, 3];
      const reads: number[] = [];
      Object.defineProperty(values, "0", {
        get() {
          reads.push(0);
          return 2;
        },
        configurable: true,
      });
      Object.defineProperty(values, "1", {
        get() {
          reads.push(1);
          return 3;
        },
        configurable: true,
      });
      values[Symbol.iterator] = function* () {
        yield 100;
        yield 200;
      } as unknown as () => ArrayIterator<number>;
      expect(sum(values)).toBe(7);
      expect(reads).toEqual([0, 1, 0, 1, 0, 1]);
      expect(sum([-1, 3])).toBe(2);
      expect(sum([])).toBe(0);
    });
    it("compiles and executes tagged union value matching with positional extraction", async () => {
      const code = `
schema Shape =
  | Circle(radius: Number)
  | Rectangle(width: Number, height: Number)
  | Dot

export area = (s: Shape) =>
  match s
    | Circle(r) => r * r * 3
    | Rectangle(w, h) => w * h
    | Dot => 0
`.trim();

      const res = await Effect.runPromise(compileString(code));
      expect(res.typescript).toContain(
        'import { match, P } from "ts-pattern";',
      );
      expect(res.typescript).toContain("match(s)");
      expect(res.typescript).toContain(
        '.with({ _tag: "Circle" }, ({ radius: r }) =>',
      );
      expect(res.typescript).toContain(
        '.with({ _tag: "Rectangle" }, ({ width: w, height: h }) =>',
      );
      expect(res.typescript).toContain('.with({ _tag: "Dot" },');
      expect(res.typescript).toContain(".exhaustive()");
      const { area } = evaluateTsExports(res.typescript);
      expect(area({ _tag: "Circle", radius: 2 })).toBe(12);
      expect(area({ _tag: "Rectangle", width: 3, height: 4 })).toBe(12);
      expect(area({ _tag: "Dot" })).toBe(0);
    });

    it("matches external Effect tagged unions with constructor and record-payload patterns", async () => {
      const source = `import { Schema } from "effect"

export schema AppRoute = Schema.TaggedUnion({
  Settings: {}
  Article: { params: Schema.Struct({ slug: Schema.String }) }
  EditArticle: { params: Schema.Struct({ slug: Schema.String }) }
  Tag: { params: Schema.Struct({ tag: Schema.String }), page: Schema.Number }
})

export describe = (route: AppRoute): String =>
  match route
    | Settings => "settings"
    | Article({ params: { slug: "welcome" } }) => "welcome"
    | Article({ params }) when params.slug #= "about" => "about-guard"
    | Article({ params: { slug } }) | EditArticle({ params: { slug } }) => "slug:{slug}"
    | Tag({ params, page }) => "tag:{params.tag}:{page}"
`;
      const checked = await Effect.runPromise(
        typeCheckSource(source, "external-tagged-match.fun"),
      );
      expect(checked.success, checked.formattedOutput).toBe(true);
      const res = await Effect.runPromise(
        compileString(source, "external-tagged-match.fun"),
      );
      expect(res.typescript).not.toContain("Object.values");
      const { describe } = evaluateTsExports(res.typescript);
      expect(describe({ _tag: "Settings" })).toBe("settings");
      expect(describe({ _tag: "Article", params: { slug: "welcome" } })).toBe(
        "welcome",
      );
      expect(describe({ _tag: "Article", params: { slug: "about" } })).toBe(
        "about-guard",
      );
      expect(describe({ _tag: "Article", params: { slug: "post-1" } })).toBe(
        "slug:post-1",
      );
      expect(
        describe({ _tag: "EditArticle", params: { slug: "post-2" } }),
      ).toBe("slug:post-2");
      expect(
        describe({ _tag: "Tag", params: { tag: "effect" }, page: 3 }),
      ).toBe("tag:effect:3");
    });

    it("preserves guards and property reads when binding multiple variant fields", async () => {
      const source = `schema Shape =
  | Rectangle(width: Number, height: Number)
  | Dot
export describe = (s: Shape) =>
  match s
    | Rectangle(w, h) when w > 3 => w + h
    | Rectangle(w, h) => w + h
    | Dot => 0`;
      const result = await Effect.runPromise(
        compileString(source, "multi-binding.fun"),
      );
      const checked = await Effect.runPromise(
        typeCheckSource(source, "multi-binding.fun"),
      );
      expect(checked.success, checked.formattedOutput).toBe(true);
      expect(result.typescript).toContain("({ width: w, height: h }) =>");
      const { describe } = evaluateTsExports(result.typescript);
      const reads: string[] = [];
      const rectangle = {
        _tag: "Rectangle",
        get width() {
          reads.push("width");
          return 4;
        },
        get height() {
          reads.push("height");
          return 2;
        },
      };
      expect(describe(rectangle)).toBe(6);
      expect(reads).toEqual(["width", "height", "width", "height"]);
      expect(describe({ _tag: "Dot" })).toBe(0);
    });

    it("compiles literal pattern matching with wildcard fallback", async () => {
      const code = `
export label = (code: Number) =>
  match code
    | 1 => "one"
    | 2 => "two"
    | _ => "other"
`.trim();

      const res = await Effect.runPromise(compileString(code));
      expect(res.typescript).toContain("match(code)");
      expect(res.typescript).toContain('.with(1, () => "one" as const)');
      expect(res.typescript).toContain('.with(2, () => "two" as const)');
      expect(res.typescript).toContain('.otherwise(() => "other" as const)');
    });

    it("emits .exhaustive() when a wildcard arm is guarded", async () => {
      const code = `
schema Flag =
  | A
  | B

export label = (v: Flag, flag: Boolean) =>
  match v
    | _ when flag => "flagged"
    | A => "a"
    | B => "b"
`.trim();

      const res = await Effect.runPromise(compileString(code));
      expect(res.typescript).toContain(".with(P._, () => flag,");
      expect(res.typescript).toContain(".exhaustive()");
      const { label } = evaluateTsExports(res.typescript);
      expect(label({ _tag: "A" }, true)).toBe("flagged");
      expect(label({ _tag: "A" }, false)).toBe("a");
      expect(label({ _tag: "B" }, false)).toBe("b");
    });
  });

  describe("4. Match Form 2: Subjectless Matching (Ordered Boolean Conditions)", () => {
    it("compiles subjectless matches to ternary condition chains", async () => {
      const code = `
export grade = (score: Number) =>
  match
    | score |> isGreaterThan(90) => "A"
    | score |> isGreaterThan(80) => "B"
    | score |> isGreaterThan(70) => "C"
    | _ => "F"
`.trim();

      const res = await Effect.runPromise(compileString(code));
      expect(res.typescript).toContain("Number.isGreaterThan(90)");
      expect(res.typescript).toContain('? "A" :');
      expect(res.typescript).toContain("Number.isGreaterThan(80)");
      expect(res.typescript).toContain('? "B" :');
      expect(res.typescript).toContain("Number.isGreaterThan(70)");
      expect(res.typescript).toContain('? "C" : "F"');

      const fn = evaluateTsFunction(res.typescript, "grade");
      expect(fn(95)).toBe("A");
      expect(fn(85)).toBe("B");
      expect(fn(75)).toBe("C");
      expect(fn(50)).toBe("F");
    });

    it("compiles subjectless match arm with block body to an IIFE", async () => {
      const code = `
export checkFlag = (flag) =>
  match
    | flag =>
      status = "active"
      status
    | _ => "inactive"
`.trim();

      const res = await Effect.runPromise(compileString(code));
      expect(res.typescript).toContain("(() => {");
      expect(res.typescript).toContain('const status = "active";');

      const fn = evaluateTsFunction(res.typescript, "checkFlag");
      expect(fn(true)).toBe("active");
      expect(fn(false)).toBe("inactive");
    });
  });

  describe("5. Match Form 3: Inline and Multiline Formatting", () => {
    it("formats inline value match expression cleanly", () => {
      const unformatted = "res = match flag | true => 1 | false => 0";
      const formatted = format(unformatted);
      expect(formatted).toBe("res = match flag | true => 1 | false => 0\n");
      expect(format(formatted)).toBe(formatted);
    });

    it("formats inline subjectless match expression cleanly", () => {
      const unformatted = 'res = match | flag => "pos" | _ => "neg"';
      const formatted = format(unformatted);
      expect(formatted).toBe('res = match | flag => "pos" | _ => "neg"\n');
      expect(format(formatted)).toBe(formatted);
    });

    it("formats multiline value match expression with standard 2-space arm indentation", () => {
      const unformatted = `
export evalShape = (s: Shape) =>
  match s
    | Circle(r) => r
    | Dot => 0
`.trim();

      const formatted = format(unformatted);
      expect(formatted).toContain(
        "  match s\n    | Circle(r) => r\n    | Dot => 0\n",
      );
      expect(format(formatted)).toBe(formatted);
    });

    it("formats multiline subjectless match with standard 2-space indentation", () => {
      const unformatted = `
export testNum = (flag: Boolean) =>
  match
    | flag => "big"
    | _ => "small"
`.trim();

      const formatted = format(unformatted);
      expect(formatted).toContain(
        '  match\n    | flag => "big"\n    | _ => "small"\n',
      );
      expect(format(formatted)).toBe(formatted);
    });
  });

  describe("6. Match Form 4: Pipeline-to-Match Composition ('val |> match')", () => {
    it("parses, emits, and executes pipeline match with tagged union variants", async () => {
      const code = `
schema Option =
  | Some(value: Number)
  | None

export getVal = (opt: Option) =>
  => opt |> match
    | Some(v) => v * 10
    | None => -1
`.trim();

      const res = await Effect.runPromise(compileString(code));
      expect(res.typescript).toContain(
        'import { Data, Schema, pipe } from "effect";',
      );
      expect(res.typescript).toContain(
        'import { match, P } from "ts-pattern";',
      );
      expect(res.typescript).toContain(
        "pipe(\n    opt,\n    (($v) => match($v)",
      );
      expect(res.typescript).toContain(
        '.with({ _tag: "Some" }, ({ value: v }) => v * 10)',
      );
      expect(res.typescript).toContain('.with({ _tag: "None" },');
      expect(res.typescript).toContain(".exhaustive()");

      const { getVal } = evaluateTsExports(res.typescript);
      expect(getVal({ _tag: "Some", value: 5 })).toBe(50);
      expect(getVal({ _tag: "None" })).toBe(-1);
    });

    it("binds Some values in handlers while guards receive the full match", async () => {
      const source = `import { Option } from "effect"
export getValue = (input: Option<Number>) =>
  match input
    | Some(value) when value > 3 => value * 2
    | Some(value) => value
    | None => 0`;
      const result = await Effect.runPromise(
        compileString(source, "some-selection.fun"),
      );
      expect(result.typescript).toContain("({ value: value }) =>");
      const checked = await Effect.runPromise(
        typeCheckSource(source, "some-selection.fun"),
      );
      expect(checked.success, checked.formattedOutput).toBe(true);
      const getValue = evaluateTsFunction(result.typescript, "getValue");
      expect(getValue(Option.some(5))).toBe(10);
      expect(getValue(Option.some(2))).toBe(2);
      expect(getValue(Option.none())).toBe(0);
      const reads: number[] = [];
      const observed = {
        _tag: "Some",
        get value() {
          reads.push(1);
          return reads.length;
        },
      };
      expect(getValue(observed)).toBe(2);
      expect(reads).toHaveLength(2);
      expect(getValue({ _tag: "Some" })).toBeUndefined();
    });

    it("parses and formats inline pipeline match expression", () => {
      const unformatted = "res = opt |> match | Some(v) => v | None => 0";
      const formatted = format(unformatted);
      expect(formatted).toBe("res = opt |> match | Some(v) => v | None => 0\n");
      expect(format(formatted)).toBe(formatted);
    });

    it("formats multiline pipeline match expression cleanly", () => {
      const unformatted = `
export unwrap = (opt: Option) =>
  => opt |> match
    | Some(x) => x
    | None => 0
`.trim();

      const formatted = format(unformatted);
      expect(formatted).toContain(
        "  opt\n  |> match\n    | Some(x) => x\n    | None => 0\n",
      );
      expect(format(formatted)).toBe(formatted);
    });
  });

  describe("7. Match Form 5: Or-Patterns ('| Red | Green | Blue =>')", () => {
    it("compiles Or-patterns with ts-pattern P.union", async () => {
      const code = `
schema Color =
  | Red
  | Green
  | Blue
  | Yellow

export isPrimary = (c: Color) =>
  match c
    | Red | Green | Blue => "primary"
    | Yellow => "other"
`.trim();

      const res = await Effect.runPromise(compileString(code));
      expect(res.typescript).toContain(
        'import { match, P } from "ts-pattern";',
      );
      expect(res.typescript).toContain(
        'P.union({ _tag: "Red" }, { _tag: "Green" }, { _tag: "Blue" })',
      );
      expect(res.typescript).toContain('"primary"');
    });

    it("compiles literal Or-patterns", async () => {
      const code = `
export httpStatusGroup = (code) =>
  match code
    | 200 | 201 | 204 => "success"
    | 400 | 401 | 404 => "client_error"
    | _ => "unknown"
`.trim();

      const res = await Effect.runPromise(compileString(code));
      expect(res.typescript).toContain("P.union(200, 201, 204)");
      expect(res.typescript).toContain("P.union(400, 401, 404)");
      expect(res.typescript).toContain('.otherwise(() => "unknown" as const)');

      const fn = evaluateTsFunction(res.typescript, "httpStatusGroup");
      expect(fn(200)).toBe("success");
      expect(fn(201)).toBe("success");
      expect(fn(404)).toBe("client_error");
      expect(fn(500)).toBe("unknown");
    });

    it("formats Or-patterns cleanly with ' | ' separators", () => {
      const unformatted = `
export isRgb = (c: Color) =>
  match c
    | Red|Green|Blue => true
    | _ => false
`.trim();

      const formatted = format(unformatted);
      expect(formatted).toContain("    | Red | Green | Blue => true\n");
      expect(format(formatted)).toBe(formatted);
    });
  });

  describe("8. Match Form 6: Match-Arm 'when' Guards ('| Pattern when cond =>')", () => {
    it("compiles and executes constructor pattern match with when guards", async () => {
      const code = `
schema Action =
  | Deposit(amount: Number)
  | Withdraw(amount: Number)
  | Reset

export classifyAction = (act: Action) =>
  match act
    | Deposit(amount) when amount |> isGreaterThan(1000) => "huge deposit"
    | Deposit(amount) when amount |> isGreaterThan(100) => "medium deposit"
    | Deposit(_) => "small deposit"
    | Withdraw(amount) when amount |> isGreaterThan(500) => "large withdrawal"
    | Withdraw(_) => "normal withdrawal"
    | Reset => "reset"
`.trim();

      const res = await Effect.runPromise(compileString(code));
      expect(res.typescript).toContain(
        '.with({ _tag: "Deposit" }, ($matched) => {',
      );
      expect(res.typescript).toContain("Number.isGreaterThan(1000)");
      expect(res.typescript).toContain('"huge deposit"');
      expect(res.typescript).toContain("Number.isGreaterThan(100)");
      expect(res.typescript).toContain('"medium deposit"');
      expect(res.typescript).toContain('"small deposit"');
      expect(res.typescript).toContain("Number.isGreaterThan(500)");
      expect(res.typescript).toContain('"large withdrawal"');
      expect(res.typescript).toContain(".exhaustive()");

      // Execute via node with Data and ts-pattern
      type Action = Data.TaggedEnum<{
        Deposit: { readonly amount: number };
        Withdraw: { readonly amount: number };
        Reset: {};
      }>;
      const $Action = Data.taggedEnum<Action>();
      const Deposit = (amount: number) => $Action.Deposit({ amount });
      const Withdraw = (amount: number) => $Action.Withdraw({ amount });
      const Reset = $Action.Reset();
      const greaterThan = (thresh: number) => (val: number) => val > thresh;

      const classify = (act: Action) =>
        match(act)
          .with(
            { _tag: "Deposit" },
            ($matched) => {
              const { _tag: _, ...__fields } = $matched as any;
              const [amount] = Object.values(__fields) as any[];
              return pipe(amount, greaterThan(1000));
            },
            () => "huge deposit",
          )
          .with(
            { _tag: "Deposit" },
            ($matched) => {
              const { _tag: _, ...__fields } = $matched as any;
              const [amount] = Object.values(__fields) as any[];
              return pipe(amount, greaterThan(100));
            },
            () => "medium deposit",
          )
          .with({ _tag: "Deposit" }, () => "small deposit")
          .with(
            { _tag: "Withdraw" },
            ($matched) => {
              const { _tag: _, ...__fields } = $matched as any;
              const [amount] = Object.values(__fields) as any[];
              return pipe(amount, greaterThan(500));
            },
            () => "large withdrawal",
          )
          .with({ _tag: "Withdraw" }, () => "normal withdrawal")
          .with({ _tag: "Reset" }, () => "reset")
          .exhaustive();

      expect(classify(Deposit(5000))).toBe("huge deposit");
      expect(classify(Deposit(500))).toBe("medium deposit");
      expect(classify(Deposit(50))).toBe("small deposit");
      expect(classify(Withdraw(1000))).toBe("large withdrawal");
      expect(classify(Withdraw(50))).toBe("normal withdrawal");
      expect(classify(Reset)).toBe("reset");
    });

    it("compiles and executes variable pattern with when guards on primitive values", async () => {
      const code = `
import { String } from "effect"

export classifyLine = (line: String) =>
  match line
    | s when s |> String.startsWith("- [x]") => "done"
    | s when s |> String.startsWith("- [ ]") => "todo"
    | _ => "other"
`.trim();

      const res = await Effect.runPromise(compileString(code));
      expect(res.typescript).toContain("const s = $matched;");
      expect(res.typescript).toContain('"done"');
      expect(res.typescript).toContain('"todo"');
      expect(res.typescript).toContain('"other"');
    });

    it("formats match-arm when guards cleanly with spacing", () => {
      const unformatted = `
export check = (act: Action) =>
  match act
    | Deposit(amount) when flag => "large"
    | _ => "other"
`.trim();

      const formatted = format(unformatted);
      expect(formatted).toContain(
        '    | Deposit(amount) when flag => "large"\n',
      );
      expect(format(formatted)).toBe(formatted);
    });
  });

  describe("10. Match Form 8: External TypeScript Discriminated Unions (canonical fromTs) (TASK-176)", () => {
    it("compiles and executes match with record patterns and sub-property access", async () => {
      const code = `
import { fromTs } from "funkscript/schema"

ts {
  export type StripeEvent =
    | { type: "checkout.session.completed"; data: { object: { id: string; amount_total: number } } }
    | { type: "payment_intent.payment_failed"; data: { object: { id: string; last_payment_error: string } } };
}

export Event = fromTs(StripeEvent)

export handle = (event: Event) =>
  match event
    | { type: "checkout.session.completed" } => event.data.object.amount_total
    | { type: "payment_intent.payment_failed" } => event.data.object.last_payment_error
`.trim();

      const res = await Effect.runPromise(compileString(code));
      expect(res.typescript).toContain(
        'import { match, P } from "ts-pattern";',
      );
      expect(res.typescript).toContain(
        '.with({ type: "checkout.session.completed" }, (event) => event.data.object.amount_total)',
      );
      expect(res.typescript).toContain(
        '.with({ type: "payment_intent.payment_failed" }, (event) => event.data.object.last_payment_error)',
      );
      expect(res.typescript).toContain(".exhaustive()");

      // Execute compiled JavaScript
      const fn = evaluateTsFunction(res.typescript, "handle");

      expect(
        fn({
          type: "checkout.session.completed",
          data: { object: { id: "cs_1", amount_total: 999 } },
        }),
      ).toBe(999);

      expect(
        fn({
          type: "payment_intent.payment_failed",
          data: {
            object: { id: "pi_2", last_payment_error: "insufficient_funds" },
          },
        }),
      ).toBe("insufficient_funds");
    });

    it("compiles and executes match with destructured and nested record patterns", async () => {
      const code = `
import { fromTs } from "funkscript/schema"

ts {
  export type WebhookEvent =
    | { type: "order.created"; payload: { customerId: string; total: number } }
    | { type: "order.cancelled"; payload: { customerId: string; reason: string } };
}

export Webhook = fromTs(WebhookEvent)

export summarize = (event: Webhook) =>
  match event
    | { type: "order.created", payload } => "{payload.customerId}:{payload.total}"
    | { type: "order.cancelled", payload: { customerId, reason } } => "{customerId}:{reason}"
`.trim();

      const res = await Effect.runPromise(compileString(code));
      expect(res.typescript).toContain("const { payload } = $matched;");
      expect(res.typescript).toContain(
        "const { payload: { customerId, reason } } = $matched;",
      );

      const fn = evaluateTsFunction(res.typescript, "summarize");

      expect(
        fn({
          type: "order.created",
          payload: { customerId: "cust_1", total: 150 },
        }),
      ).toBe("cust_1:150");

      expect(
        fn({
          type: "order.cancelled",
          payload: { customerId: "cust_2", reason: "fraud" },
        }),
      ).toBe("cust_2:fraud");
    });

    it("compiles and executes match with when guards on narrowed union variants", async () => {
      const code = `
import { fromTs } from "funkscript/schema"

ts {
  export type StripeEvent =
    | { type: "checkout.session.completed"; data: { object: { id: string; amount_total: number } } }
    | { type: "payment_intent.payment_failed"; data: { object: { id: string; last_payment_error: string } } };
}

export Event = fromTs(StripeEvent)

export classify = (event: Event) =>
  match event
    | { type: "checkout.session.completed" } when event.data.object.amount_total > 1000 => "vip"
    | { type: "checkout.session.completed" } => "standard"
    | { type: "payment_intent.payment_failed" } => "failed"
`.trim();

      const res = await Effect.runPromise(compileString(code));
      expect(res.typescript).toContain(
        '.with({ type: "checkout.session.completed" }, (event) => event.data.object.amount_total > 1000, (event) => "vip" as const)',
      );
      expect(res.typescript).toContain(
        '.with({ type: "checkout.session.completed" }, (event) => "standard" as const)',
      );

      const fn = evaluateTsFunction(res.typescript, "classify");

      expect(
        fn({
          type: "checkout.session.completed",
          data: { object: { id: "cs_1", amount_total: 5000 } },
        }),
      ).toBe("vip");

      expect(
        fn({
          type: "checkout.session.completed",
          data: { object: { id: "cs_2", amount_total: 50 } },
        }),
      ).toBe("standard");

      expect(
        fn({
          type: "payment_intent.payment_failed",
          data: { object: { id: "pi_1", last_payment_error: "expired_card" } },
        }),
      ).toBe("failed");
    });

    it("compiles or-patterns combining record pattern variants", async () => {
      const code = `
import { fromTs } from "funkscript/schema"

ts {
  export type Notification =
    | { channel: "email"; recipient: string; subject: string }
    | { channel: "sms"; recipient: string; body: string }
    | { channel: "push"; deviceToken: string };
}

export Notice = fromTs(Notification)

export getTarget = (n: Notice) =>
  match n
    | { channel: "email" } | { channel: "sms" } => n.recipient
    | { channel: "push" } => n.deviceToken
`.trim();

      const res = await Effect.runPromise(compileString(code));
      expect(res.typescript).toContain(
        'P.union({ channel: "email" }, { channel: "sms" })',
      );

      const fn = evaluateTsFunction(res.typescript, "getTarget");

      expect(
        fn({
          channel: "email",
          recipient: "alice@example.com",
          subject: "Hello",
        }),
      ).toBe("alice@example.com");
      expect(fn({ channel: "sms", recipient: "+1234567890", body: "Hi" })).toBe(
        "+1234567890",
      );
      expect(fn({ channel: "push", deviceToken: "tok_abc" })).toBe("tok_abc");
    });

    it("formats record patterns and guards cleanly", () => {
      const unformatted = `
export check = (event: Event) =>
  match event
    | { type: "checkout.session.completed", data } when flag => "ok"
    | { type: "payment_intent.payment_failed" } => "err"
`.trim();

      const formatted = format(unformatted);
      expect(formatted).toContain(
        '    | { type: "checkout.session.completed", data } when flag => "ok"\n',
      );
      expect(formatted).toContain(
        '    | { type: "payment_intent.payment_failed" } => "err"\n',
      );
      expect(format(formatted)).toBe(formatted);
    });

    it("destructures array patterns and rest elements inside Some(...) matches", async () => {
      const source = `
import { Option } from "effect"

export headOrEmpty = (optList: Option<Array<String>>) =>
  match optList
    | Some([head, ...tail]) => "{head} (1)"
    | Some([]) => "empty"
    | None => "none"
`;
      const res = await Effect.runPromise(compileString(source));
      expect(res.typescript).toContain("({ value: [head, ...tail] }) =>");
      const checked = await Effect.runPromise(
        typeCheckSource(source, "array-pattern.fun"),
      );
      expect(checked.success, checked.formattedOutput).toBe(true);
      const headOrEmpty = evaluateTsFunction(res.typescript, "headOrEmpty");
      expect(headOrEmpty(Option.some(["alpha", "beta", "gamma"]))).toBe(
        "alpha (1)",
      );
      expect(headOrEmpty(Option.some([]))).toBe("empty");
      expect(headOrEmpty(Option.none())).toBe("none");
    });

    it("matches and destructures record rest properties", async () => {
      const source = `
schema Event =
  | { type: "order", id: String, priority: String, source: String }
  | { type: "ping", timestamp: String }
  | { type: "other" }

export inspectEvent = (event: Event) =>
  match event
    | { type: "order", id, ...meta } => "{id}:{meta.priority}"
    | { type: "ping", ...rest } => rest.timestamp
    | _ => "unknown"
`;
      const res = await Effect.runPromise(compileString(source));
      expect(res.typescript).toContain(".with");
      const inspectEvent = evaluateTsFunction(res.typescript, "inspectEvent");
      expect(
        inspectEvent({
          type: "order",
          id: "ORD-123",
          priority: "high",
          source: "web",
        }),
      ).toBe("ORD-123:high");
      expect(
        inspectEvent({
          type: "ping",
          timestamp: "2026-11-25",
        }),
      ).toBe("2026-11-25");
      expect(inspectEvent({ type: "other" })).toBe("unknown");
    });

    it("matches literals and record patterns inside Some(...) Option variants", async () => {
      const source = `
import { Option } from "effect"

export route = (opt) =>
  match opt
    | Some(42) => "forty-two"
    | Some({ role: "admin", name }) => "Admin {name}"
    | Some({ role: "guest" }) => "Guest"
    | Some(1 | 2 | 3) => "small"
    | None => "none"
    | _ => "other"
`;
      const res = await Effect.runPromise(compileString(source));
      const route = evaluateTsFunction(res.typescript, "route");
      expect(route(Option.some(42))).toBe("forty-two");
      expect(route(Option.some({ role: "admin", name: "Alice" }))).toBe(
        "Admin Alice",
      );
      expect(route(Option.some({ role: "guest" }))).toBe("Guest");
      expect(route(Option.some(2))).toBe("small");
      expect(route(Option.none())).toBe("none");
      expect(route(Option.some(999))).toBe("other");
    });

    it("matches and extracts rest properties inside Some(...) record patterns", async () => {
      const source = `
import { Option } from "effect"

export handleOptionalOrder = (opt) =>
  match opt
    | Some({ type: "order", id, ...meta }) => "{id} {meta.channel}"
    | None => "none"
`;
      const res = await Effect.runPromise(compileString(source));
      expect(res.typescript).toContain(
        "({ value: { type: _type, id, ...meta } }) =>",
      );
      const handleOptionalOrder = evaluateTsFunction(
        res.typescript,
        "handleOptionalOrder",
      );
      expect(
        handleOptionalOrder(
          Option.some({ type: "order", id: "O1", channel: "in-store" }),
        ),
      ).toBe("O1 in-store");
      expect(handleOptionalOrder(Option.none())).toBe("none");
    });

    it("type-checks and destructures typed Some record payloads", async () => {
      const source = `import { Option } from "effect"
schema Person = { name: String, age: Number }
export label = (input: Option<Person>): String =>
  match input
    | Some({ name, age }) => "{name}:{age}"
    | None => "none"`;
      const result = await Effect.runPromise(
        compileString(source, "record-payload.fun"),
      );
      expect(result.typescript).toContain("({ value: { name, age } }) =>");
      const checked = await Effect.runPromise(
        typeCheckSource(source, "record-payload.fun"),
      );
      expect(checked.success, checked.formattedOutput).toBe(true);
      const label = evaluateTsFunction(result.typescript, "label");
      expect(label(Option.some({ name: "Ada", age: 36 }))).toBe("Ada:36");
      expect(label(Option.none())).toBe("none");
    });

    it("matches native JavaScript errors via ts-pattern P.instanceOf", async () => {
      const source = `
export classifyError = (err) =>
  match err
    | TypeError(msg) => "type error: {msg}"
    | RangeError => "range error"
    | Error("not found") => "not found error"
    | Error => "generic error"
    | _ => "unknown"
`;
      const res = await Effect.runPromise(compileString(source));
      expect(res.typescript).toContain("P.instanceOf(TypeError)");
      expect(res.typescript).toContain("P.instanceOf(RangeError)");
      expect(res.typescript).toContain("P.instanceOf(Error)");

      const classifyError = evaluateTsFunction(res.typescript, "classifyError");
      expect(classifyError(new TypeError("bad argument"))).toBe(
        "type error: bad argument",
      );
      expect(classifyError(new RangeError("out of bounds"))).toBe(
        "range error",
      );
      expect(classifyError(new Error("not found"))).toBe("not found error");
      expect(classifyError(new Error("something else"))).toBe("generic error");
      expect(classifyError("just a string")).toBe("unknown");
    });

    it("matches custom schema constructor patterns with literals and extracts variables by name", async () => {
      const source = `
export schema Shape =
  | Circle(radius: Number)
  | Rectangle(width: Number, height: Number)
  | Dot

export classifyShape = (s) =>
  match s
    | Circle(0) => "point circle"
    | Circle(r) => "circle: {r}"
    | Rectangle(10, h) => "ten-wide: {h}"
    | Rectangle(w, h) => "rect: {w}x{h}"
    | Dot => "dot"
`;
      const res = await Effect.runPromise(compileString(source));
      expect(res.typescript).toContain('{ _tag: "Circle", radius: 0 }');
      expect(res.typescript).toContain('{ _tag: "Rectangle", width: 10 }');

      const exports = evaluateTsExports(res.typescript);
      const { Circle, Rectangle, Dot, classifyShape } = exports;
      expect(classifyShape(Circle(0))).toBe("point circle");
      expect(classifyShape(Circle(5))).toBe("circle: 5");
      expect(classifyShape(Rectangle(10, 20))).toBe("ten-wide: 20");
      expect(classifyShape(Rectangle(15, 30))).toBe("rect: 15x30");
      expect(classifyShape(Dot)).toBe("dot");
    });

    it("unpacks nested Some(Some(x)) patterns including guards", async () => {
      const source = `
import { Option } from "effect"

export unwrapNested = (opt: Option<Option<Number>>) =>
  match opt
    | Some(Some(x)) when x > 10 => x * 2
    | Some(Some(x)) => x
    | Some(None) => -1
    | None => 0
`;
      const res = await Effect.runPromise(compileString(source));
      const unwrapNested = evaluateTsFunction(res.typescript, "unwrapNested");
      expect(unwrapNested(Option.some(Option.some(15)))).toBe(30);
      expect(unwrapNested(Option.some(Option.some(4)))).toBe(4);
      expect(unwrapNested(Option.some(Option.none()))).toBe(-1);
      expect(unwrapNested(Option.none())).toBe(0);
    });

    it("unpacks nested record and constructor patterns inside custom variants", async () => {
      const source = `
import { Option } from "effect"

export schema Box =
  | Pair(payload: { a: Number, b: Number })
  | OptVal(value: Option<Number>)
  | Empty

export evalBox = (box: Box) =>
  match box
    | Pair({ a, b }) when a #= 10 => a - b
    | Pair({ a, b }) => a + b
    | OptVal(Some(n)) => n
    | OptVal(None) => 0
    | Empty => -1
`;
      const res = await Effect.runPromise(compileString(source));
      const { Pair, OptVal, Empty, evalBox } = evaluateTsExports(
        res.typescript,
      );
      expect(evalBox(Pair({ a: 10, b: 3 }))).toBe(7);
      expect(evalBox(Pair({ a: 2, b: 5 }))).toBe(7);
      expect(evalBox(OptVal(Option.some(42)))).toBe(42);
      expect(evalBox(OptVal(Option.none()))).toBe(0);
      expect(evalBox(Empty)).toBe(-1);
    });

    it("unpacks bindings in OrPattern of RecordPatterns", async () => {
      const source = `
export extractSameField = (item) =>
  match item
    | { kind: "a", value } | { kind: "b", value } when value #= 7 => value * 10
    | { kind: "a", value } | { kind: "b", value } => value
    | _ => 0

export extractDiffFields = (item) =>
  match item
    | { kind: "left", left: v } | { kind: "right", right: v } => v
    | _ => 0
`;
      const res = await Effect.runPromise(compileString(source));
      expect(res.typescript).toContain("({ value }, item) =>");
      const { extractSameField, extractDiffFields } = evaluateTsExports(
        res.typescript,
      );
      expect(extractSameField({ kind: "a", value: 7 })).toBe(70);
      expect(extractSameField({ kind: "b", value: -3 })).toBe(-3);
      expect(extractDiffFields({ kind: "left", left: 11 })).toBe(11);
      expect(extractDiffFields({ kind: "right", right: 22 })).toBe(22);
      let reads = 0;
      const observed = {
        kind: "a",
        get value() {
          reads++;
          return 7;
        },
      };
      expect(extractSameField(observed)).toBe(70);
      expect(reads).toBe(3);
    });

    it("type-checks same-layout alternatives while retaining the full scrutinee", async () => {
      const source = `ts { type Item = { kind: "a", value: number } | { kind: "b", value: number } | { kind: "other" }; }
export total = (item: Item): Number =>
  match item
    | { kind: "a", value } | { kind: "b", value } => value + item.value
    | _ => 0`;
      const checked = await Effect.runPromise(
        typeCheckSource(source, "or-binding.fun"),
      );
      expect(checked.success, checked.formattedOutput).toBe(true);
      const result = await Effect.runPromise(
        compileString(source, "or-binding.fun"),
      );
      expect(result.typescript).toContain("({ value }, item) =>");
      const total = evaluateTsFunction(result.typescript, "total");
      expect(total({ kind: "a", value: 4 })).toBe(8);
      expect(total({ kind: "other" })).toBe(0);
    });
  });

  describe("12. Literal Union Preservation in Match Expressions", () => {
    it("preserves string-literal unions across return types, typed bindings, call args, inferred returns, and nested/pipeline matches", async () => {
      const source = `export schema FeedTab = "global" | "following" | "tag"

export schema Route =
  | Home
  | Following
  | Tag(name: String)

export acceptTab = (tab: FeedTab): String => tab

export feedName = (following: Boolean): FeedTab =>
  match following
    | true => "following"
    | false => "global"

export pickTab = (activeTag: String, following: Boolean): FeedTab =>
  activeFeed: FeedTab = match activeTag #! ""
    | true => "tag"
    | false => feedName(following)
  => activeFeed

export inferredFeed = (following: Boolean) =>
  match following
    | true => "following"
    | false => "global"

export useInferred = (following: Boolean): FeedTab => inferredFeed(following)

export directArg = (following: Boolean): String =>
  acceptTab(
    match following
      | true => "following"
      | false => "global"
  )

export untypedBindingArg = (following: Boolean): String =>
  tab = match following
    | true => "following"
    | false => "global"
  => acceptTab(tab)

export nestedAndPipe = (route: Route, following: Boolean): FeedTab =>
  match route
    | Home =>
      following |> match
        | true => "following"
        | false => "global"
    | Following => "following"
    | Tag(_) => "tag"

export blockArms = (activeTag: String, following: Boolean): FeedTab =>
  match activeTag #! ""
    | true =>
      note = "using tag"
      "tag"
    | false =>
      => feedName(following)`;

      const checked = await Effect.runPromise(
        typeCheckSource(source, "match-literal-union.fun"),
      );
      expect(checked.success, checked.formattedOutput).toBe(true);

      const compiled = await Effect.runPromise(
        compileString(source, "match-literal-union.fun"),
      );
      const mod = evaluateTsExports(compiled.typescript);
      expect(mod.feedName(true)).toBe("following");
      expect(mod.feedName(false)).toBe("global");
      expect(mod.pickTab("news", false)).toBe("tag");
      expect(mod.pickTab("", true)).toBe("following");
      expect(mod.useInferred(false)).toBe("global");
      expect(mod.directArg(true)).toBe("following");
      expect(mod.untypedBindingArg(false)).toBe("global");
      expect(mod.nestedAndPipe({ _tag: "Home" }, true)).toBe("following");
      expect(mod.nestedAndPipe({ _tag: "Tag", name: "x" }, false)).toBe("tag");
      expect(mod.blockArms("news", false)).toBe("tag");
      expect(mod.blockArms("", true)).toBe("following");

      const earlyReturnSource = `export schema FeedTab = "global" | "following" | "tag"

export blockWithWhen = (activeTag: String): FeedTab =>
  match activeTag #! ""
    | true =>
      when activeTag #= "all" => "global"
      "tag"
    | false => "following"`;
      const checkedEarly = await Effect.runPromise(
        typeCheckSource(earlyReturnSource, "match-early-return-literal.fun", {
          allowEarlyReturns: true,
        }),
      );
      expect(checkedEarly.success, checkedEarly.formattedOutput).toBe(true);
    });

    it("preserves numeric and boolean literal unions and subjectless match literal unions", async () => {
      const source = `ts { export type Sign = -1 | 0 | 1; export type OnlyTrue = true; }
export schema HttpCode = 200 | 404 | 500
export schema FeedTab = "global" | "following" | "tag"

export acceptTab = (tab: FeedTab): String => tab

export signOf = (n: Number): Sign =>
  match n
    | 0 => 0
    | 1 => 1
    | _ => -1

export httpCode = (ok: Boolean): HttpCode =>
  match ok
    | true => 200
    | false => 500

export alwaysTrue = (n: Number): OnlyTrue =>
  match n
    | 0 => true
    | _ => true

export subjectlessTernary = (activeTag: String, following: Boolean): FeedTab =>
  match
    | activeTag #! "" => "tag"
    | following => "following"
    | _ => "global"

export subjectlessDirectArg = (activeTag: String, following: Boolean): String =>
  acceptTab(
    match
      | activeTag #! "" => "tag"
      | _ => subjectlessTernary("", following)
  )

export subjectlessBlock = (flag: Boolean): FeedTab =>
  match
    | flag =>
      label = "picked"
      "following"
    | _ => "global"

export singleArmSubjectless = (flag: Boolean) =>
  match
    | flag => "tag"

export useSingleArm = (flag: Boolean): FeedTab => singleArmSubjectless(flag)

export mixedWithString = (flag: Boolean, fallback: String): String =>
  match flag
    | true => "tag"
    | false => fallback

export discriminatedRecordBinding = (ok: Boolean) =>
  result: { status: "ok", value: Number } | { status: "err", message: String } = match ok
    | true => { status: "ok", value: 42 }
    | false => { status: "err", message: "boom" }
  => result`;

      const checked = await Effect.runPromise(
        typeCheckSource(source, "match-numeric-subjectless.fun"),
      );
      expect(checked.success, checked.formattedOutput).toBe(true);

      const compiled = await Effect.runPromise(
        compileString(source, "match-numeric-subjectless.fun"),
      );
      const mod = evaluateTsExports(compiled.typescript);
      expect(mod.signOf(0)).toBe(0);
      expect(mod.signOf(1)).toBe(1);
      expect(mod.signOf(-5)).toBe(-1);
      expect(mod.httpCode(true)).toBe(200);
      expect(mod.httpCode(false)).toBe(500);
      expect(mod.alwaysTrue(1)).toBe(true);
      expect(mod.subjectlessTernary("news", false)).toBe("tag");
      expect(mod.subjectlessTernary("", true)).toBe("following");
      expect(mod.subjectlessTernary("", false)).toBe("global");
      expect(mod.subjectlessDirectArg("", false)).toBe("global");
      expect(mod.subjectlessBlock(true)).toBe("following");
      expect(mod.useSingleArm(true)).toBe("tag");
      expect(mod.mixedWithString(false, "custom")).toBe("custom");
      expect(mod.discriminatedRecordBinding(true)).toEqual({
        status: "ok",
        value: 42,
      });
    });

    it("rejects invalid string or numeric literals returned from match against a literal union", async () => {
      const invalidString = `export schema FeedTab = "global" | "following" | "tag"

export badFeed = (following: Boolean): FeedTab =>
  match following
    | true => "following"
    | false => "other"`;

      const checkedString = await Effect.runPromise(
        typeCheckSource(invalidString, "match-invalid-string-literal.fun"),
      );
      expect(checkedString.success).toBe(false);
      expect(checkedString.formattedOutput).toContain('"other"');

      const invalidNumber = `export schema Code = 200 | 404

export badCode = (ok: Boolean): Code =>
  match ok
    | true => 200
    | false => 500`;

      const checkedNumber = await Effect.runPromise(
        typeCheckSource(invalidNumber, "match-invalid-number-literal.fun"),
      );
      expect(checkedNumber.success).toBe(false);
      expect(checkedNumber.formattedOutput).toContain("500");
    });
  });
});
