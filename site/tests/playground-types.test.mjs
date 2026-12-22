import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { ModuleResolutionKind, JsxEmit, ScriptTarget } from "typescript";
import { TypeScriptWorker } from "monaco-editor/languages/features/typescript/tsWorker.js";
import { compileFunkScript } from "../src/lib/funkscript-browser.js";
import { PLAYGROUND_EXAMPLES } from "../src/lib/playground-examples.ts";

test("the playground worker preserves inferred types in every preset", async () => {
  const { paths, libs } = JSON.parse(
    gunzipSync(
      readFileSync(
        new URL("../src/lib/generated/types.json.gz", import.meta.url),
      ),
    ),
  );
  const file = "file:///playground.tsx";
  let output;
  const model = {
    uri: { path: "/playground.tsx", toString: () => file },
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
    for (const { id, code, jsx } of PLAYGROUND_EXAMPLES) {
      const result = compileFunkScript(code, {
        jsx,
        modularEffectImports,
        includeIdentifierOffsets: true,
      });
      assert.ok(result.ok, id);
      output = result.typescript;
      model.version++;

      const diagnostics = await worker.getSemanticDiagnostics(file);
      assert.deepEqual(diagnostics, [], id);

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
    }
  }
});
