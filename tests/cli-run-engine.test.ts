import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import * as Effect from "effect/Effect";
import { afterEach, describe, expect, it, vi } from "vitest";

const { buildRunBundleMock, forkMock, isBunAvailableMock } = vi.hoisted(() => ({
  buildRunBundleMock: vi.fn(),
  forkMock: vi.fn(),
  isBunAvailableMock: vi.fn(() => false),
}));

vi.mock("node:child_process", () => ({
  fork: forkMock,
  spawn: vi.fn(),
}));

vi.mock("../src/cli/build-bun.js", () => ({
  buildRunBundle: buildRunBundleMock,
  isBunAvailable: isBunAvailableMock,
}));

import { runCommand } from "../src/cli/run.js";

describe("run engine selection", () => {
  const originalExitCode = process.exitCode;

  afterEach(() => {
    process.exitCode = originalExitCode;
    vi.restoreAllMocks();
    buildRunBundleMock.mockReset();
    forkMock.mockReset();
    isBunAvailableMock.mockClear();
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

  it.each(["auto", "esbuild"] as const)(
    "passes explicit --engine %s to the bundler",
    async (engine) => {
      const directory = await mkdtemp(
        path.join(tmpdir(), "funkscript-run-engine-"),
      );
      const file = path.join(directory, "main.fun");
      await writeFile(file, "export main = 1\n");
      buildRunBundleMock.mockResolvedValue(undefined);
      forkMock.mockImplementation(() => ({
        on(event: string, callback: (code: number) => void) {
          if (event === "exit") queueMicrotask(() => callback(0));
          return this;
        },
      }));

      try {
        await Effect.runPromise(
          runCommand(["--no-check", "--engine", engine, file]),
        );

        expect(buildRunBundleMock).toHaveBeenCalledWith(
          file,
          expect.any(String),
          expect.objectContaining({ engine }),
        );
        expect(forkMock).toHaveBeenCalled();
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    },
  );
});
