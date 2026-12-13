import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";
import { DeclarationReferenceCache } from "../src/compiler/declaration-reference-cache.js";
import { packageFingerprint } from "../src/compiler/package-fingerprint.js";

it("keeps declaration dependency detection conservative with TypeScript 7", () => {
  const root = mkdtempSync(path.join(tmpdir(), "funkscript-ts7-fingerprint-"));
  const pkg = path.join(root, "node_modules", "fingerprint-test");
  mkdirSync(pkg, { recursive: true });
  writeFileSync(path.join(root, "package.json"), "{}");
  writeFileSync(
    path.join(pkg, "package.json"),
    JSON.stringify({
      name: "fingerprint-test",
      main: "index.js",
      types: "index.d.ts",
    }),
  );
  writeFileSync(path.join(pkg, "index.js"), "module.exports = {};\n");
  const declaration = path.join(pkg, "index.d.ts");
  const fingerprint = () =>
    packageFingerprint("fingerprint-test", path.join(root, "package.json"));
  try {
    writeFileSync(declaration, 'export type Value = "unrelated-string";\n');
    expect(fingerprint()).toBeDefined();
    for (const reference of [
      'export type Value = import("undeclared").Value;',
      'export { Value } from "undeclared";',
      'export type Value = typeof require("undeclared");',
      '/// <reference types="undeclared" />\nexport type Value = string;',
    ]) {
      writeFileSync(declaration, reference);
      expect(fingerprint(), reference).toBeUndefined();
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it("fingerprints Effect declarations that reference Node builtins", () => {
  const manifest = path.resolve("package.json");
  const first = packageFingerprint("effect", manifest);
  const second = packageFingerprint("effect", manifest);

  expect(first).toBeDefined();
  expect(second).toBe(first);
});

it("reuses declaration analysis across cache instances and recovers from malformed data", () => {
  const root = mkdtempSync(
    path.join(tmpdir(), "funkscript-declaration-cache-"),
  );
  const file = path.join(root, "references.json");
  const parse = vi.fn(() => ["./dependency.js"]);
  try {
    const first = new DeclarationReferenceCache(file);
    expect(first.getOrParse("first-content", parse)).toEqual([
      "./dependency.js",
    ]);
    first.flush();

    const reopened = new DeclarationReferenceCache(file);
    expect(reopened.getOrParse("first-content", parse)).toEqual([
      "./dependency.js",
    ]);
    expect(parse).toHaveBeenCalledTimes(1);
    expect(reopened.getOrParse("changed-content", parse)).toEqual([
      "./dependency.js",
    ]);
    expect(parse).toHaveBeenCalledTimes(2);

    writeFileSync(file, "invalid JSON");
    const recovered = new DeclarationReferenceCache(file);
    expect(recovered.getOrParse("first-content", parse)).toEqual([
      "./dependency.js",
    ]);
    expect(parse).toHaveBeenCalledTimes(3);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
