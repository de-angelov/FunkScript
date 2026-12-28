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
      "export config = { rules: { maxMatchDepth: 0 } }",
    );
    const result = run(dir, ["config", "show", "--json"]);
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout).rules.maxMatchDepth).toBe(0);
  });

  it("can disable the final effect bind shorthand for check and emit", () => {
    const dir = project();
    const config = path.join(dir, "funkscript.config.fun");
    const sourceFile = path.join(dir, "sample.fun");
    const source = `import { Effect } from "effect"
export example = effect { => value <- Effect.succeed(42) }
`;

    writeFileSync(sourceFile, source);
    expect(run(dir, ["emit", "sample.fun"]).status).toBe(0);

    writeFileSync(
      config,
      "export config = { rules: { allowEffectReturnBind: false } }",
    );
    const report = JSON.parse(
      run(dir, ["config", "rules", "--file", "sample.fun", "--json"]).stdout,
    );
    expect(report.config.rules.allowEffectReturnBind).toBe(false);
    const active = report.active.find(
      (rule: { id: string }) => rule.id === "rules.allowEffectReturnBind",
    );
    expect(active).toMatchObject({
      diagnosticCode: "FS_POLICY",
      severity: "error",
    });

    const checked = run(dir, ["check", "sample.fun", "--json"]);
    expect(checked.status).toBe(1);
    expect(JSON.parse(checked.stdout).diagnostics).toContainEqual(
      expect.objectContaining({
        code: "FS_POLICY",
        line: 2,
        help: active.action,
      }),
    );
    const emitted = run(dir, ["emit", "sample.fun"]);
    expect(emitted.status).toBe(1);
    expect(emitted.stderr).toContain("Final effect bind shorthand");
    const tsc = run(dir, ["tsc", "--noEmit"]);
    expect(tsc.status).toBe(1);
    expect(tsc.stderr).toContain("Final effect bind shorthand");

    writeFileSync(
      sourceFile,
      source.replace(
        "=> value <- Effect.succeed(42)",
        "value <- Effect.succeed(42)\n  => value",
      ),
    );
    expect(run(dir, ["emit", "sample.fun"]).status).toBe(0);

    writeFileSync(sourceFile, source);
    writeFileSync(
      config,
      "export config = { rules: { allowEffectReturnBind: true } }",
    );
    expect(run(dir, ["emit", "sample.fun"]).status).toBe(0);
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
    expect(
      report.comparison.map(
        (r: { diagnosticCode: string }) => r.diagnosticCode,
      ),
    ).toEqual([
      "FS_PUBLIC_API_CHANGED",
      "FS_ERROR_CHANNEL_CHANGED",
      "FS_NEW_ESCAPE",
    ]);
    expect(report.config.rules.allowHoles).toBe(true);
    expect(report.active.map((r: { id: string }) => r.id)).toEqual([
      "rules.allowEarlyReturns",
      "rules.banShadowing",
      "boundaries.noTs",
      "rules.requireCheckedCallbacks",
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

it("reports the same severity, code and repair as the checker", () => {
  const dir = project();
  writeFileSync(
    path.join(dir, "funkscript.config.fun"),
    'export config = { rules: { strict: true, noConsole: "off", maxParameters: {limit: 1, severity: "error"} } }',
  );
  writeFileSync(
    path.join(dir, "sample.fun"),
    "export add = (a: Number, b: Number) => a + b",
  );
  const report = JSON.parse(
    run(dir, ["config", "rules", "--file", "sample.fun", "--json"]).stdout,
  );
  expect(
    report.active.some((r: { id: string }) => r.id === "rules.noConsole"),
  ).toBe(false);
  const checked = run(dir, report.verify.slice(1));
  expect(checked.status).toBe(1);
  const diagnostics = JSON.parse(checked.stdout).diagnostics;
  for (const [diagnosticCode, severity] of [
    ["FS_REQUIRE_EXPLICIT_EXPORTS", "warning"],
    ["FS_MAX_PARAMETERS", "error"],
  ]) {
    const rule = report.active.find(
      (r: { diagnosticCode: string }) => r.diagnosticCode === diagnosticCode,
    );
    expect(rule.severity).toBe(severity);
    expect(diagnostics).toContainEqual(
      expect.objectContaining({
        code: diagnosticCode,
        severity,
        funCode: severity === "warning" ? "FUN_WARNING" : "FUN_TYPE_ERROR",
        help: rule.action,
      }),
    );
  }
}, 30000);

it("lets CI fail on strict warnings without changing their severity", () => {
  const dir = project();
  writeFileSync(
    path.join(dir, "funkscript.config.fun"),
    "export config = { rules: { strict: true } }",
  );
  writeFileSync(
    path.join(dir, "sample.fun"),
    "export increment = (n: Number) => n + 1",
  );
  for (const fail of [false, true]) {
    const checked = run(dir, [
      "check",
      "--json",
      ...(fail ? ["--warnings-as-errors"] : []),
      "--",
      "sample.fun",
    ]);
    expect(checked.status, checked.stderr + checked.stdout).toBe(fail ? 1 : 0);
    expect(JSON.parse(checked.stdout)).toMatchObject({
      success: !fail,
      warningCount: 1,
      errorCount: 0,
      diagnostics: [
        {
          code: "FS_REQUIRE_EXPLICIT_EXPORTS",
          severity: "warning",
          funCode: "FUN_WARNING",
        },
      ],
    });
  }
}, 45000);
