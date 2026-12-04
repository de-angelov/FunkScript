import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { findInlayHints } from "../src/lsp/inlay-hints.js";

const uri = `file://${path.resolve("tests/fixtures/ts7-inlay.fun")}`;

describe("TypeScript 7 inlay hints", () => {
  it("resolves imported Node types instead of losing the hint as any", () => {
    const source =
      'import { readFileSync } from "node:fs"\nexport reader = readFileSync';
    const hints = findInlayHints(source, uri);
    expect(hints.length, JSON.stringify(hints)).toBeGreaterThan(0);
  });

  it("does not report unresolved imported types as meaningful hints", () => {
    const source =
      'import { absent } from "./__no_such_module__.fun"\nexport value = absent';
    const hints = findInlayHints(source, uri);
    expect(hints).toEqual([]);
  });

  it("infers function results in .funx files", () => {
    const source = "export add = (value: Number) => value + 1";
    const hints = findInlayHints(source, uri.replace(/\.fun$/, ".funx"));
    expect(hints.some((hint) => hint.label === ": number")).toBe(true);
  });
});
