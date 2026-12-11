import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { inspectCompilerVersions } from "../src/cli/doctor.js";

it("reads VS Code JSONC settings and warns on invalid settings", async () => {
  const root = await mkdtemp(join(tmpdir(), "funkscript-ts7-doctor-"));
  try {
    await mkdir(join(root, ".vscode"));
    await writeFile(join(root, "package.json"), '{"name":"sample"}');
    const settings = join(root, ".vscode/settings.json");
    await writeFile(
      settings,
      '{\n// Workspace override\n"funkscript.serverPath": "relative//server",\n}',
    );
    const valid = await inspectCompilerVersions(root, "1.0.0");
    expect(
      valid.find((check) => check.name === "VS Code server setting"),
    ).toMatchObject({
      status: "warning",
      message: expect.stringContaining("relative//server"),
    });
    await writeFile(settings, '{"funkscript.serverPath": ');
    const invalid = await inspectCompilerVersions(root, "1.0.0");
    expect(
      invalid.find((check) => check.name === "VS Code server setting"),
    ).toMatchObject({
      status: "warning",
      message: expect.stringContaining("Cannot parse"),
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
