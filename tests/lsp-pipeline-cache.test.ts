import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it, vi } from "vitest";
import * as companions from "../src/compiler/pipelines/companions.js";
import { findHover } from "../src/lsp/hover.js";
import { ParsedDocumentCache } from "../src/lsp/parsed-documents.js";
import { validateFunkScript } from "../src/lsp/validation.js";

describe("LSP pipeline facts", () => {
  it("shares inference for the same source and refreshes disk and open dependencies", () => {
    const dir = mkdtempSync(join(process.cwd(), ".lsp-pipeline-cache-"));
    const dependency = join(dir, "values.fun");
    const dependencyUri = pathToFileURL(dependency).href;
    const uri = pathToFileURL(join(dir, "main.fun")).href;
    const array = "export values = [1]";
    const option =
      'import { Option } from "effect"\nexport values = Option.some(1)';
    const source =
      'import { values } from "./values.fun"\nexport result = values |> map((n) => n + 1)';
    const cache = new ParsedDocumentCache();
    const infer = vi.spyOn(companions, "inferPipelineCompanions");
    const hover = (documents: Array<{ uri: string; text: string }> = []) =>
      findHover(source, uri, { line: 1, character: 27 }, true, documents, cache)
        ?.contents;
    try {
      writeFileSync(dependency, array);
      expect(hover()).toMatchObject({ value: "Resolves to `Array.map`." });
      expect(validateFunkScript(source, uri, 1, cache)).toEqual([]);
      expect(hover()).toMatchObject({ value: "Resolves to `Array.map`." });
      expect(infer).toHaveBeenCalledTimes(1);

      writeFileSync(dependency, option);
      expect(hover()).toMatchObject({ value: "Resolves to `Option.map`." });
      expect(infer).toHaveBeenCalledTimes(2);

      expect(hover([{ uri: dependencyUri, text: array }])).toMatchObject({
        value: "Resolves to `Array.map`.",
      });
      expect(infer).toHaveBeenCalledTimes(3);
    } finally {
      infer.mockRestore();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
