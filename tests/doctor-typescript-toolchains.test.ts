import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { inspectTypeScriptToolchains } from "../src/cli/doctor.js";

async function installManifest(root: string, name: string, version: string) {
  const dir = join(root, "node_modules", name);
  await mkdir(dir, { recursive: true });
  await writeFile(
    join(dir, "package.json"),
    JSON.stringify({
      name: "typescript",
      version,
      exports: { "./package.json": "./package.json" },
    }),
  );
}

describe("TypeScript toolchain health", () => {
  it("reports compiler-owned native and legacy versions separately from the project", async () => {
    const root = await mkdtemp(join(tmpdir(), "funkscript-ts-toolchains-"));
    try {
      const compiler = join(root, "compiler");
      const project = join(root, "project");
      await mkdir(project, { recursive: true });
      await installManifest(compiler, "typescript", "5.9.3");
      await installManifest(compiler, "typescript71", "7.1.0-beta");
      await installManifest(project, "typescript", "5.9.3");
      const checks = await inspectTypeScriptToolchains(
        project,
        join(compiler, "dist/doctor.js"),
      );
      expect(
        checks.find((check) => check.name === "Compiler TypeScript toolchains"),
      ).toMatchObject({
        status: "pass",
        message: expect.stringMatching(
          /Legacy checker: TypeScript 5\.9\.3.*native tooling: TypeScript 7\.1\.0-beta/,
        ),
      });
      expect(
        checks.find((check) => check.name === "Project TypeScript version"),
      ).toMatchObject({
        status: "warning",
        message: expect.stringContaining("Project resolves TypeScript 5.9.3"),
      });
      // The project does not need its own typescript71 alias.
      expect(checks[0].message).toContain(
        join(compiler, "node_modules", "typescript71"),
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("fails when the compiler's native package is missing and reports a missing project version", async () => {
    const root = await mkdtemp(join(tmpdir(), "funkscript-ts-toolchains-"));
    try {
      const compiler = join(root, "compiler");
      const project = join(root, "project");
      await mkdir(project, { recursive: true });
      await installManifest(compiler, "typescript", "5.9.3");
      const checks = await inspectTypeScriptToolchains(
        project,
        join(compiler, "dist/doctor.js"),
      );
      expect(checks[0]).toMatchObject({
        status: "fail",
        message: expect.stringContaining("native TypeScript tooling"),
      });
      expect(checks[1]).toMatchObject({ status: "warning" });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("passes the project version check when the toolchain versions match", async () => {
    const root = await mkdtemp(join(tmpdir(), "funkscript-ts-toolchains-"));
    try {
      const compiler = join(root, "compiler");
      const project = join(root, "project");
      await mkdir(project, { recursive: true });
      await installManifest(compiler, "typescript", "7.1.0-beta");
      await installManifest(compiler, "typescript71", "7.1.0-beta");
      await installManifest(project, "typescript", "7.1.0-beta");
      const checks = await inspectTypeScriptToolchains(
        project,
        join(compiler, "dist/doctor.js"),
      );
      expect(checks.map((check) => check.status)).toEqual(["pass", "pass"]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
