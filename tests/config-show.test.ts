import { afterEach, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const cli = path.resolve("dist/cli/index.js");
const run = (cwd: string, args: string[]) =>
  spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8" });
const projects: string[] = [];
function project() {
  const dir = mkdtempSync(path.join(tmpdir(), "funkscript-config-show-"));
  projects.push(dir);
  return dir;
}
afterEach(() => {
  for (const root of projects.splice(0))
    rmSync(root, { recursive: true, force: true });
});

describe("config show CLI", () => {
  it("prints effective defaults as JSON", () => {
    const dir = project();
    const result = run(dir, ["config", "show", "--json"]);
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout).rules.maxMatchDepth).toBe(2);
  });

  it("prints configured effective values", () => {
    const dir = project();
    writeFileSync(
      path.join(dir, "funkscript.config.fun"),
      "export config = { maxMatchDepth: 0 }",
    );
    const result = run(dir, ["config", "show", "--json"]);
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout).rules.maxMatchDepth).toBe(0);
  });

  it("returns actionable rules for a file before it exists", () => {
    const dir = project();
    writeFileSync(
      path.join(dir, "funkscript.config.fun"),
      'export config = { rules: { maxMatchDepth: 0, allowHoles: ["drafts"] }, boundaries: { noTs: ["drafts"] } }',
    );
    const result = run(dir, [
      "config",
      "rules",
      "--file",
      "drafts/a.fun",
      "--json",
    ]);
    expect(result.status, result.stderr).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report.schemaVersion).toBe(1);
    expect(report.config.rules.allowHoles).toBe(true);
    expect(report.active.map((r: { id: string }) => r.id)).toEqual([
      "rules.allowEarlyReturns",
      "boundaries.noTs",
    ]);
    expect(report.suggestions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "review-escapes" }),
      ]),
    );
    expect(report.verify).toEqual([
      "funkscript",
      "check",
      "--json",
      "--",
      "drafts/a.fun",
    ]);
  });
  it("fails for invalid project config", () => {
    const dir = project();
    writeFileSync(path.join(dir, "funkscript.config.fun"), "not valid config");
    const result = run(dir, ["config", "show", "--json"]);
    expect(result.status).not.toBe(0);
  });

  it.each([
    ["config", "unknown"],
    ["config", "rules"],
    ["config", "show", "--file", "../outside.fun"],
    ["config", "show", "extra"],
  ])("rejects invalid arguments: %s", (...args) => {
    const result = run(project(), args);
    expect(result.status).not.toBe(0);
  });
});
