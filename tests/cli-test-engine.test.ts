import * as Effect from "effect/Effect";
import { afterEach, describe, expect, it, vi } from "vitest";

const { isBunAvailableMock } = vi.hoisted(() => ({
  isBunAvailableMock: vi.fn(() => false),
}));

vi.mock("../src/cli/build-bun.js", () => ({
  isBunAvailable: isBunAvailableMock,
}));

import { testCommand } from "../src/cli/test.js";

describe("test Bun engine availability", () => {
  const originalExitCode = process.exitCode;

  afterEach(() => {
    process.exitCode = originalExitCode;
    vi.restoreAllMocks();
    isBunAvailableMock.mockClear();
  });

  it.each([["--engine", "bun"], ["--fast"]])(
    "fails clearly when Bun is unavailable for %s",
    async (...args: string[]) => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      process.exitCode = undefined;

      await Effect.runPromise(testCommand(args));

      expect(process.exitCode).toBe(1);
      expect(isBunAvailableMock).toHaveBeenCalled();
      const output = errorSpy.mock.calls
        .map((call) => call.map(String).join(" "))
        .join("\n");
      expect(output).toContain("Bun runtime is not available");
    },
  );
});
