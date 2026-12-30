import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import * as oniguruma from "vscode-oniguruma";
import * as textmate from "vscode-textmate";

const extension = resolve(import.meta.dirname, "../editors/vscode");
const require = createRequire(import.meta.url);

describe("VS Code TextMate grammars", () => {
  it("does not autoclose or bracket-match the comparison operator", async () => {
    const config = JSON.parse(
      await readFile(resolve(extension, "language-configuration.json"), "utf8"),
    );
    expect(
      config.autoClosingPairs.some(
        (pair: { open: string }) => pair.open === "<",
      ),
    ).toBe(false);
    expect(config.brackets.some((pair: string[]) => pair[0] === "<")).toBe(
      false,
    );
  });
  it("loads the registered .fun and .funx scopes and highlights code", async () => {
    const manifest = JSON.parse(
      await readFile(resolve(extension, "package.json"), "utf8"),
    );
    const registrations = new Map<string, string>(
      manifest.contributes.grammars.map(
        (entry: { scopeName: string; path: string }) => [
          entry.scopeName,
          resolve(extension, entry.path),
        ],
      ),
    );
    const wasm = await readFile(
      require.resolve("vscode-oniguruma/release/onig.wasm"),
    );
    await oniguruma.loadWASM(
      wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength),
    );
    const registry = new textmate.Registry({
      onigLib: Promise.resolve({
        createOnigScanner: (patterns) => new oniguruma.OnigScanner(patterns),
        createOnigString: (value) => new oniguruma.OnigString(value),
      }),
      loadGrammar: async (scope) => {
        if (scope === "source.ts") {
          return textmate.parseRawGrammar(
            JSON.stringify({
              scopeName: "source.ts",
              patterns: [
                { name: "comment.line.double-slash.ts", match: "//.*$" },
                {
                  name: "string.quoted.double.ts",
                  begin: '"',
                  end: '"',
                  patterns: [{ match: "\\\\." }],
                },
                { name: "keyword.control.ts", match: "\\b(?:const|return)\\b" },
              ],
            }),
            "typescript.json",
          );
        }
        const file = registrations.get(scope);
        return file
          ? textmate.parseRawGrammar(await readFile(file, "utf8"), file)
          : null;
      },
    });

    for (const scope of ["source.fun", "source.funx"]) {
      const grammar = await registry.loadGrammar(scope);
      expect(grammar, scope).toBeDefined();
      for (const [sample, operator] of [
        ["handleAuthErrors = <R>(operation: Effect<R>) => operation", "=>"],
        ["handle = <R, E>(operation: Effect<R, E>) => operation", "=>"],
        ["handler: Effect<(value: String) => Number>", "=>"],
        ["handler: Effect<String | (value: String) => Number>", "=>"],
        ["handler: Effect<String |>> sync>", "|>>"],
        ["handler: Effect<(value: String) => Result<Number>> = value", "=>"],
        ["handler: Effect<(value: String) => Number |> map>", "|>"],
        ["handler: Effect<(value: String) => Number |>> sync>", "|>>"],
      ] as const) {
        const tokens = grammar!.tokenizeLine(sample, textmate.INITIAL).tokens;
        const token = tokens.find(
          (entry) =>
            sample.slice(entry.startIndex, entry.endIndex) === operator,
        );
        expect(token?.scopes, `${scope}: ${sample}`).toContain(
          operator === "=>"
            ? "keyword.operator.arrow.right.funkscript"
            : "keyword.operator.pipeline.funkscript",
        );
      }
      const declaration = "handleAuthErrors = <R>(operation: Effect<R>) =>";
      const afterDeclaration = grammar!.tokenizeLine(
        declaration,
        textmate.INITIAL,
      );
      const nextLine = "  operation |> catch";
      const nextLineTokens = grammar!.tokenizeLine(
        nextLine,
        afterDeclaration.ruleStack,
      ).tokens;
      const nextPipeline = nextLineTokens.find(
        (token) => nextLine.slice(token.startIndex, token.endIndex) === "|>",
      );
      expect(nextPipeline?.scopes, scope).toContain(
        "keyword.operator.pipeline.funkscript",
      );
      expect(
        nextPipeline?.scopes.some((name) => name.includes("jsx")),
        scope,
      ).toBe(false);
      for (const [sample, word, expected] of [
        [
          "registerHandler = (credentials) => credentials",
          "registerHandler",
          "entity.name.function.funkscript",
        ],
        [
          "session <- Auth.register(credentials)",
          "register",
          "entity.name.function.call.funkscript",
        ],
        [
          "operation |> handleAuthErrors",
          "|>",
          "keyword.operator.pipeline.funkscript",
        ],
        [
          "session <- Auth.register(credentials)",
          "<-",
          "keyword.operator.arrow.left.funkscript",
        ],
        [
          "tailrec loop = (n) => loop(n)",
          "tailrec",
          "keyword.control.funkscript",
        ],
        ["digits = /^a+$/gi", "/^a+$/gi", "string.regexp.funkscript"],
        ["left #= right", "#=", "keyword.operator.comparison.funkscript"],
      ] as const) {
        const token = grammar!
          .tokenizeLine(sample, textmate.INITIAL)
          .tokens.find(
            (token) => sample.slice(token.startIndex, token.endIndex) === word,
          );
        expect(token?.scopes, sample).toContain(expected);
      }
      const line = "export view = (name: String) => <div>{name}</div>";
      const tokens = grammar!.tokenizeLine(line, textmate.INITIAL).tokens;
      expect(
        tokens.some(
          (token) =>
            line.slice(token.startIndex, token.endIndex) === "export" &&
            token.scopes.some((s) => s.startsWith("keyword.")),
        ),
      ).toBe(true);
      expect(
        tokens.some(
          (token) =>
            line.slice(token.startIndex, token.endIndex) === "=>" &&
            token.scopes.some((s) => s.startsWith("keyword.operator.")),
        ),
      ).toBe(true);
      expect(
        tokens.some((token) => token.scopes.some((s) => s.includes("tag"))),
      ).toBe(true);
      const pipeline = "values |> map(fn) |>> sync";
      const pipelineTokens = grammar!.tokenizeLine(
        pipeline,
        textmate.INITIAL,
      ).tokens;
      for (const operator of ["|>", "|>>"]) {
        expect(
          pipelineTokens.some(
            (token) =>
              pipeline.slice(token.startIndex, token.endIndex) === operator &&
              token.scopes.some((s) => s.startsWith("keyword.operator.")),
          ),
        ).toBe(true);
      }
      for (const line of [
        "result = x <y + 2",
        "result = x   <y + 2",
        "result = x <User + 2",
      ]) {
        const comparison = grammar!.tokenizeLine(line, textmate.INITIAL);
        const less = comparison.tokens.find(
          (token) => line.slice(token.startIndex, token.endIndex) === "<",
        );
        expect(less?.scopes, line).toContain(
          "keyword.operator.comparison.funkscript",
        );
        const following = "export next = 3";
        const nextTokens = grammar!.tokenizeLine(
          following,
          comparison.ruleStack,
        ).tokens;
        expect(
          nextTokens.find(
            (token) =>
              following.slice(token.startIndex, token.endIndex) === "export",
          )?.scopes,
          line,
        ).toContain("keyword.control.funkscript");
      }
      const template = "`Hello, ${name}!`";
      const templateTokens = grammar!.tokenizeLine(
        template,
        textmate.INITIAL,
      ).tokens;
      expect(
        templateTokens.some(
          (token) =>
            template
              .slice(token.startIndex, token.endIndex)
              .includes("Hello") &&
            token.scopes.some((s) => s.startsWith("string.")),
        ),
      ).toBe(true);

      const generic = "value: Option<String> = None()";
      const genericTokens = grammar!.tokenizeLine(
        generic,
        textmate.INITIAL,
      ).tokens;
      const genericType = genericTokens.find(
        (token) => generic.slice(token.startIndex, token.endIndex) === "String",
      );
      expect(genericType?.scopes).toContain("entity.name.type.funkscript");
      expect(genericType?.scopes).not.toContain(
        "support.class.component.funkscript",
      );

      const jsx = "<input disabled checked={true} />";
      const jsxTokens = grammar!.tokenizeLine(jsx, textmate.INITIAL).tokens;
      const booleanAttribute = jsxTokens.find(
        (token) => jsx.slice(token.startIndex, token.endIndex) === "disabled",
      );
      expect(booleanAttribute?.scopes).toContain(
        "entity.other.attribute-name.funkscript",
      );
      const adjacent = "<p>Hello<Button disabled /></p>";
      const adjacentTokens = grammar!.tokenizeLine(
        adjacent,
        textmate.INITIAL,
      ).tokens;
      const component = adjacentTokens.find(
        (token) =>
          adjacent.slice(token.startIndex, token.endIndex) === "Button",
      );
      expect(component?.scopes).toContain("support.class.component.funkscript");
      const body = '<p class="error" safe>Hello and welcome {name}</p>';
      const bodyTokens = grammar!.tokenizeLine(body, textmate.INITIAL).tokens;
      const text = bodyTokens.find((token) =>
        body.slice(token.startIndex, token.endIndex).includes("and welcome"),
      );
      expect(text?.scopes).toContain("meta.jsx.text.funkscript");
      expect(text?.scopes).not.toContain("keyword.operator.logical.funkscript");
      const attribute = bodyTokens.find(
        (token) => body.slice(token.startIndex, token.endIndex) === "safe",
      );
      expect(attribute?.scopes).toContain(
        "entity.other.attribute-name.funkscript",
      );
      const expression = bodyTokens.find(
        (token) => body.slice(token.startIndex, token.endIndex) === "name",
      );
      expect(expression?.scopes).toContain("variable.other.funkscript");
      const fragment = "<>Hello and <b>{name}</b></>";
      const fragmentTokens = grammar!.tokenizeLine(
        fragment,
        textmate.INITIAL,
      ).tokens;
      expect(
        fragmentTokens.find((token) =>
          fragment
            .slice(token.startIndex, token.endIndex)
            .includes("Hello and"),
        )?.scopes,
      ).toContain("meta.jsx.text.funkscript");
      expect(
        fragmentTokens.find(
          (token) =>
            fragment.slice(token.startIndex, token.endIndex) === "name",
        )?.scopes,
      ).toContain("variable.other.funkscript");
      const complex =
        "<Card {...props} options={{ value: score > 1 }} disabled> Hello and welcome</Card>";
      const complexTokens = grammar!.tokenizeLine(
        complex,
        textmate.INITIAL,
      ).tokens;
      expect(
        complexTokens.find(
          (token) =>
            complex.slice(token.startIndex, token.endIndex) === "disabled",
        )?.scopes,
      ).toContain("entity.other.attribute-name.funkscript");
      expect(
        complexTokens.find((token) =>
          complex
            .slice(token.startIndex, token.endIndex)
            .includes("Hello and welcome"),
        )?.scopes,
      ).toContain("meta.jsx.text.funkscript");
      const nestedElement = "<div>Hi <Button>and {name}</Button> there</div>";
      const nestedElementTokens = grammar!.tokenizeLine(
        nestedElement,
        textmate.INITIAL,
      ).tokens;
      expect(
        nestedElementTokens.find(
          (token) =>
            nestedElement.slice(token.startIndex, token.endIndex) === "Button",
        )?.scopes,
      ).toContain("support.class.component.funkscript");
      expect(
        nestedElementTokens.find((token) =>
          nestedElement
            .slice(token.startIndex, token.endIndex)
            .includes("and "),
        )?.scopes,
      ).toContain("meta.jsx.text.funkscript");
      const nestedType = "result: Result<Option<String>, Error> = value";
      const nestedTokens = grammar!.tokenizeLine(
        nestedType,
        textmate.INITIAL,
      ).tokens;
      expect(
        nestedTokens.find(
          (token) =>
            nestedType.slice(token.startIndex, token.endIndex) === "String",
        )?.scopes,
      ).toContain("entity.name.type.funkscript");
      expect(
        nestedTokens.find(
          (token) =>
            nestedType.slice(token.startIndex, token.endIndex) === "Error",
        )?.scopes,
      ).toContain("entity.name.type.funkscript");

      let state = textmate.INITIAL;
      for (const [line, expected, scopeName] of [
        ["<input", "input", "entity.name.tag.funkscript"],
        ['  class="error"', "class", "entity.other.attribute-name.funkscript"],
        ["  disabled", "disabled", "entity.other.attribute-name.funkscript"],
        ["  value={name}", "name", "variable.other.funkscript"],
        ["/>", "/>", "punctuation.definition.tag.end.funkscript"],
        ["export value = 1", "export", "keyword.control.funkscript"],
      ] as const) {
        const result = grammar!.tokenizeLine(line, state);
        state = result.ruleStack;
        expect(
          result.tokens.find(
            (token) =>
              line.slice(token.startIndex, token.endIndex) === expected,
          )?.scopes,
        ).toContain(scopeName);
      }
      state = textmate.INITIAL;
      for (const [line, expected, scopeName] of [
        ["ts {", "ts", "keyword.other.ts.funkscript"],
        ['  const obj = { text: "}" }', "const", "keyword.control.ts"],
        ["  return obj", "return", "keyword.control.ts"],
        ["}", "}", "punctuation.section.block.end.funkscript"],
        ["export value = 1", "export", "keyword.control.funkscript"],
      ] as const) {
        const result = grammar!.tokenizeLine(line, state);
        state = result.ruleStack;
        expect(
          result.tokens.find(
            (token) =>
              line.slice(token.startIndex, token.endIndex) === expected,
          )?.scopes,
        ).toContain(scopeName);
      }
      state = textmate.INITIAL;
      for (const [line, expected, scopeName] of [
        ["<section", "section", "entity.name.tag.funkscript"],
        ['  title="hello"', "title", "entity.other.attribute-name.funkscript"],
        [">", ">", "punctuation.definition.tag.end.funkscript"],
        ["", "", "meta.jsx.element.funkscript"],
        ["Hello and welcome", "Hello and welcome", "meta.jsx.text.funkscript"],
        ["</section>", "section", "entity.name.tag.funkscript"],
        ["export value = 1", "export", "keyword.control.funkscript"],
      ] as const) {
        const result = grammar!.tokenizeLine(line, state);
        state = result.ruleStack;
        expect(
          result.tokens.find(
            (token) =>
              line.slice(token.startIndex, token.endIndex) === expected,
          )?.scopes,
        ).toContain(scopeName);
      }
      state = textmate.INITIAL;
      for (const [line, expected, scopeName] of [
        ['<html lang="en">', "html", "entity.name.tag.funkscript"],
        [
          '  <p class="error" safe>',
          "safe",
          "entity.other.attribute-name.funkscript",
        ],
        [
          "    Hello and welcome",
          "    Hello and welcome",
          "meta.jsx.text.funkscript",
        ],
        ["    {name}", "name", "variable.other.funkscript"],
        ["  </p>", "p", "entity.name.tag.funkscript"],
        ["</html>", "html", "entity.name.tag.funkscript"],
        ["export value = 1", "export", "keyword.control.funkscript"],
      ] as const) {
        const result = grammar!.tokenizeLine(line, state);
        state = result.ruleStack;
        expect(
          result.tokens.find(
            (token) =>
              line.slice(token.startIndex, token.endIndex) === expected,
          )?.scopes,
        ).toContain(scopeName);
      }
      expect(
        templateTokens.some(
          (token) =>
            template.slice(token.startIndex, token.endIndex) === "name" &&
            token.scopes.some((s) => s.startsWith("variable.")),
        ),
      ).toBe(true);
    }
  });
});
