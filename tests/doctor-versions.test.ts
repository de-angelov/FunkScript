import { mkdtemp, mkdir, writeFile, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { inspectCompilerVersions } from "../src/cli/doctor.js";

describe("compiler version health", () => {
  it.skipIf(process.platform === "win32")(
    "recognizes a configured node_modules binary symlink",
    async () => {
      const root = await mkdtemp(join(tmpdir(), "funkscript-doctor-link-"));
      try {
        const pkg = join(root, "node_modules/funkscript");
        const bin = join(root, "node_modules/.bin");
        await mkdir(pkg, { recursive: true });
        await mkdir(bin, { recursive: true });
        await mkdir(join(root, ".vscode"));
        await writeFile(join(root, "package.json"), '{"name":"sample"}');
        await writeFile(
          join(pkg, "package.json"),
          '{"name":"funkscript","version":"2.0.0","main":"cli.js"}',
        );
        await writeFile(join(pkg, "cli.js"), "");
        await symlink("../funkscript/cli.js", join(bin, "funkscript"));
        await writeFile(
          join(root, ".vscode/settings.json"),
          JSON.stringify({ "funkscript.serverPath": join(bin, "funkscript") }),
        );
        const checks = await inspectCompilerVersions(
          root,
          "2.0.0",
          join(bin, "funkscript"),
        );
        expect(
          checks.find((check) => check.name === "Project compiler")?.status,
        ).toBe("pass");
        expect(
          checks.find((check) => check.name === "VS Code server setting"),
        ).toMatchObject({
          status: "pass",
          message: expect.stringContaining("FunkScript 2.0.0"),
        });
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    },
  );
  it("reports project, running, and configured server version mismatches", async () => {
    const root = await mkdtemp(join(tmpdir(), "funkscript-doctor-"));
    try {
      const pkg = join(root, "node_modules/funkscript");
      const other = join(root, "other-server");
      await mkdir(pkg, { recursive: true });
      await mkdir(other, { recursive: true });
      await writeFile(
        join(root, "package.json"),
        '{"name":"sample","type":"module"}',
      );
      await writeFile(
        join(pkg, "package.json"),
        '{"name":"funkscript","version":"2.0.0","main":"index.js"}',
      );
      await writeFile(join(pkg, "index.js"), "");
      await writeFile(
        join(other, "package.json"),
        '{"name":"funkscript","version":"1.0.0"}',
      );
      await writeFile(join(other, "cli.js"), "");
      await mkdir(join(root, ".vscode"));
      await writeFile(
        join(root, ".vscode/settings.json"),
        `{// User override\n "funkscript.serverPath": ${JSON.stringify(join(other, "cli.js"))},\n}`,
      );
      const mismatch = await inspectCompilerVersions(root, "1.0.0");
      expect(
        mismatch.find((check) => check.name === "Running compiler")?.message,
      ).toContain("1.0.0");
      expect(
        mismatch.find((check) => check.name === "Project compiler"),
      ).toMatchObject({
        status: "warning",
        message: expect.stringContaining("2.0.0"),
      });
      expect(
        mismatch.find((check) => check.name === "VS Code server setting"),
      ).toMatchObject({
        status: "warning",
        message: expect.stringContaining("1.0.0"),
      });
      const same = await inspectCompilerVersions(root, "2.0.0");
      expect(
        same.find((check) => check.name === "Project compiler")?.status,
      ).toBe("pass");
      await writeFile(
        join(other, "package.json"),
        '{"name":"funkscript","version":"2.0.0"}',
      );
      const separate = await inspectCompilerVersions(
        root,
        "2.0.0",
        join(other, "cli.js"),
      );
      expect(
        separate.find((check) => check.name === "Project compiler"),
      ).toMatchObject({
        status: "warning",
        message: expect.stringContaining("different installation"),
      });
      expect(
        separate.find((check) => check.name === "VS Code server setting"),
      ).toMatchObject({
        status: "warning",
        message: expect.stringContaining("different installation"),
      });
      await writeFile(
        join(root, ".vscode/settings.json"),
        JSON.stringify({ "funkscript.serverPath": join(other, "missing.js") }),
      );
      const missing = await inspectCompilerVersions(root, "2.0.0");
      expect(
        missing.find((check) => check.name === "VS Code server setting"),
      ).toMatchObject({
        status: "warning",
        message: expect.stringContaining("file not found"),
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
  it("warns when no project compiler is installed", async () => {
    const root = await mkdtemp(join(tmpdir(), "funkscript-doctor-empty-"));
    try {
      await writeFile(join(root, "package.json"), '{"name":"sample"}');
      const checks = await inspectCompilerVersions(root, "1.0.0");
      expect(
        checks.find((check) => check.name === "Project compiler")?.status,
      ).toBe("warning");
      expect(
        checks.some((check) => check.name === "VS Code server setting"),
      ).toBe(false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
