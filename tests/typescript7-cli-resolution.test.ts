import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { resolveTypeScriptCompiler } from "../src/cli/tsc.js";

it("resolves TypeScript 7's compiler when package exports hide bin/tsc", () => {
  const project = mkdtempSync(path.join(tmpdir(), "funkscript-ts7-cli-"));
  try {
    const pkg = path.join(project, "node_modules", "typescript");
    mkdirSync(path.join(pkg, "bin"), { recursive: true });
    writeFileSync(
      path.join(pkg, "package.json"),
      JSON.stringify({
        name: "typescript",
        exports: { "./package.json": "./package.json" },
      }),
    );
    writeFileSync(path.join(pkg, "bin", "tsc"), "");
    expect(resolveTypeScriptCompiler(project)).toBe(
      path.join(pkg, "bin", "tsc"),
    );
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});
