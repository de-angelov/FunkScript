import { describe, expect, it } from "vitest";
import { expectSync } from "../src/interop/runtime.js";
import { execute, typeCheck } from "./helpers/index.js";

const conversionDiagnostics = (result: Awaited<ReturnType<typeof typeCheck>>) =>
  result.diagnostics.filter(
    ({ diagnosticCode }) => diagnosticCode === "FS_STRING_CONVERSION",
  );

describe("strict string conversion", () => {
  it("preserves immediate values and throws for promises and structural thenables", () => {
    const record = { count: 42, then: "ordinary property" };
    const thunk = () => 1;
    expect(expectSync(record)).toBe(record);
    expect(expectSync(thunk)).toBe(thunk);
    expect(expectSync(null)).toBeNull();
    expect(() =>
      expectSync<unknown>(Promise.reject(new Error("later"))),
    ).toThrow("Expected a synchronous value but received a thenable");
    let started = false;
    const lazy = {
      then: () => {
        started = true;
      },
    };
    expect(() => expectSync(lazy)).toThrow(
      "Expected a synchronous value but received a thenable",
    );
    expect(started).toBe(false);
  });

  it("narrows mixed values and rejects known promises in calls and pipelines", async () => {
    const source = `import { expectSync } from "funkscript/runtime"
export read = (value: Number | Promise<Number>): Number => value |> expectSync
export preserve = (value: String | Number | Promise<Boolean>): String | Number => expectSync(value)`;
    const valid = await typeCheck(source, "expect-sync.fun");
    expect(valid.success, valid.formattedOutput).toBe(true);

    for (const expression of ["expectSync(value)", "value |> expectSync"]) {
      const invalid = await typeCheck(
        `import { expectSync } from "funkscript/runtime"\nexport read = (value: Promise<Number>) => ${expression}`,
        "expect-sync.fun",
      );
      expect(invalid.success, invalid.formattedOutput).toBe(false);
    }
  });
  it("allows safe primitives, branded primitives, and strict concatenation", async () => {
    const source = `import { Schema } from "effect"
export schema UserId = String |> Schema.brand("UserId")
export schema Count = Number |> Schema.brand("Count")
export label = (name: String, count: Number, active: Boolean) => "{name}: {count} ({active})"
export backtick = (name: String, count: Number) => \`user: \${name} has \${count}\`
export numeric = (a: Number, b: Number) => a + b
export text = (a: String, b: String) => a + b
export countText = (count: Number) => "Count: {count}"
export boolText = (flag: Boolean) => "flag={flag}"
export branded = (id: UserId, count: Count) => "{id}: {count}"
export mixedUnion = (value: String | Number) => "value={value}"`;
    const checked = await typeCheck(source, "safe-strings.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    expect(conversionDiagnostics(checked)).toEqual([]);
    const result = await execute(source, { filename: "safe-strings.fun" });
    expect(result.label("Ada", 3, true)).toBe("Ada: 3 (true)");
    expect(result.backtick("Ada", 3)).toBe("user: Ada has 3");
    expect(result.numeric(2, 3)).toBe(5);
    expect(result.text("a", "b")).toBe("ab");
    expect(result.countText(3)).toBe("Count: 3");
    expect(result.boolText(true)).toBe("flag=true");
    expect(result.mixedUnion("x")).toBe("value=x");
  }, 60000);

  it("rejects unknown and nested coercions without an unrelated interpolation", async () => {
    for (const source of [
      'export show = (value: Unknown) => "Value: {value}"',
      `ts { const tag = (parts: TemplateStringsArray, value: string) => value }
export schema User = { name: String }
export show = (user: User) => tag\`\${"User: {user}"}\``,
    ]) {
      const result = await typeCheck(source, "unsafe-interpolation.fun");
      expect(conversionDiagnostics(result)).toHaveLength(1);
    }
  });

  it.each([
    [
      "record interpolation",
      `export schema User = { name: String }
export show = (user: User) => "User: {user}"`,
      "String interpolation requires",
    ],
    [
      "array interpolation",
      `export show = (items: Array<String>) => "Items: {items}"`,
      "String interpolation requires",
    ],
    [
      "Option interpolation",
      `import { Option } from "effect"
export show = (value: Option<String>) => "Value: {value}"`,
      "String interpolation requires",
    ],
    [
      "Promise interpolation",
      `export show = (value: Promise<String>) => "Value: {value}"`,
      "String interpolation requires",
    ],
    [
      "nullable interpolation",
      `export show = (value: JSOptional<String>) => "Value: {value}"`,
      "String interpolation requires",
    ],
    [
      "backtick object interpolation",
      "export schema User = { name: String }\nexport show = (user: User) => `User: ${user}`",
      "String interpolation requires",
    ],
    [
      "string plus number",
      `export show = (count: Number) => "Count: " + count`,
      "Operator '+' adds numbers or joins strings",
    ],
    [
      "number plus string",
      `export show = (count: Number) => count + " items"`,
      "Operator '+' adds numbers or joins strings",
    ],
    [
      "string plus boolean",
      `export show = (flag: Boolean) => "flag: " + flag`,
      "Operator '+' adds numbers or joins strings",
    ],
    [
      "record string concatenation",
      `export schema User = { name: String }
export show = (user: User) => "User: " + user`,
      "Operator '+' adds numbers or joins strings",
    ],
    [
      "object plus string",
      `export schema User = { name: String }
export show = (user: User) => user + "!"`,
      "Operator '+' adds numbers or joins strings",
    ],
    [
      "boolean arithmetic",
      `export bad = (flag: Boolean, count: Number) => flag + count`,
      "Operator '+' adds numbers or joins strings",
    ],
    [
      "boolean plus boolean",
      `export bad = (left: Boolean, right: Boolean) => left + right`,
      "Operator '+' adds numbers or joins strings",
    ],
    [
      "ambiguous union concatenation",
      `export bad = (value: String | Number, count: Number) => value + count`,
      "Operator '+' adds numbers or joins strings",
    ],
    [
      "Option concatenation",
      `import { Option } from "effect"
export show = (value: Option<String>) => "Value: " + value`,
      "Operator '+' adds numbers or joins strings",
    ],
    [
      "array concatenation",
      `export show = (items: Array<String>) => "Items: " + items`,
      "Operator '+' adds numbers or joins strings",
    ],
  ])("rejects %s", async (name, source, expectedMessage) => {
    const result = await typeCheck(source, "unsafe-strings.fun");
    expect(result.success).toBe(false);
    const diagnostics = conversionDiagnostics(result);
    expect(diagnostics.length).toBeGreaterThan(0);
    expect(diagnostics[0]).toMatchObject({
      category: "error",
      diagnosticCode: "FS_STRING_CONVERSION",
      explanation: expect.stringContaining(
        name === "Promise interpolation"
          ? "[object Promise]"
          : "[object Object]",
      ),
    });
    expect(diagnostics[0]?.message).toContain(expectedMessage);
  });

  it("guides async-capable TSX renderers to a native Effect binding", async () => {
    const source = `import { renderToStaticMarkup } from "react-dom/server"
Layout = () => <main>hello</main>
render = (deferred: Boolean) =>
  html = renderToStaticMarkup(Layout())
  => match deferred
    | true => Promise.resolve(html)
    | false => html
export show = (deferred: Boolean) => "<!DOCTYPE html>{render(deferred)}"`;
    const result = await typeCheck(source, "async-render.funx");
    expect(conversionDiagnostics(result)).toEqual([
      expect.objectContaining({
        suggestedAction: expect.stringContaining("html <- js render(...)"),
        explanation: expect.stringContaining("[object Promise]"),
      }),
    ]);
  });

  it("allows explicit field interpolation and the legacy tagged-template exception", async () => {
    const source = `export schema User = { name: String }
export show = (user: User) => "User: {user.name}"
ts { const tag = (strings: TemplateStringsArray, ...values: unknown[]): string => strings.join("?") }
export tagged = (user: User) => tag\`User: \${user}\``;
    const checked = await typeCheck(source, "explicit-strings.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    expect(conversionDiagnostics(checked)).toEqual([]);
  }, 60000);
});
