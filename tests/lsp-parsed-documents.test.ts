import { describe, expect, it } from "vitest";
import {
  getCleanPrefixAst,
  ParsedDocumentCache,
} from "../src/lsp/parsed-documents.js";

describe("parsed document cache", () => {
  it("reuses identical text and reparses after valid or invalid edits", () => {
    const cache = new ParsedDocumentCache();
    const uri = "file:///project/main.fun";
    const first = cache.get({ uri, text: "value = 1" });
    expect(cache.get({ uri, text: "value = 1" })).toBe(first);
    const broken = cache.get({ uri, text: "value = (" });
    expect(broken.ast).toBeNull();
    expect(cache.get({ uri, text: "value = (" })).toBe(broken);
    const fixed = cache.get({ uri, text: "value = 2" });
    expect(fixed.ast).not.toBeNull();
    expect(fixed).not.toBe(first);
    cache.retain([]);
    expect(cache.get({ uri, text: "value = 2" })).not.toBe(fixed);
  });

  it("caches tolerant parser recovery for declarations before syntax errors", () => {
    const cache = new ParsedDocumentCache();
    const uri = "file:///project/main.fun";
    const source = "schema User = {\n  name: String\n}\nbroken = (";
    const parsed = cache.get({ uri, text: source });
    expect(parsed.ast).toBeNull();
    expect(parsed.partialAst?.body.map((node) => node.kind)).toEqual([
      "SchemaDeclaration",
    ]);
    expect(parsed.partialTokens).toBeNull();
    expect(getCleanPrefixAst(parsed)).toBeNull();
  });

  it("keeps partial tokens and lazily parses a clean prefix after lexer errors", () => {
    const cache = new ParsedDocumentCache();
    const uri = "file:///project/main.fun";
    const source = "schema User = {\n  name: String\n}\nbroken = a && b\nUser.";
    const parsed = cache.get({ uri, text: source });
    expect(parsed.ast).toBeNull();
    expect(parsed.partialAst).toBeNull();
    expect(parsed.tokens).toBeNull();
    expect(parsed.partialTokens?.length).toBeGreaterThan(0);
    expect(parsed.cleanPrefixAst).toBeUndefined();
    const prefix = getCleanPrefixAst(parsed);
    expect(prefix?.body.map((node) => node.kind)).toEqual([
      "SchemaDeclaration",
    ]);
    expect(getCleanPrefixAst(parsed)).toBe(prefix);
    expect(parsed.cleanPrefixAst).toBe(prefix);
  });
});
