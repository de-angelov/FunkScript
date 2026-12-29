import { expect, it } from "vitest";
import { DocumentStore } from "../src/lsp/documents.js";

it("discards document-specific state on close", () => {
  const store = new DocumentStore();
  const uri = "untitled:example.fun";
  store.update({
    uri,
    version: 1,
    text: "value = 1",
    languageId: "funkscript",
  });
  store.pipelineCompletionInputs.set(uri, {
    source: "value = 1",
    version: 1,
    inputs: [],
  });
  store.syntaxErrors.add(uri);
  const revision = store.documentRevision;
  store.close(uri);
  expect(store.documentRevision).toBeGreaterThan(revision);
  expect(store.documents.has(uri)).toBe(false);
  expect(store.pipelineCompletionInputs.has(uri)).toBe(false);
  expect(store.syntaxErrors.has(uri)).toBe(false);
});

it("invalidates pending renames only for changed interop buffers", () => {
  const store = new DocumentStore();
  const doc = {
    uri: "file:///client.ts",
    text: "export const a=1",
    version: 1,
    languageId: "typescript",
  };
  store.onInteropDocument({ kind: "upsert", textDocument: doc });
  const revision = store.documentRevision;
  store.onInteropDocument({ kind: "upsert", textDocument: { ...doc } });
  expect(store.documentRevision).toBe(revision);
  store.onInteropDocument({ kind: "close", uri: doc.uri });
  expect(store.documentRevision).toBe(revision + 1);
});
