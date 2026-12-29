import { isBunRuntime } from "../bun-env.js";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import * as path from "node:path";
import { FunkScriptError, isFileNotFoundError } from "../errors.js";
import { parseTestArgs } from "./args.js";
import { isBunAvailable } from "./build-bun.js";
import { runDoctests } from "./doctest.js";
import { findFunFiles, FUNKSCRIPT_CACHE_DIR } from "./io.js";

export const testCommand = (args: string[]) =>
  Effect.gen(function* () {
    const { isDoctest, doctestFiles, isWatch, engine, isFast, forwardArgs } =
      parseTestArgs(args);
    if (isDoctest) {
      const cwd = process.cwd();
      const files = yield* Effect.tryPromise({
        try: async () =>
          doctestFiles.length > 0
            ? doctestFiles.map((file) => path.resolve(cwd, file))
            : await findFunFiles(cwd),
        catch: (error) =>
          error instanceof Error ? error : new Error(String(error)),
      });
      const result = yield* Effect.tryPromise({
        try: () => runDoctests(files, cwd),
        catch: (error) =>
          error instanceof Error ? error : new Error(String(error)),
      });
      process.exitCode = result.failures.length > 0 ? 1 : 0;
      if (result.failures.length > 0) {
        for (const failure of result.failures) {
          yield* Console.error(
            `${failure.file}:${failure.line}: error: ${failure.message}`,
          );
        }
      } else {
        yield* Console.log(`Doctests: ${result.count} passed.`);
      }
      return;
    }

    if (engine !== undefined && engine !== "vitest" && engine !== "bun") {
      process.exitCode = 1;
      return yield* Console.error(
        `Unsupported test engine '${engine}'; supported engines: vitest, bun.`,
      );
    }

    const isBun = engine === "bun" || isFast || (!engine && isBunRuntime());

    if (isBun && !isBunRuntime() && !isBunAvailable()) {
      process.exitCode = 1;
      return yield* Console.error(
        "Bun runtime is not available on PATH; install Bun or use --engine vitest.",
      );
    }

    if (isBun) {
      const explicitFunFiles = forwardArgs.filter((arg) =>
        /\.(fun|funx)$/.test(arg),
      );
      const nonFunArgs = forwardArgs.filter(
        (arg) => !/\.(fun|funx)$/.test(arg),
      );

      const bridgeDir = path.resolve(FUNKSCRIPT_CACHE_DIR, "bun-tests");
      const bridges: string[] = [];

      try {
        let funTargets: string[] = [];
        if (explicitFunFiles.length > 0) {
          funTargets = explicitFunFiles;
        } else if (nonFunArgs.every((arg) => arg.startsWith("-"))) {
          const allFun = yield* Effect.tryPromise({
            try: () => findFunFiles(process.cwd()),
            catch: () => [],
          });
          funTargets = allFun.filter((f) =>
            /\.(test|spec)\.(fun|funx)$/.test(f),
          );
        }

        if (funTargets.length > 0) {
          mkdirSync(bridgeDir, { recursive: true });
          for (const file of funTargets) {
            const absPath = path.resolve(file);
            const baseName = path
              .basename(file)
              .replace(/\.(fun|funx)$/, "")
              .replace(/[^a-zA-Z0-9_-]/g, "_");
            const bridgeFile = path.join(
              bridgeDir,
              `__fun_${baseName}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.test.ts`,
            );
            writeFileSync(bridgeFile, `import ${JSON.stringify(absPath)};\n`);
            bridges.push(bridgeFile);
          }
        }
      } catch (error) {
        // Fall back to direct execution
        if (!(error instanceof FunkScriptError)) throw error;
      }

      const bunArgs = [
        "test",
        "--preload",
        "funkscript/bun/preload",
        ...nonFunArgs,
        ...bridges,
      ];

      const cleanup = () => {
        for (const b of bridges) {
          try {
            unlinkSync(b);
          } catch (error) {
            // Bridge already removed
            if (!isFileNotFoundError(error)) throw error;
          }
        }
      };

      return yield* Effect.callback<void, Error>((resume) => {
        const child = spawn("bun", bunArgs, { stdio: "inherit" });
        child.on("exit", (code) => {
          cleanup();
          if (code === 0) resume(Effect.void);
          else {
            process.exitCode = code ?? 1;
            resume(Effect.void);
          }
        });
        child.on("error", (err) => {
          cleanup();
          resume(Effect.fail(err));
        });
      });
    }

    const cwd = process.cwd();
    const localVitest = path.resolve(
      cwd,
      "node_modules",
      ".bin",
      process.platform === "win32" ? "vitest.cmd" : "vitest",
    );
    const vitestCmd = existsSync(localVitest) ? localVitest : "npx";
    const effectiveArgs = forwardArgs.includes("--globals")
      ? forwardArgs
      : ["--globals", ...forwardArgs];
    const vitestArgs = existsSync(localVitest)
      ? (isWatch ? [] : ["run"]).concat(effectiveArgs)
      : ["vitest", ...(isWatch ? [] : ["run"]), ...effectiveArgs];

    return yield* Effect.callback<void, Error>((resume) => {
      const child = spawn(vitestCmd, vitestArgs, {
        stdio: "inherit",
        shell: process.platform === "win32",
      });
      child.on("exit", (code) => {
        if (code === 0) resume(Effect.void);
        else {
          process.exitCode = code ?? 1;
          resume(Effect.void);
        }
      });
      child.on("error", (err) => resume(Effect.fail(err)));
    });
  });
