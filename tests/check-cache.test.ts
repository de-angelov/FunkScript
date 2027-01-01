import * as Effect from "effect/Effect";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { typeCheckFiles } from "../src/compiler/check.js";

describe("persistent check cache & invalidation", () => {
  let projectDir: string;
  let cacheDir: string;
  let prevCacheDir: string | undefined;
  let prevNoCache: string | undefined;

  beforeEach(() => {
    projectDir = mkdtempSync(
      path.join(tmpdir(), "funkscript-check-cache-proj-"),
    );
    cacheDir = mkdtempSync(path.join(tmpdir(), "funkscript-check-cache-dir-"));
    prevCacheDir = process.env.FUNKSCRIPT_CACHE_DIR;
    prevNoCache = process.env.FUNKSCRIPT_NO_CACHE;
    process.env.FUNKSCRIPT_CACHE_DIR = cacheDir;
    delete process.env.FUNKSCRIPT_NO_CACHE;
  });

  afterEach(() => {
    if (prevCacheDir === undefined) delete process.env.FUNKSCRIPT_CACHE_DIR;
    else process.env.FUNKSCRIPT_CACHE_DIR = prevCacheDir;
    if (prevNoCache === undefined) delete process.env.FUNKSCRIPT_NO_CACHE;
    else process.env.FUNKSCRIPT_NO_CACHE = prevNoCache;
    rmSync(projectDir, { recursive: true, force: true });
    rmSync(cacheDir, { recursive: true, force: true });
  });

  it("caches clean checks and invalidates when a .fun file changes to introduce an error", async () => {
    const aFile = path.join(projectDir, "a.fun");
    const bFile = path.join(projectDir, "b.fun");
    writeFileSync(
      aFile,
      "export add = (x: Number, y: Number): Number => x + y\n",
    );
    writeFileSync(
      bFile,
      'import { add } from "./a.fun"\nexport total: Number = add(1, 2)\n',
    );

    const first = await Effect.runPromise(
      typeCheckFiles(["a.fun", "b.fun"], { cwd: projectDir }),
    );
    expect(first.success).toBe(true);
    expect(first.errorCount).toBe(0);
    // Both Tier 1 (files) and Tier 2 (checks) cache directories should be populated.
    expect(readdirSync(path.join(cacheDir, "checks")).length).toBeGreaterThan(
      0,
    );
    expect(readdirSync(path.join(cacheDir, "files")).length).toBeGreaterThan(0);

    // Warm run hits whole-check cache with identical result.
    const second = await Effect.runPromise(
      typeCheckFiles(["a.fun", "b.fun"], { cwd: projectDir }),
    );
    expect(second.success).toBe(true);
    expect(second.errorCount).toBe(0);

    // Introduce a real type error in b.fun -> cache must invalidate and catch it!
    writeFileSync(
      bFile,
      'import { add } from "./a.fun"\nexport total: Number = add("bad", 2)\n',
    );
    const broken = await Effect.runPromise(
      typeCheckFiles(["a.fun", "b.fun"], { cwd: projectDir }),
    );
    expect(broken.success).toBe(false);
    expect(broken.errorCount).toBeGreaterThan(0);

    // Re-running on broken code returns the exact same error from cache.
    const brokenAgain = await Effect.runPromise(
      typeCheckFiles(["a.fun", "b.fun"], { cwd: projectDir }),
    );
    expect(brokenAgain.success).toBe(false);
    expect(brokenAgain.errorCount).toBe(broken.errorCount);
    expect(brokenAgain.diagnostics[0]?.message).toBe(
      broken.diagnostics[0]?.message,
    );
  });

  it("invalidates when an imported local TypeScript helper file changes on disk", async () => {
    const helperFile = path.join(projectDir, "helper.ts");
    const mainFile = path.join(projectDir, "main.fun");
    writeFileSync(helperFile, "export const value: number = 42;\n");
    writeFileSync(
      mainFile,
      'import { value } from "./helper.js"\nexport result: Number = value\n',
    );

    const ok = await Effect.runPromise(
      typeCheckFiles(["main.fun"], { cwd: projectDir }),
    );
    expect(ok.success).toBe(true);

    // Change helper.ts so its exported type breaks main.fun.
    writeFileSync(helperFile, 'export const value: string = "broken";\n');
    const broken = await Effect.runPromise(
      typeCheckFiles(["main.fun"], { cwd: projectDir }),
    );
    expect(broken.success).toBe(false);
    expect(broken.errorCount).toBeGreaterThan(0);
  });

  it("invalidates when tsconfig.json changes", async () => {
    const tsconfigFile = path.join(projectDir, "tsconfig.json");
    const mainFile = path.join(projectDir, "main.fun");
    writeFileSync(
      tsconfigFile,
      JSON.stringify({
        compilerOptions: {
          strict: true,
          noUnusedParameters: false,
          target: "ES2022",
          module: "NodeNext",
          moduleResolution: "NodeNext",
          noEmit: true,
        },
      }),
    );
    writeFileSync(mainFile, "export compute = (unused: Number): Number => 1\n");

    const first = await Effect.runPromise(
      typeCheckFiles(["main.fun"], { cwd: projectDir }),
    );
    expect(first.success).toBe(true);

    // Enabling noUnusedParameters must invalidate the cached clean check!
    writeFileSync(
      tsconfigFile,
      JSON.stringify({
        compilerOptions: {
          strict: true,
          noUnusedParameters: true,
          target: "ES2022",
          module: "NodeNext",
          moduleResolution: "NodeNext",
          noEmit: true,
        },
      }),
    );
    const strictCheck = await Effect.runPromise(
      typeCheckFiles(["main.fun"], { cwd: projectDir }),
    );
    expect(strictCheck.success).toBe(false);
    expect(strictCheck.errorCount).toBeGreaterThan(0);
  });

  it("invalidates when a sibling .ts file is added to a checked directory", async () => {
    const mainFile = path.join(projectDir, "main.fun");
    writeFileSync(
      mainFile,
      'import { answer } from "./late.js"\nexport result: Number = answer\n',
    );

    const missing = await Effect.runPromise(
      typeCheckFiles(["main.fun"], { cwd: projectDir }),
    );
    expect(missing.success).toBe(false);

    // Adding late.ts in the same directory must invalidate the cached failure!
    writeFileSync(
      path.join(projectDir, "late.ts"),
      "export const answer: number = 7;\n",
    );
    const resolved = await Effect.runPromise(
      typeCheckFiles(["main.fun"], { cwd: projectDir }),
    );
    expect(resolved.success).toBe(true);
    expect(resolved.errorCount).toBe(0);
  });

  it("respects FUNKSCRIPT_NO_CACHE=1 without writing cache files", async () => {
    process.env.FUNKSCRIPT_NO_CACHE = "1";
    const mainFile = path.join(projectDir, "main.fun");
    writeFileSync(mainFile, "export x: Number = 1\n");

    const res = await Effect.runPromise(
      typeCheckFiles(["main.fun"], { cwd: projectDir }),
    );
    expect(res.success).toBe(true);
    expect(readdirSync(cacheDir)).toEqual([]);
  });
});
