import type { ChildProcess, SpawnOptions } from "node:child_process";
import { closeSync, constants, mkdtempSync, openSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { isBunRuntime } from "./bun-env.js";

/**
 * TypeScript 7's synchronous API client reads `stdout._handle.fd` and
 * `stdin._handle.fd` from the native process. Bun does not expose those
 * Node-specific pipe handles, so under Bun we hand the API process a pair of
 * FIFOs and give the client compatible fd handles instead.
 *
 * This module must be imported before `typescript71` starts its native process
 * so its builtin `child_process.spawn` is patched; TypeScript 7.1.2 retrieves
 * the builtin at runtime and observes the patched method directly.
 */

interface CompatHandle {
  fd: number;
}

interface CompatStream {
  _handle: CompatHandle;
  pause(): void;
  unref(): void;
  destroy(): void;
}

if (isBunRuntime() && process.platform !== "win32") installBunCompat();

function installBunCompat(): void {
  const require = createRequire(import.meta.url);
  const nodeChildProcess =
    require("node:child_process") as typeof import("node:child_process");
  const originalSpawn = nodeChildProcess.spawn;

  const patchedSpawn = (
    command: string,
    args: readonly string[],
    options?: SpawnOptions,
  ): ChildProcess => {
    if (needsFifos(args, options))
      return spawnWithFifos(command, args, options);
    return options === undefined
      ? originalSpawn(command, args)
      : originalSpawn(command, args, options);
  };

  nodeChildProcess.spawn = patchedSpawn as typeof nodeChildProcess.spawn;

  function needsFifos(
    args: readonly string[],
    options: SpawnOptions | undefined,
  ): options is SpawnOptions & { stdio: [string, string, ...unknown[]] } {
    return (
      Array.isArray(options?.stdio) &&
      options.stdio[0] === "pipe" &&
      options.stdio[1] === "pipe" &&
      args.includes("--api")
    );
  }

  function spawnWithFifos(
    command: string,
    args: readonly string[],
    options: SpawnOptions,
  ): ChildProcess {
    const directory = mkdtempSync(path.join(tmpdir(), "funkscript-ts7-"));
    const inputPath = path.join(directory, "input");
    const outputPath = path.join(directory, "output");
    const fifo = nodeChildProcess.spawnSync("mkfifo", [inputPath, outputPath], {
      encoding: "utf8",
    });
    if (fifo.status !== 0) {
      rmSync(directory, { recursive: true, force: true });
      throw new Error(
        `TypeScript 7 under Bun requires mkfifo: ${
          fifo.error?.message ?? fifo.stderr ?? "mkfifo failed"
        }`,
      );
    }

    let input: number | undefined;
    let output: number | undefined;
    let child: ChildProcess | undefined;
    try {
      input = openSync(inputPath, constants.O_RDWR);
      output = openSync(outputPath, constants.O_RDWR);
      child = originalSpawn(command, args, {
        ...options,
        // Do not inherit the caller's stderr: the native process may outlive
        // the synchronous child and would otherwise keep pipe readers open.
        stdio: [input, output, "ignore"],
      });
    } catch (error) {
      safeClose(input);
      safeClose(output);
      rmSync(directory, { recursive: true, force: true });
      throw error;
    }
    if (child === undefined || input === undefined || output === undefined)
      throw new Error("TypeScript 7 native process did not start");

    const activeChild = child;
    const inputFd = input;
    const outputFd = output;
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      safeClose(input);
      safeClose(output);
      rmSync(directory, { recursive: true, force: true });
    };
    activeChild.once("exit", cleanup);

    const stream = (fd: number): CompatStream => ({
      _handle: { fd },
      pause: noop,
      unref: noop,
      destroy: noop,
    });

    return {
      pid: activeChild.pid,
      stdout: stream(outputFd),
      stdin: stream(inputFd),
      kill: () => {
        // The native API server ignores SIGTERM; it must be hard-killed.
        const killed = activeChild.kill("SIGKILL");
        cleanup();
        return killed;
      },
      unref: () => activeChild.unref(),
      get exitCode() {
        return activeChild.exitCode;
      },
      get signalCode() {
        return activeChild.signalCode;
      },
    } as unknown as ChildProcess;
  }
}

function safeClose(fd: number | undefined): void {
  if (fd === undefined) return;
  try {
    closeSync(fd);
  } catch {
    // The descriptor may already be closed by a failed spawn or shutdown.
  }
}

function noop(): void {
  // Bun compatibility shim: the client only needs these stream methods to exist.
}
