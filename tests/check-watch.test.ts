import * as Effect from "effect/Effect";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { checkCommand } from "../src/cli/check.js";
import { watchCheck, type WatchCheckCycle } from "../src/cli/check-watch.js";

async function makeTempProject(files: Record<string, string>): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "fs-check-watch-"));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, content, "utf8");
  }
  return dir;
}

describe("funkscript check --watch", () => {
  it("re-checks on file edits using a warm TypeScript7 session and recovers cleanly", async () => {
    const dir = await makeTempProject({
      "tsconfig.json": JSON.stringify({
        compilerOptions: {
          target: "ES2022",
          module: "NodeNext",
          moduleResolution: "NodeNext",
          strict: true,
          noEmit: true,
        },
        include: ["src"],
      }),
      "src/math.fun": "export double = (n: Number): Number => n * 2\n",
      "src/app.fun": `import { double } from "./math"\nexport answer: Number = double(21)\n`,
    });

    const controller = new AbortController();
    const cycles: WatchCheckCycle[] = [];
    const logs: string[] = [];
    const errors: string[] = [];

    try {
      await watchCheck(
        {
          targets: ["src"],
          cwd: dir,
          flags: {},
          intervalMs: 40,
          log: (m) => logs.push(m),
          error: (m) => errors.push(m),
          onCycle: (cycle) => {
            cycles.push(cycle);
            if (cycle.cycle === 1) {
              void fs.writeFile(
                path.join(dir, "src/app.fun"),
                `import { double } from "./math"\nexport answer: Number = double("bad")\n`,
                "utf8",
              );
            } else if (cycle.cycle === 2) {
              void fs.writeFile(
                path.join(dir, "src/app.fun"),
                `import { double } from "./math"\nexport answer: Number = double(10)\n`,
                "utf8",
              );
            } else if (cycle.cycle === 3) {
              controller.abort();
            }
          },
        },
        controller.signal,
      );

      expect(cycles).toHaveLength(3);
      expect(cycles[0]?.success).toBe(true);
      expect(cycles[0]?.fileCount).toBe(2);
      expect(cycles[1]?.success).toBe(false);
      expect(cycles[1]?.errorCount).toBeGreaterThan(0);
      expect(cycles[1]?.reusedSnapshot).toBe(true);
      expect(cycles[2]?.success).toBe(true);
      expect(cycles[2]?.reusedSnapshot).toBe(true);
      expect(errors.some((line) => line.includes("TS2345"))).toBe(true);
      expect(logs.some((line) => line.includes("Checked 2 files"))).toBe(true);
    } finally {
      process.exitCode = undefined;
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("emits NDJSON diagnostics per cycle with --json", async () => {
    const dir = await makeTempProject({
      "src/app.fun": "export value: Number = 42\n",
    });

    const controller = new AbortController();
    const logs: string[] = [];

    try {
      await watchCheck(
        {
          targets: ["src"],
          cwd: dir,
          flags: {},
          json: true,
          intervalMs: 40,
          log: (m) => logs.push(m),
          onCycle: () => controller.abort(),
        },
        controller.signal,
      );

      expect(logs).toHaveLength(1);
      const parsed = JSON.parse(logs[0]!) as {
        success: boolean;
        errorCount: number;
        warningCount: number;
        diagnostics: unknown[];
      };
      expect(parsed).toEqual({
        success: true,
        errorCount: 0,
        warningCount: 0,
        diagnostics: [],
      });
    } finally {
      process.exitCode = undefined;
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("rejects incompatible flag combinations with --watch", async () => {
    for (const args of [
      ["--watch", "--against", "HEAD"],
      ["--watch", "--sarif"],
      ["--watch", "--fix"],
    ]) {
      process.exitCode = 0;
      await Effect.runPromise(checkCommand(args));
      expect(process.exitCode).toBe(1);
    }
    process.exitCode = undefined;
  });
});
