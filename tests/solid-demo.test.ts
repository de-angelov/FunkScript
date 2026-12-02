import { execFile } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { expect, it } from "vitest";

const exec = promisify(execFile);
const root = resolve("examples/solid-demo");

it("type-checks and builds the Solid FunkScript JSX app", async () => {
  const output = await mkdtemp(join(tmpdir(), "funkscript-solid-"));
  try {
    await exec(
      process.execPath,
      [resolve("dist/cli/index.js"), "check", "app.funx", "--idiomatic"],
      { cwd: root },
    );
    await exec(
      process.execPath,
      [resolve("node_modules/vite/bin/vite.js"), "build", "--outDir", output],
      { cwd: root },
    );
    const html = await readFile(join(output, "index.html"), "utf8");
    const files = await readdir(join(output, "assets"));
    const bundle = await readFile(
      join(
        output,
        "assets",
        files.find((file) => file.endsWith(".js"))!,
      ),
      "utf8",
    );
    expect(html).toContain("assets/");
    expect(bundle).toContain("Build a Solid component");
    expect(bundle).toContain("Add task");
  } finally {
    await rm(output, { recursive: true, force: true });
  }
}, 30000);
