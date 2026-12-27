import { describe, expect, it } from "vitest";
import { Effect } from "effect";
import { typeCheckSource } from "../src/compiler/check.js";
import { compileString } from "../src/compiler.js";

const compile = async (code: string, filename = "test.fun") =>
  Effect.runPromise(compileString(code, filename));

describe("Type-Directed Abstract Function Resolution (TASK-076)", () => {
  it("resolves multiple bare stages on a custom abstraction and chains inferred output types", async () => {
    const code = `
ts {
  export interface HttpClient { readonly url: string; }
  export namespace HttpClient {
    export const Afn = (c: HttpClient): HttpResponse => ({ status: 200 });
  }
  export interface HttpResponse { readonly status: number; }
  export namespace HttpResponse {
    export const Bfn = (r: HttpResponse): string => "ok";
  }
}

export test = (c: HttpClient) => c |> Afn |> Bfn
`.trim();

    const result = await compile(code);
    expect(result.typescript).toContain("HttpClient.Afn");
    expect(result.typescript).toContain("HttpResponse.Bfn");
    expect(result.typescript).toContain(
      "pipe(\n  c,\n  HttpClient.Afn,\n  HttpResponse.Bfn\n)",
    );
  });

  it("resolves pipeline call stages with arguments on abstractions", async () => {
    const code = `
ts {
  export interface HttpClient { readonly url: string; }
  export namespace HttpClient {
    export const get = (path: string) => (c: HttpClient): HttpResponse => ({ status: 200, body: path });
  }
  export interface HttpResponse { readonly status: number; readonly body: string; }
  export namespace HttpResponse {
    export const json = (r: HttpResponse): string => r.body;
  }
}

export test = (c: HttpClient) => c |> get("/api/items") |> json
`.trim();

    const result = await compile(code);
    expect(result.typescript).toContain('HttpClient.get("/api/items")');
    expect(result.typescript).toContain("HttpResponse.json");
    expect(result.typescript).toContain(
      'pipe(\n  c,\n  HttpClient.get("/api/items"),\n  HttpResponse.json\n)',
    );
  });

  it("respects user bindings that share built-in names", async () => {
    const { typescript } = await compile(`
import decodeJson from "./tools"
import { make as Map, makeWeak as WeakMap, today as Date } from "./factories"
Brand = (value: String) => value
lessThan = (x: Number, y: Number) => x
export a = decodeJson("hi")
export b = Brand("hi")
export c = Map("hi")
export d = WeakMap("hi")
export e = Date("hi")
export f = lessThan(1, 2)
export g = (isGreaterThan: (x: Number, y: Number) => Number) => isGreaterThan(1, 2)
`);
    for (const name of ["decodeJson", "Brand", "Map", "WeakMap", "Date"])
      expect(typescript).toContain(`= ${name}("hi")`);
    expect(typescript).toContain("= lessThan(1, 2)");
    expect(typescript).toContain("=> isGreaterThan(1, 2)");
  });

  it("rejects removed bare comparison names in direct calls and pipelines", async () => {
    const names = [
      "lessThan",
      "greaterThan",
      "lessThanOrEqualTo",
      "greaterThanOrEqualTo",
    ];
    const source = names
      .map((name, i) => `export test${i} = ${name}(1, 2)`)
      .join("\n");
    const result = await Effect.runPromise(
      typeCheckSource(source, "removed-comparisons.fun"),
    );
    for (const name of names) {
      expect(
        result.diagnostics.some((d) => d.message.includes(`'${name}'`)),
      ).toBe(true);
    }
    await expect(
      compile("export test = (n: Number) => n |> lessThan(5)"),
    ).rejects.toThrow("lessThan cannot be resolved for Number");
  });

  it("resolves score |> isLessThan(deadline) against Number and lowers to Number.isLessThan", async () => {
    const code = `
export check = (score: Number, deadline: Number) => score |> isLessThan(deadline)
export checkGt = (score: Number, limit: Number) => score |> isGreaterThan(limit)
export checkLte = (score: Number, bound: Number) => score |> isLessThanOrEqualTo(bound)
export checkGte = (score: Number, bound: Number) => score |> isGreaterThanOrEqualTo(bound)
export checkBetween = (score: Number, min: Number, max: Number) => score |> between(min, max)
`.trim();

    const result = await compile(code);
    expect(result.typescript).toContain(
      'import { Number, pipe } from "effect";',
    );
    expect(result.typescript).toContain(
      "pipe(\n  score,\n  Number.isLessThan(deadline)\n)",
    );
    expect(result.typescript).toContain(
      "pipe(\n  score,\n  Number.isGreaterThan(limit)\n)",
    );
    expect(result.typescript).toContain(
      "pipe(\n  score,\n  Number.isLessThanOrEqualTo(bound)\n)",
    );
    expect(result.typescript).toContain(
      "pipe(\n  score,\n  Number.isGreaterThanOrEqualTo(bound)\n)",
    );
    expect(result.typescript).toContain(
      "pipe(\n  score,\n  Number.between(min, max)\n)",
    );
  });

  it("resolves timestamp |> isLessThan(deadline) against DateTime and lowers to DateTime.isLessThan", async () => {
    const code = `
import { DateTime } from "effect"

export isBefore = (t: DateTime.Utc, deadline: DateTime.Utc) => t |> isLessThan(deadline)
export isAfter = (t: DateTime.Utc, deadline: DateTime.Utc) => t |> isGreaterThan(deadline)
`.trim();

    const result = await compile(code);
    expect(result.typescript).toContain("DateTime.isLessThan(deadline)");
    expect(result.typescript).toContain("DateTime.isGreaterThan(deadline)");
  });

  it("resolves direct comparison calls preserving argument order", async () => {
    const code = `
export directNum = (score: Number, deadline: Number) => isLessThan(score, deadline)
export directGt = (score: Number, deadline: Number) => isGreaterThan(score, deadline)
export directLte = (score: Number, deadline: Number) => isLessThanOrEqualTo(score, deadline)
export directGte = (score: Number, deadline: Number) => isGreaterThanOrEqualTo(score, deadline)
export directBetween = (score: Number, min: Number, max: Number) => between(score, min, max)
`.trim();

    const result = await compile(code);
    expect(result.typescript).toContain("Number.isLessThan(score, deadline)");
    expect(result.typescript).toContain(
      "Number.isGreaterThan(score, deadline)",
    );
    expect(result.typescript).toContain(
      "Number.isLessThanOrEqualTo(score, deadline)",
    );
    expect(result.typescript).toContain(
      "Number.isGreaterThanOrEqualTo(score, deadline)",
    );
    expect(result.typescript).toContain("Number.between(score, min, max)");
  });

  it("resolves direct comparison calls on DateTime", async () => {
    const code = `
import { DateTime } from "effect"

export isBefore = (t: DateTime.Utc, deadline: DateTime.Utc) => isLessThan(t, deadline)
`.trim();

    const result = await compile(code);
    expect(result.typescript).toContain("DateTime.isLessThan(t, deadline)");
  });

  it("reports actionable diagnostic for missing function on abstraction", async () => {
    const code = `
ts {
  export interface HttpClient { readonly url: string; }
  export namespace HttpClient {
    export const Afn = (c: HttpClient): string => "ok";
  }
}

export test = (c: HttpClient) => c |> NonExistentFn
`.trim();

    await expect(compile(code)).rejects.toThrow(
      "NonExistentFn cannot be resolved for HttpClient. Explicit Module.NonExistentFn qualification is available.",
    );
  });

  it("reports diagnostic for comparison on non-ordered operand", async () => {
    const code = `export test = (name: String, other: String) => name |> isLessThan(other)`;
    await expect(compile(code)).rejects.toThrow(
      "< or comparison 'isLessThan' is only available for supported ordered types (Number, DateTime); this operand has type string. Use Order.isLessThan(...) or an explicit domain Order. See docs/syntax.md#42-equality-and-comparisons.",
    );
  });

  it("reports diagnostic for direct comparison on non-ordered operand", async () => {
    const code = `export test = (name: String, other: String) => isLessThan(name, other)`;
    await expect(compile(code)).rejects.toThrow(
      "comparison 'isLessThan' is only available for supported ordered types (Number, DateTime); this operand has type string. Use Order.isLessThan(...) or an explicit domain Order. See docs/syntax.md#42-equality-and-comparisons.",
    );
  });

  it("preserves explicit Module.function qualification as an escape hatch", async () => {
    const code = `
ts {
  export interface HttpClient { readonly url: string; }
  export namespace HttpClient {
    export const Afn = (c: HttpClient): HttpResponse => ({ status: 200 });
  }
  export interface HttpResponse { readonly status: number; }
  export namespace HttpResponse {
    export const Bfn = (r: HttpResponse): string => "ok";
  }
}

export test = (c: HttpClient) => c |> HttpClient.Afn |> HttpResponse.Bfn
`.trim();

    const result = await compile(code);
    expect(result.typescript).toContain(
      "pipe(\n  c,\n  HttpClient.Afn,\n  HttpResponse.Bfn\n)",
    );
  });
});
