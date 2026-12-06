import type { ChildProcess, SpawnOptions } from "node:child_process";
import {
  closeSync,
  constants,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import * as path from "node:path";

/**
 * TypeScript 7's synchronous API client reads `stdout._handle.fd` and
 * `stdin._handle.fd` from the native process. Bun does not expose those
 * Node-specific pipe handles, so under Bun we hand the API process a pair of
 * FIFOs and give the client compatible fd handles instead.
 *
 * This module must be imported before `typescript71` so the patched `spawn`
 * is in place when the client starts its native process. Bun snapshots ESM
 * named imports, so the patch also installs a tiny Bun loader for the sync
 * channel that swaps its `spawn` import for the shim.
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

const isBun =
  typeof Bun !== "undefined" ||
  Boolean((process.versions as { bun?: string }).bun);

if (isBun && process.platform !== "win32") installBunCompat();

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

  // Bun snapshots ESM named imports from builtins, so replacing
  // `child_process.spawn` alone never reaches a module that already wrote
  // `import { spawn } from "node:child_process"`. TypeScript 7's sync client
  // does exactly that, so expose the shim and rewrite that one import while
  // Bun loads it.
  (globalThis as Record<string, unknown>).__funscriptBunSpawn = patchedSpawn;
  installSyncChannelRewrite();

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
    const directory = mkdtempSync(path.join(tmpdir(), "funscript-ts7-"));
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

interface BunPluginRuntime {
  plugin?(plugin: {
    name: string;
    setup(build: {
      onLoad(
        args: { filter: RegExp },
        callback: (args: { path: string }) => {
          contents: string;
          loader?: string;
        },
      ): void;
    }): void;
  }): void;
}

const SYNC_CHANNEL_IMPORT =
  /import\s*\{\s*spawn\s*,?\s*\}\s*from\s*["']node:child_process["'];?/;

/**
 * Replaces the sync channel's `spawn` import with the FIFO shim installed on
 * `globalThis`. Exported so the rewrite can be checked against the installed
 * TypeScript 7 package without starting Bun.
 */
export function rewriteTs7SyncChannelSpawn(source: string): string {
  return source.replace(
    SYNC_CHANNEL_IMPORT,
    "const spawn = globalThis.__funscriptBunSpawn;",
  );
}

function installSyncChannelRewrite(): void {
  const runtime = (globalThis as { Bun?: BunPluginRuntime }).Bun;
  if (typeof runtime?.plugin !== "function") return;
  runtime.plugin({
    name: "funkscript-ts7-bun-compat",
    setup(build) {
      build.onLoad(
        { filter: /typescript71[\\/]+dist[\\/]+api[\\/]+syncChannel\.js$/ },
        (args) => ({
          contents: rewriteTs7SyncChannelSpawn(readFileSync(args.path, "utf8")),
          loader: "js",
        }),
      );
    },
  });
}

function noop(): void {
  // Bun compatibility shim: the client only needs these stream methods to exist.
}
