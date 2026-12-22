import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  writeFileSync,
  unlinkSync,
} from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

it("compares exports, Effect errors and new escapes against Git without checking out files", () => {
  const root = mkdtempSync(path.resolve(".compare-test-"));
  const cli = path.resolve("dist/cli/index.js");
  const write = (file: string, text: string) =>
    writeFileSync(path.join(root, file), text);
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8" });
  const run = (...args: string[]) =>
    spawnSync(
      process.execPath,
      [cli, "check", "--json", "--against", "HEAD", ...args],
      { cwd: root, encoding: "utf8" },
    );
  try {
    git("init", "-q");
    write(
      "tsconfig.json",
      '{"compilerOptions":{"types":[],"skipLibCheck":true}}',
    );
    mkdirSync(path.join(root, "src"));
    write(
      "src/api.fun",
      `import { Effect } from "effect"
export load = (n: Number): Effect<Number, String> => Effect.succeed(n)
export default (n: Number) => n
ts { const existing = 1; }`,
    );
    write("src/gone.fun", "export removed = 1");
    write("outside.fun", "export unrelated = 1");
    git("add", ".");
    git(
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.com",
      "commit",
      "-qm",
      "fixture",
    );
    write(
      "funkscript.config.fun",
      'export config = { rules: { preservePublicApi: "warning", preserveErrorChannels: "error", noNewEscapes: "warning" } }',
    );
    write(
      "src/api.fun",
      `import { Effect } from "effect"
export load = (n: Number): Effect<Number> => Effect.succeed(n)
export default (n: String) => n

ts { const existing = 1; }
ts { const extra = 2; }`,
    );
    unlinkSync(path.join(root, "src/gone.fun"));
    unlinkSync(path.join(root, "outside.fun"));
    const status = git("status", "--short");
    const checked = run();
    expect(checked.status, checked.stderr + checked.stdout).toBe(1);
    expect(checked.stdout, checked.stderr).not.toBe("");
    const result = JSON.parse(checked.stdout);
    expect(result.diagnostics, checked.stdout).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          symbol: "load",
          code: "FS_ERROR_CHANNEL_CHANGED",
          severity: "error",
          before: "string",
          after: "never",
        }),
        expect.objectContaining({
          symbol: "default",
          code: "FS_PUBLIC_API_CHANGED",
        }),
        expect.objectContaining({
          symbol: "removed",
          code: "FS_PUBLIC_API_CHANGED",
          after: null,
        }),
        expect.objectContaining({ code: "FS_NEW_ESCAPE", line: 6 }),
      ]),
    );
    expect(result.diagnostics).toHaveLength(5);
    const ids = result.diagnostics.map((d: { changeId: string }) => d.changeId);
    const accepted = run("--accept-change", ids.join(","));
    expect(accepted.status, accepted.stderr + accepted.stdout).toBe(0);
    expect(JSON.parse(accepted.stdout)).toMatchObject({
      success: true,
      diagnostics: [],
      comparison: { completed: true, accepted: ids },
    });
    expect(git("status", "--short")).toBe(status);
    write(
      "funkscript.config.fun",
      'export config = { rules: { preservePublicApi: "off", preserveErrorChannels: "off", noNewEscapes: "warning" } }',
    );
    const escapes = run("--warnings-as-errors", "src/api.fun");
    expect(escapes.status).toBe(1);
    expect(JSON.parse(escapes.stdout)).toMatchObject({
      warningCount: 1,
      errorCount: 0,
      diagnostics: [{ code: "FS_NEW_ESCAPE" }],
    });
    expect(run("--accept-change", "stale").status).toBe(1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 120000);

it("compares exports inferred through historical TypeScript helpers", async () => {
  const { compareProject } = await import("../src/cli/compare-project.js");
  const root = mkdtempSync(path.resolve(".compare-typescript-"));
  try {
    const source = path.join(root, "api.fun");
    const helper = path.join(root, "helper.ts");
    const api = 'import { read } from "./helper.js"\nexport answer = read()';
    writeFileSync(source, api);
    writeFileSync(helper, 'export const read = (): string => "Ada";');
    const { changes } = await compareProject(
      new Map([
        [source, api],
        [helper, "export const read = (): number => 42;"],
      ]),
      [source],
      [source],
      {
        preservePublicApi: "error",
        preserveErrorChannels: "off",
        noNewEscapes: "off",
      },
    );
    expect([...changes.values()]).toEqual([
      expect.objectContaining({
        symbol: "answer",
        before: "binding number",
        after: "binding string",
      }),
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it("tracks whole edited escapes, repeated JS calls and unchanged moved escapes", async () => {
  const { compareProject } = await import("../src/cli/compare-project.js");
  const root = mkdtempSync(path.resolve(".compare-escapes-"));
  try {
    const file = path.join(root, "interop.fun");
    const old = `ts {
  const x = 1;
}
load = () => effect {
  a <- js fetchRaw()
  => a
}`;
    const updated = old
      .replace("x = 1", "x = 2")
      .replace("  => a", "  b <- js fetchRaw()\n  => a");
    writeFileSync(file, updated);
    const settings = {
      preservePublicApi: "off",
      preserveErrorChannels: "off",
    } as const;
    const { changes } = await compareProject(
      new Map([[file, old]]),
      [file],
      [file],
      settings,
    );
    expect([...changes.values()].map((d) => d.after)).toEqual([
      "raw-ts",
      "js-interop",
    ]);
    writeFileSync(file, "\n" + old);
    const moved = await compareProject(
      new Map([[file, old]]),
      [file],
      [file],
      settings,
    );
    expect(moved.changes.size).toBe(0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
