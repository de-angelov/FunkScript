import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { ModuleResolutionKind, JsxEmit, ScriptTarget } from "typescript";
import { TypeScriptWorker } from "monaco-editor/languages/features/typescript/tsWorker.js";
import { compileFunkScript } from "../src/lib/funkscript-browser.js";
import {
  PLAYGROUND_EXAMPLES,
  restorePresetSource,
} from "../src/lib/playground-examples.ts";

test("the playground worker preserves inferred types in every preset", async () => {
  const { paths, libs } = JSON.parse(
    gunzipSync(
      readFileSync(
        new URL("../src/lib/generated/types.json.gz", import.meta.url),
      ),
    ),
  );
  let file = "file:///playground.ts";
  let output;
  const model = {
    get uri() {
      return { path: new URL(file).pathname, toString: () => file };
    },
    version: 0,
    getValue: () => output,
  };
  const worker = new TypeScriptWorker(
    { getMirrorModels: () => [model] },
    {
      compilerOptions: {
        target: ScriptTarget.ESNext,
        moduleResolution: ModuleResolutionKind.Node10,
        jsx: JsxEmit.ReactJSX,
        strict: true,
        skipLibCheck: true,
        paths,
      },
      extraLibs: Object.fromEntries(
        Object.entries(libs).map(([name, content]) => [
          name,
          { content, version: 1 },
        ]),
      ),
    },
  );

  for (const modularEffectImports of [false, true]) {
    const examples = [
      ...PLAYGROUND_EXAMPLES,
      {
        id: "generic-arrow",
        code: "ts { const identity = <T>(value: T) => value; }\nexport main = identity(7)",
        jsx: false,
      },
    ];
    for (const { id, code, jsx } of examples) {
      const result = compileFunkScript(code, {
        jsx,
        modularEffectImports,
        includeIdentifierOffsets: true,
      });
      assert.ok(result.ok, id);
      file = `file:///playground${result.targetExtension}`;
      output = result.typescript;
      model.version++;

      const diagnostics = await worker.getSemanticDiagnostics(file);
      assert.deepEqual(diagnostics, [], id);
      assert.deepEqual(await worker.getSyntacticDiagnostics(file), [], id);

      const [symbol, expected] =
        id === "effect-service"
          ? ["email <-", /^const email: Lowercase<string>$/]
          : ["main =", /^const main: (?![\s\S]*\bany\b)/];
      const offset = result.identifierOffsets.get(code.indexOf(symbol));
      assert.notEqual(offset, undefined, id);
      const info = await worker.getQuickInfoAtPosition(file, offset);
      const signature =
        info?.displayParts.map((part) => part.text).join("") ?? "";
      assert.match(signature, expected, id);
      if (id === "shapes") {
        const patternOffset = result.identifierOffsets.get(
          code.indexOf("Circle(r)") + 7,
        );
        assert.notEqual(patternOffset, undefined);
        const binding = await worker.getQuickInfoAtPosition(
          file,
          patternOffset,
        );
        assert.equal(
          binding?.displayParts.map((part) => part.text).join(""),
          "(parameter) r: number",
        );
      }
    }
  }
});

test("upgrades the legacy registration preset while preserving edited drafts", () => {
  const preset = PLAYGROUND_EXAMPLES.find(({ id }) => id === "effect-service");
  assert.ok(preset);
  const previous = preset.code
    .replace("Typed errors and", "Typed errors, services, and")
    .replace("User.make({ id, email })", "User({ id, email })");
  assert.equal(restorePresetSource(preset, previous), preset.code);
  const draft = previous + "\n// My notes";
  assert.equal(restorePresetSource(preset, draft), draft);
});

test("homepage example links select existing presets", () => {
  const homepage = readFileSync(
    new URL("../dist/index.html", import.meta.url),
    "utf8",
  );
  const linkedPresets = [
    ...homepage.matchAll(/href="[^"]*playground\/\?example=([^"]+)"/g),
  ].map((match) => match[1]);
  assert.ok(linkedPresets.length > 0);
  for (const id of linkedPresets)
    assert.ok(
      PLAYGROUND_EXAMPLES.some((preset) => preset.id === id),
      id,
    );
});

test("homepage carousel pairs compare TypeScript and FunkScript listings", () => {
  const page = readFileSync(
    new URL("../src/content/docs/index.md", import.meta.url),
    "utf8",
  );
  const blocks = [
    ...page.matchAll(/^```(ts|funkscript) title=[^\n]*\n([\s\S]*?)^```/gm),
  ].map(([, lang, code]) => ({
    lang,
    length: code.replace(/^\s*\/\/.*$/gm, "").replace(/\s/g, "").length,
  }));
  assert.equal(blocks.length, 12);
  for (let i = 0; i < blocks.length; i += 2) {
    assert.equal(blocks[i].lang, "ts");
    assert.equal(blocks[i + 1].lang, "funkscript");
    assert.ok(blocks[i + 1].length < blocks[i].length);
  }
});
