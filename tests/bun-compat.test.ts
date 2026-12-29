import { readFileSync } from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";

describe("Bun compatibility", () => {
  it("installed TypeScript 7 sync channel resolves child_process at runtime", () => {
    const source = readFileSync(
      path.resolve("node_modules/typescript71/dist/api/syncChannel.js"),
      "utf8",
    );

    expect(source).toContain('process.getBuiltinModule("node:child_process")');
    expect(source).not.toMatch(
      /import\s*\{\s*spawn\s*,?\s*\}\s*from\s*["']node:child_process["']/,
    );
  });
});
