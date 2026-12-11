import { readFileSync } from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { rewriteTs7SyncChannelSpawn } from "../src/bun-compat.js";

describe("Bun compatibility", () => {
  it("rewrites the installed TypeScript 7 sync channel spawn import", () => {
    const source = readFileSync(
      path.resolve("node_modules/typescript71/dist/api/syncChannel.js"),
      "utf8",
    );

    const rewritten = rewriteTs7SyncChannelSpawn(source);

    expect(rewritten).not.toBe(source);
    expect(rewritten).toContain(
      "const spawn = globalThis.__funkscriptBunSpawn;",
    );
    expect(rewritten).not.toMatch(
      /import\s*\{\s*spawn\s*,?\s*\}\s*from\s*["']node:child_process["']/,
    );
  });
});
