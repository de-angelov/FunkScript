import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { isBunAvailable } from "../src/cli/build-bun.js";

const CLI_PATH = path.resolve("dist/cli/index.js");

describe("Bun executable smoke test", () => {
  it("builds and runs the hello example as a Bun executable", async () => {
    expect(isBunAvailable()).toBe(true);

    const tempDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "funkscript-bun-smoke-"),
    );
    const outFile = path.join(tempDir, "hello");
    try {
      const build = spawnSync(
        "node",
        [
          CLI_PATH,
          "build",
          "examples/hello.fun",
          "--target",
          "bun",
          "--out",
          outFile,
        ],
        { encoding: "utf8" },
      );
      expect(build.status, build.stderr).toBe(0);

      const run = spawnSync(outFile, [], { encoding: "utf8" });
      expect(run.status).toBe(0);
      expect(run.stdout).toContain("Hello, Ada!");
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  }, 60000);
});
