import { describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { cleanProject } from "../src/cli/clean.js";

const execFileAsync = promisify(execFile);
const CLI_PATH = path.resolve("./dist/cli/index.js");

describe("funkscript clean CLI command", () => {
  it("removes default dist and .funkscript directories", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "funkscript-clean-default-"));
    try {
      mkdirSync(path.join(dir, "dist"), { recursive: true });
      mkdirSync(path.join(dir, ".funkscript", "types"), { recursive: true });
      mkdirSync(path.join(dir, "src"), { recursive: true });
      writeFileSync(path.join(dir, "dist", "main.js"), "console.log(1)\n");
      writeFileSync(
        path.join(dir, ".funkscript", "types", "main.d.ts"),
        "export {};\n",
      );
      writeFileSync(path.join(dir, "src", "main.fun"), "export x = 1\n");

      const { stdout, stderr } = await execFileAsync(
        process.execPath,
        [CLI_PATH, "clean"],
        { cwd: dir },
      );

      expect(stderr).toBe("");
      expect(stdout).toContain("Cleaned dist, .funkscript");
      expect(existsSync(path.join(dir, "dist"))).toBe(false);
      expect(existsSync(path.join(dir, ".funkscript"))).toBe(false);
      expect(existsSync(path.join(dir, "src", "main.fun"))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("supports --dry-run and --json without deleting directories", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "funkscript-clean-dry-"));
    try {
      mkdirSync(path.join(dir, "dist"), { recursive: true });
      mkdirSync(path.join(dir, ".funkscript"), { recursive: true });

      const { stdout } = await execFileAsync(
        process.execPath,
        [CLI_PATH, "clean", "--dry-run", "--json"],
        { cwd: dir },
      );

      const parsed = JSON.parse(stdout.trim());
      expect(parsed).toEqual({
        dryRun: true,
        outDir: "dist",
        targets: ["dist", ".funkscript"],
        removed: [],
      });
      expect(existsSync(path.join(dir, "dist"))).toBe(true);
      expect(existsSync(path.join(dir, ".funkscript"))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("supports custom --outDir and --json output", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "funkscript-clean-outdir-"));
    try {
      mkdirSync(path.join(dir, "build"), { recursive: true });
      mkdirSync(path.join(dir, "dist"), { recursive: true });

      const { stdout } = await execFileAsync(
        process.execPath,
        [CLI_PATH, "clean", "--outDir", "build", "--json"],
        { cwd: dir },
      );

      const parsed = JSON.parse(stdout.trim());
      expect(parsed).toEqual({
        dryRun: false,
        outDir: "build",
        targets: ["build"],
        removed: ["build"],
      });
      expect(existsSync(path.join(dir, "build"))).toBe(false);
      expect(existsSync(path.join(dir, "dist"))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("removes generated run/test cache directories", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "funkscript-clean-cache-"));
    try {
      mkdirSync(path.join(dir, ".funkscript-cache", "bun-tests"), {
        recursive: true,
      });
      writeFileSync(
        path.join(dir, ".funkscript-cache", "main.mjs"),
        "export {};\n",
      );

      const res = await cleanProject({ cwd: dir });

      expect(res).toEqual({
        dryRun: false,
        outDir: "dist",
        targets: [".funkscript-cache"],
        removed: [".funkscript-cache"],
      });
      expect(existsSync(path.join(dir, ".funkscript-cache"))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("handles missing directories cleanly and refuses unsafe outDir '.'", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "funkscript-clean-empty-"));
    try {
      const res = await cleanProject({ cwd: dir });
      expect(res).toEqual({
        dryRun: false,
        outDir: "dist",
        targets: [],
        removed: [],
      });

      await expect(cleanProject({ cwd: dir, outDir: "." })).rejects.toThrow(
        "Refusing to clean unsafe target directory",
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("exposes clean help output and rejects unknown options", async () => {
    const { stdout: helpOut } = await execFileAsync(process.execPath, [
      CLI_PATH,
      "clean",
      "--help",
    ]);
    expect(helpOut).toContain(
      "funkscript clean [--outDir <dir>] [--dry-run] [--json]",
    );

    await expect(
      execFileAsync(process.execPath, [CLI_PATH, "clean", "--bogus"]),
    ).rejects.toThrow();
  });
});
