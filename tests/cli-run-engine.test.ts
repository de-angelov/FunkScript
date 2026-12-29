import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import * as Effect from "effect/Effect";
import { afterEach, describe, expect, it, vi } from "vitest";

const { buildRunBundleMock, isBunAvailableMock } = vi.hoisted(() => ({
  buildRunBundleMock: vi.fn(),
  isBunAvailableMock: vi.fn(() => false),
}));

vi.mock("../src/cli/build-bun.js", () => ({
  buildRunBundle: buildRunBundleMock,
  isBunAvailable: isBunAvailableMock,
}));

import { runCommand } from "../src/cli/run.js";

describe("run --engine bun", () => {
  const originalExitCode = process.exitCode;

  afterEach(() => {
    process.exitCode = originalExitCode;
    vi.restoreAllMocks();
    buildRunBundleMock.mockClear();
  });

  it("fails clearly instead of falling back when Bun is unavailable", async () => {
    const directory = await mkdtemp(
      path.join(tmpdir(), "funkscript-run-engine-"),
    );
    const file = path.join(directory, "main.fun");
    await writeFile(file, "export main = 1\n");
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    process.exitCode = undefined;

    try {
      await Effect.runPromise(
        runCommand(["--no-check", "--engine", "bun", file]),
      );

      expect(process.exitCode).toBe(1);
      expect(buildRunBundleMock).not.toHaveBeenCalled();
      const output = errorSpy.mock.calls
        .map((args) => args.map(String).join(" "))
        .join("\n");
      expect(output).toContain("Bun runtime is not available");
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
