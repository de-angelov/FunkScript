import * as Effect from "effect/Effect";
import { describe, expect, it } from "vitest";
import { runModuleMain } from "../src/cli/run-main.js";

describe("runModuleMain", () => {
  it("runs an Effect main", async () => {
    let ran = false;
    await runModuleMain({
      main: Effect.sync(() => {
        ran = true;
      }),
    });
    expect(ran).toBe(true);
  });

  it("awaits an async function main", async () => {
    let ran = false;
    await runModuleMain({
      main: async () => {
        await Promise.resolve();
        ran = true;
      },
    });
    expect(ran).toBe(true);
  });

  it("ignores modules without a main export", async () => {
    await expect(runModuleMain({})).resolves.toBeUndefined();
  });
});
