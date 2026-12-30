import { describe, expect, it } from "vitest";
import { Effect } from "effect";
import { compileString } from "../src/compiler.js";
import { typeCheckSource } from "../src/compiler/check.js";
import { format } from "../src/formatter/index.js";
import { Lexer } from "../src/lexer/lexer.js";
import { TokenType } from "../src/lexer/tokens.js";
import { complete } from "../src/lsp/completion.js";
import { findHover } from "../src/lsp/hover.js";
import { prepareRename, rename } from "../src/lsp/navigation.js";
import { Parser } from "../src/parser/parser.js";

const lex = (source: string) => new Lexer(source, "unicode.fun").tokenize();

const parse = (source: string) => {
  const tokens = lex(source);
  return new Parser(tokens, "unicode.fun", source).parse();
};

const identifierTokens = (source: string) =>
  lex(source)
    .filter(
      (token) =>
        token.type === TokenType.IDENTIFIER ||
        token.type === TokenType.UPPER_IDENTIFIER,
    )
    .map((token) => [token.value, token.type]);

describe("Unicode identifiers", () => {
  it("classifies cased identifiers by their first letter and allows caseless bindings", () => {
    expect(
      identifierTokens("café Éclair привет Привет 名前 𐐨name 𐐀Shape"),
    ).toEqual([
      ["café", TokenType.IDENTIFIER],
      ["Éclair", TokenType.UPPER_IDENTIFIER],
      ["привет", TokenType.IDENTIFIER],
      ["Привет", TokenType.UPPER_IDENTIFIER],
      ["名前", TokenType.IDENTIFIER],
      ["𐐨name", TokenType.IDENTIFIER],
      ["𐐀Shape", TokenType.UPPER_IDENTIFIER],
    ]);
  });

  it("tokenizes astral-plane JSX tag and attribute names", () => {
    const tokens = new Lexer('<𐐀Box 𐐨prop="x" />', "unicode.funx").tokenize();

    expect(
      tokens.some(
        (token) =>
          token.type === TokenType.UPPER_IDENTIFIER && token.value === "𐐀Box",
      ),
    ).toBe(true);
    expect(
      tokens.some(
        (token) =>
          token.type === TokenType.JSX_ATTRIBUTE_NAME &&
          token.value === "𐐨prop",
      ),
    ).toBe(true);
  });

  it("parses Unicode bindings, fields, and schema names", () => {
    const program = parse(
      `
export café = 1
export schema Éclair = { nom: String, 名前: String }
export привет = "мир"
`.trim(),
    );

    expect(program.body).toHaveLength(3);
  });

  it("rejects caseless schema names with the normal UpperCamel diagnostic", () => {
    expect(() => parse("export schema 名前 = { nom: String }")).toThrow(
      /Expected UpperCamel identifier/,
    );
  });

  it("compiles and type-checks Unicode identifiers", async () => {
    const source = `
export café = 1
export naïve = café + 1
export schema Éclair = { nom: String }
export schema Ωmega = { valeur: Number }
export привет = "мир"
export 名前 = "太郎"
export 𐐨name = 1
export schema 𐐀Shape = { id: String }
`.trim();

    const checked = await Effect.runPromise(
      typeCheckSource(source, "unicode.fun"),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);

    const compiled = await Effect.runPromise(compileString(source));
    expect(compiled.typescript).toContain("export const café = 1;");
    expect(compiled.typescript).toContain("export const naïve");
    expect(compiled.typescript).toContain(
      "export const Éclair = Schema.Struct",
    );
    expect(compiled.typescript).toContain("export const Ωmega = Schema.Struct");
    expect(compiled.typescript).toContain('export const привет = "мир";');
    expect(compiled.typescript).toContain('export const 名前 = "太郎";');
    expect(compiled.typescript).toContain("export const 𐐨name = 1;");
    expect(compiled.typescript).toContain(
      "export const 𐐀Shape = Schema.Struct",
    );
  });

  it("formats Unicode identifiers without rewriting them", () => {
    const formatted = format('café=1\nÉclair={nom:"ok"}\n');
    expect(formatted).toContain("café = 1");
    expect(formatted).toContain('Éclair = { nom: "ok" }');
  });

  it("maps a type diagnostic back to a Unicode identifier", async () => {
    const result = await Effect.runPromise(
      typeCheckSource('export café: Number = "pas un nombre"', "unicode.fun"),
    );

    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0]).toMatchObject({
      file: "unicode.fun",
      line: 1,
      column: 8,
    });
    expect(result.diagnostics[0]!.formatted).toContain(
      'export café: Number = "pas un nombre"',
    );
  });

  describe("language server integration", () => {
    const uri = "file:///unicode.fun";
    const source = "export café = 1\nexport value = café + 1";

    it("hovers and completes Unicode bindings", () => {
      const hover = findHover(source, uri, { line: 0, character: 8 });
      expect(hover?.contents).toMatchObject({
        value: expect.stringContaining("café"),
      });

      const items = complete(source, uri, { line: 1, character: 19 }, [
        { uri, text: source },
      ]);
      expect(items.map((item) => item.label)).toContain("café");
    });

    it("prepares and applies Unicode renames", () => {
      const docs = [{ uri, text: source }];
      expect(
        prepareRename(source, uri, { line: 0, character: 8 }, docs),
      ).toMatchObject({
        placeholder: "café",
        range: {
          start: { line: 0, character: 7 },
          end: { line: 0, character: 11 },
        },
      });

      const edit = rename(source, uri, { line: 0, character: 8 }, "thé", docs);
      const edits = edit?.changes?.[uri] ?? [];
      expect(edits.some((item) => item.newText === "thé")).toBe(true);
    });
  });
});
