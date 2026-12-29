import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import * as Effect from "effect/Effect";
import { afterEach, describe, expect, it, vi } from "vitest";

const { spawnMock, isBunAvailableMock } = vi.hoisted(() => ({
  spawnMock: vi.fn(),
  isBunAvailableMock: vi.fn(() => true),
}));

vi.mock("node:child_process", () => ({ spawn: spawnMock }));
vi.mock("../src/cli/build-bun.js", () => ({
  isBunAvailable: isBunAvailableMock,
}));

import { testCommand } from "../src/cli/test.js";

describe("test --engine bun bridge files", () => {
  const originalCwd = process.cwd();
  const originalExitCode = process.exitCode;
  const directories: string[] = [];

  afterEach(() => {
    process.chdir(originalCwd);
    process.exitCode = originalExitCode;
    spawnMock.mockReset();
    vi.restoreAllMocks();
    for (const directory of directories.splice(0)) {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  const createProject = () => {
    const directory = mkdtempSync(
      path.join(tmpdir(), "funkscript-test-bridge-"),
    );
    directories.push(directory);
    const file = path.join(directory, "sample.test.fun");
    writeFileSync(file, "export value = 1\n");
    process.chdir(directory);
    process.exitCode = undefined;
    return file;
  };

  it("creates isolated bridge files for the run and removes them on exit", async () => {
    const file = createProject();
    let bridgePath: string | undefined;
    let bridgeContents = "";
    spawnMock.mockImplementation((_command: string, args: string[]) => {
      bridgePath = args.find((arg) => arg.endsWith(".test.ts"));
      if (bridgePath) bridgeContents = readFileSync(bridgePath, "utf8");
      return {
        on(event: string, callback: (code: number) => void) {
          if (event === "exit") queueMicrotask(() => callback(0));
        },
      };
    });

    await Effect.runPromise(testCommand(["--engine", "bun", file]));

    expect(spawnMock).toHaveBeenCalledWith(
      "bun",
      expect.arrayContaining(["test", "--preload", "funkscript/bun/preload"]),
      { stdio: "inherit" },
    );
    expect(bridgePath).toContain(
      path.join(".funkscript-cache", "bun-tests", "run-"),
    );
    expect(bridgeContents).toBe(`import ${JSON.stringify(file)};\n`);
    expect(existsSync(path.dirname(bridgePath ?? ""))).toBe(false);
  });

  it("removes bridge files when the runner fails to start", async () => {
    const file = createProject();
    let bridgePath: string | undefined;
    spawnMock.mockImplementation((_command: string, args: string[]) => {
      bridgePath = args.find((arg) => arg.endsWith(".test.ts"));
      return {
        on(event: string, callback: (error: Error) => void) {
          if (event === "error") {
            queueMicrotask(() => callback(new Error("spawn failed")));
          }
        },
      };
    });

    await expect(
      Effect.runPromise(testCommand(["--engine", "bun", file])),
    ).rejects.toThrow("spawn failed");

    expect(bridgePath).toContain(
      path.join(".funkscript-cache", "bun-tests", "run-"),
    );
    expect(existsSync(path.dirname(bridgePath ?? ""))).toBe(false);
  });
});
