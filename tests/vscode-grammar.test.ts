import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import * as oniguruma from "vscode-oniguruma";
import * as textmate from "vscode-textmate";

const extension = resolve(import.meta.dirname, "../editors/vscode");
const require = createRequire(import.meta.url);

describe("VS Code TextMate grammars", () => {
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
        const file = registrations.get(scope);
        return file
          ? textmate.parseRawGrammar(await readFile(file, "utf8"), file)
          : null;
      },
    });

    for (const scope of ["source.fun", "source.funx"]) {
      const grammar = await registry.loadGrammar(scope);
      expect(grammar, scope).toBeDefined();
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
