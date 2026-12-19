import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const invoke = (script: string, ...args: string[]) =>
  spawnSync(process.execPath, [`benchmarks/ai/${script}.mjs`, ...args], {
    encoding: "utf8",
    timeout: 10000,
  });

describe("AI coding benchmark", () => {
  it("exports unique prompts without the test cases", () => {
    const list = invoke("run", "--list");
    expect(list.status).toBe(0);
    const prompts = list.stdout
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(prompts.length).toBeGreaterThanOrEqual(30);
    expect(new Set(prompts.map((p) => p.file)).size).toBe(prompts.length);
    for (const entry of prompts) {
      expect(Object.keys(entry).sort()).toEqual(["file", "prompt"]);
      expect(entry.file).toMatch(/^[a-z-]+\.funx?$/);
    }
  });

  it("distinguishes source generation from scoring", () => {
    const dir = mkdtempSync(join(tmpdir(), "funk-prompt-"));
    try {
      const first = JSON.parse(invoke("run", dir, "--next", "jsx").stdout);
      expect(first).toMatchObject({
        attempt: 1,
        file: "jsx.funx",
        action: "write",
      });
      expect(first.input).toBe(join(dir, "1", "jsx.funx"));
      mkdirSync(join(dir, "1"));
      writeFileSync(first.input, "");
      expect(
        JSON.parse(invoke("run", dir, "--next", "jsx").stdout).action,
      ).toBe("score");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("rejects wrong output and mutation even if the returned array is correct", () => {
    const dir = mkdtempSync(join(tmpdir(), "funk-judge-"));
    try {
      const file = join(dir, "solve.mjs");
      for (const [body, expected] of [
        ["xs", 1],
        ["xs.reverse()", 1],
        ["[...xs].reverse()", 0],
      ] as const) {
        writeFileSync(file, `export const solve = xs => ${body};`);
        expect(invoke("judge", file, "reverse").status).toBe(expected);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
