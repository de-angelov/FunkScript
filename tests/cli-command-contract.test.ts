import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);
const CLI_PATH = new URL("../dist/cli/index.js", import.meta.url).pathname;
const INVALID_OPTION = "--funkscript-contract-invalid";

describe("CLI process argument contract", () => {
  it("rejects malformed options before dispatching representative commands", async () => {
    for (const [command, args] of [
      ["build", [INVALID_OPTION]],
      ["run", [INVALID_OPTION, "--", "--help"]],
      ["typegen", [INVALID_OPTION]],
      ["pipeline-style", [INVALID_OPTION]],
    ] as const) {
      await expect(
        execFileAsync(process.execPath, [CLI_PATH, command, ...args]),
      ).rejects.toMatchObject({
        code: 1,
        stderr: expect.stringContaining(
          `Unknown option '${INVALID_OPTION}' for '${command}'.`,
        ),
      });
    }
  }, 30_000);
});
