import { String as EffectString } from "effect";
import { describe, expect, it } from "vitest";
import { Lexer } from "../src/lexer/lexer.js";
import { TokenType } from "../src/lexer/tokens.js";
import { validateSyntax } from "../src/lsp/validation.js";
import { findHover } from "../src/lsp/hover.js";
import {
  assertFormattingIdempotent,
  compileAndRun,
  typeCheck,
} from "./helpers/index.js";

describe("regular expressions", () => {
  it("preserves Unicode properties, groups and flags in default exports", () => {
    const source = String.raw`export default /(?<word>\p{Letter}+)/dgimsuy`;
    expect(assertFormattingIdempotent(source).trim()).toBe(source);
  });
  it("preserves Unicode sets on the ES2022 compilation target", async () => {
    const { exports } = await compileAndRun(
      String.raw`export asciiLetter = /[\p{ASCII}&&\p{Letter}]/v`,
    );
    expect(exports.asciiLetter.test("b")).toBe(true);
    expect(exports.asciiLetter.test("β")).toBe(false);
  });
  it("keeps literal text, division and trailing comments distinct", async () => {
    const source = String.raw`export pattern = /["//]a\/b\d+/gi // keep
export quotient = (24 / 3) / 2
`;
    const formatted = assertFormattingIdempotent(source);
    expect(formatted).toContain(String.raw`/["//]a\/b\d+/gi  // keep`);
    const { exports } = await compileAndRun(formatted);
    expect(exports.pattern.test("/A/b12")).toBe(true);
    expect(exports.quotient).toBe(4);
  });
  it("recognizes JSX expression literals and closing tags", () => {
    const tokens = new Lexer(
      "x = <div>{text |> test(/[a/b]/)}</div>",
      "test.funx",
    ).tokenize();
    expect(
      tokens.filter((t) => t.type === TokenType.REGEX).map((t) => t.value),
    ).toEqual(["/[a/b]/"]);
    expect(tokens.some((t) => t.type === TokenType.JSX_CLOSING_TAG_OPEN)).toBe(
      true,
    );
  });
  it("tests from the start without mutating user state", async () => {
    const { exports } =
      await compileAndRun(`export accepts = (s: String, re: RegExp) =>
  match s
    | value when value |> test(re) => true
    | _ => false`);
    for (const re of [/a/g, /a/y]) {
      re.lastIndex = 2;
      expect(exports.accepts("ab", re)).toBe(true);
      expect(exports.accepts("ab", re)).toBe(true);
      expect(re.lastIndex).toBe(2);
    }
  });
  it("respects a locally defined test", async () => {
    const { exports } =
      await compileAndRun(`test = (suffix: String) => (s: String) => s + suffix
export value = "abc" |> test("!")`);
    expect(exports.value).toBe("abc!");
  });
  it("passes patterns to Effect String operations", async () => {
    const { exports } = await compileAndRun(
      String.raw`import { String, Option } from "effect"
export words = "a, b" |> String.split(/[,\s]+/)
export changed = "a11b2" |> String.replace(/\d+/g, "-")
export found = "a1" |> String.match(/\d/) |> Option.isSome
export index = "a1" |> String.search(/\d/) |> Option.getOrElse(() => -1)
export matches = "a1b2" |> String.matchAll(/\d/g)
export replaced = "aba" |> String.replaceAll(/a/g, "x")`,
      { scope: { String: EffectString } },
    );
    expect(exports.words).toEqual(["a", "b"]);
    expect(exports.changed).toBe("a-b-");
    expect(exports.found).toBe(true);
    expect(exports.index).toBe(1);
    expect([...exports.matches]).toHaveLength(2);
    expect(exports.replaced).toBe("xbx");
  });
  it.each(["/(/", "/abc", "/[a/", "/x/ii", "/x/z", "/x/uv", "/a\nb/"])(
    "reports %s in the editor",
    (literal) => {
      const { diagnostics } = validateSyntax(
        "x = " + literal,
        "file:///test.fun",
      );
      expect(diagnostics[0]!.code).toBe("FS_INVALID_REGEX");
      expect(diagnostics[0]!.range.start.character).toBe(4);
    },
  );
  it("reports invalid flags during checking", async () => {
    const { diagnostics } = await typeCheck("x = /x/gg");
    expect(diagnostics[0]!.diagnosticCode).toBe("FS_INVALID_REGEX");
  });
  it("shows RegExp documentation", () => {
    expect(
      JSON.stringify(
        findHover(
          "x = /abc/i",
          "file:///test.fun",
          { line: 0, character: 6 },
          true,
        ),
      ),
    ).toContain("RegExp");
  });
});
