import * as Effect from "effect/Effect";
import { createHash } from "node:crypto";
import { watch as fsWatch, type FSWatcher } from "node:fs";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { uniq } from "es-toolkit";
import {
  createTypeCheckCache,
  typeCheckVirtualFiles,
  type TypeCheckDiagnostic,
  type TypeScriptCheckTiming,
} from "../compiler/check.js";
import {
  attachRepairHints,
  diagnosticFields,
} from "../compiler/diagnostics-json.js";
import { incrementalDependencyKeys } from "../compiler/incremental-dependencies.js";
import { isFunSourceFile } from "../compiler/modules/source-files.js";
import {
  loadProjectConfig,
  type FunkScriptProjectConfig,
} from "../compiler/project-config.js";
import { TypeScript7CheckSession } from "../compiler/typescript7-check-session.js";
import { runWithProbeSessionAsync } from "../compiler/typescript7-probe.js";
import { auditIdiomaticFunkScript } from "../tooling/idiomatic.js";
import { checkOptionsFromPolicy } from "./check-policy.js";
import type { CliPolicyFlags } from "./policy.js";
import { collectCliFiles } from "./typecheck.js";

const VOLATILE_REFRESH_INTERVAL_MS = 15_000;
const WATCH_DEBOUNCE_MS = 60;

export interface WatchCheckCycle {
  readonly cycle: number;
  readonly success: boolean;
  readonly fileCount: number;
  readonly errorCount: number;
  readonly warningCount: number;
  readonly durationMs: number;
  readonly reusedSnapshot: boolean;
}

export interface WatchCheckOptions {
  targets: string[];
  cwd?: string | undefined;
  flags: Partial<CliPolicyFlags>;
  idiomatic?: boolean | undefined;
  json?: boolean | undefined;
  warningsAsErrors?: boolean | undefined;
  audit?:
    | ((targets: string[], policy: FunkScriptProjectConfig) => Promise<boolean>)
    | undefined;
  intervalMs?: number | undefined;
  log?: ((message: string) => void) | undefined;
  warn?: ((message: string) => void) | undefined;
  error?: ((message: string) => void) | undefined;
  onCycle?: ((cycle: WatchCheckCycle) => void) | undefined;
}

async function collectTargetFiles(target: string): Promise<string[]> {
  const stat = await fs.stat(target).catch(() => undefined);
  if (!stat) return [];
  if (!stat.isDirectory()) return isFunSourceFile(target) ? [target] : [];
  const files: string[] = [];
  for (const entry of await fs.readdir(target, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    if (entry.isDirectory() || (entry.isFile() && isFunSourceFile(entry.name)))
      files.push(...(await collectTargetFiles(path.join(target, entry.name))));
  }
  return files.sort();
}

function startWatchers(
  cwd: string,
  roots: readonly string[],
  onChange: () => void,
): FSWatcher[] {
  const watchers: FSWatcher[] = [];
  const watchPaths = new Set<string>([cwd]);
  for (const root of roots) watchPaths.add(root);
  for (const target of watchPaths) {
    try {
      const watcher = fsWatch(target, { recursive: true }, (_event, name) => {
        if (
          typeof name === "string" &&
          (name.includes("node_modules") || name.startsWith(".git"))
        ) {
          return;
        }
        onChange();
      });
      watcher.on("error", () => {
        // Fallback polling continues if an OS watcher fails.
      });
      watchers.push(watcher);
    } catch {
      // Recursive fs.watch is unavailable on some platforms; fallback polling handles changes.
    }
  }
  return watchers;
}

/**
 * Watch FunkScript sources and re-run type checking in-process while retaining
 * the warm TypeScript7 check session, probe session, and compilation cache.
 */
export async function watchCheck(
  options: WatchCheckOptions,
  signal: AbortSignal,
): Promise<void> {
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const log = options.log ?? console.log;
  const warn = options.warn ?? console.warn;
  const error = options.error ?? console.error;
  const intervalMs = options.intervalMs ?? 1000;
  const roots = options.targets.length
    ? options.targets.map((target) => path.resolve(cwd, target))
    : [
        path.resolve(
          cwd,
          (await fs
            .stat(path.join(cwd, "src"))
            .then((s) => s.isDirectory())
            .catch(() => false))
            ? "src"
            : ".",
        ),
      ];

  let wakeup: (() => void) | undefined;
  let dirty = false;
  const notifyChange = () => {
    dirty = true;
    const resolve = wakeup;
    wakeup = undefined;
    resolve?.();
  };
  const waitForNextTick = async (): Promise<void> => {
    if (signal.aborted) return;
    if (dirty) {
      dirty = false;
      await delay(WATCH_DEBOUNCE_MS, undefined, { signal }).catch(() => {});
      dirty = false;
      return;
    }
    const timer = new AbortController();
    const onAbort = () => {
      timer.abort();
      const resolve = wakeup;
      wakeup = undefined;
      resolve?.();
    };
    signal.addEventListener("abort", onAbort, { once: true });
    try {
      await Promise.race([
        delay(intervalMs, undefined, { signal: timer.signal }).catch(() => {}),
        new Promise<void>((resolve) => {
          wakeup = resolve;
        }),
      ]);
      timer.abort();
      if (dirty && !signal.aborted) {
        dirty = false;
        await delay(WATCH_DEBOUNCE_MS, undefined, { signal }).catch(() => {});
        dirty = false;
      }
    } finally {
      wakeup = undefined;
      signal.removeEventListener("abort", onAbort);
    }
  };

  const watchers = startWatchers(cwd, roots, notifyChange);
  const cache = createTypeCheckCache();
  let tsSession: TypeScript7CheckSession | undefined;
  let policyKey = "";
  let previous = "";
  let lastError = "";
  let volatileAt = 0;
  let auditFailed = false;
  let cycle = 0;

  const reportError = (message: string) => {
    if (message !== lastError) error(message);
    lastError = message;
  };

  if (!signal.aborted && !options.json) {
    log("Watching for changes (Ctrl+C to stop).");
  }

  try {
    await runWithProbeSessionAsync(async () => {
      while (!signal.aborted) {
        try {
          const policy = loadProjectConfig(cwd);
          const nextPolicyKey = JSON.stringify(policy);
          const entries = uniq(
            (await Promise.all(roots.map(collectTargetFiles))).flat(),
          ).sort();
          const all = entries.length
            ? await Effect.runPromise(collectCliFiles(entries, { cwd }))
            : [];
          const snapshot: Record<string, string> = {};
          for (const file of all.sort()) {
            const display = path.relative(cwd, file) || path.basename(file);
            snapshot[display] = await fs.readFile(file, "utf8");
          }
          const sources = new Map(
            all.map((file) => [
              file,
              snapshot[path.relative(cwd, file) || path.basename(file)] ?? "",
            ]),
          );
          const dependencies = incrementalDependencyKeys(sources, cwd);
          const volatile = [...dependencies.values()].some(
            (value) => value === undefined,
          );
          const policyValid =
            !options.audit || (await options.audit(roots, policy));
          const signature = createHash("sha256")
            .update(
              JSON.stringify([
                nextPolicyKey,
                entries,
                [...sources],
                [...dependencies],
                policyValid,
              ]),
            )
            .digest("hex");

          if (
            signature !== previous ||
            auditFailed ||
            (volatile &&
              Date.now() - volatileAt >= VOLATILE_REFRESH_INTERVAL_MS)
          ) {
            if (signal.aborted) break;
            if (nextPolicyKey !== policyKey) {
              cache.clear();
              tsSession?.close();
              tsSession = new TypeScript7CheckSession(cwd, false);
              policyKey = nextPolicyKey;
            }
            tsSession ??= new TypeScript7CheckSession(cwd, false);
            if (!policyValid) {
              previous = signature;
              volatileAt = Date.now();
              auditFailed = true;
              throw new Error("Source policy audit failed");
            }
            auditFailed = false;
            if (!entries.length) {
              cache.clear();
              previous = signature;
              volatileAt = Date.now();
              lastError = "";
              if (!options.json) {
                log("No FunkScript files found; watching for changes.");
              }
            } else {
              const startedAt = Date.now();
              let timing: TypeScriptCheckTiming | undefined;
              const checkOptions = checkOptionsFromPolicy(
                policy,
                options.flags,
              );
              const checked = await Effect.runPromise(
                typeCheckVirtualFiles(snapshot, {
                  ...checkOptions,
                  cwd,
                  cache,
                  typeScriptSession: tsSession,
                  onTypeScriptTiming: (value) => {
                    timing = value;
                  },
                }),
              );
              if (signal.aborted) break;

              let idiomaticPassed = true;
              const idiomaticDiagnostics: Array<{
                file: string;
                line: number;
                column: number;
                message: string;
              }> = [];
              if (options.idiomatic) {
                for (const [display, source] of Object.entries(snapshot)) {
                  const audit = auditIdiomaticFunkScript(source, display);
                  if (!audit.success) {
                    idiomaticPassed = false;
                    for (const d of audit.diagnostics) {
                      idiomaticDiagnostics.push({
                        file: d.file,
                        line: d.line,
                        column: d.column,
                        message: d.message,
                      });
                      if (!options.json) {
                        error(
                          `${d.file}:${d.line}:${d.column} - error: ${d.message}`,
                        );
                      }
                    }
                  }
                }
              }

              const success =
                checked.success &&
                idiomaticPassed &&
                !(options.warningsAsErrors && checked.warningCount > 0);
              const errorCount =
                checked.errorCount + idiomaticDiagnostics.length;
              const durationMs = Date.now() - startedAt;
              cycle++;
              previous = signature;
              volatileAt = Date.now();
              process.exitCode = success ? 0 : 1;

              if (options.json) {
                const diagnostics = (
                  checked.diagnostics as (TypeCheckDiagnostic & {
                    code?: string | number;
                  })[]
                )
                  .map((d) => diagnosticFields(d))
                  .concat(
                    idiomaticDiagnostics.map((diagnostic) => ({
                      ...diagnostic,
                      severity: "error",
                      code: "FS_IDIOMATIC",
                      explanation: undefined,
                      help: undefined,
                      endLine: undefined,
                      endColumn: undefined,
                    })),
                  )
                  .map((diagnostic) =>
                    attachRepairHints(diagnostic, snapshot[diagnostic.file]),
                  );
                log(
                  JSON.stringify({
                    success,
                    errorCount,
                    warningCount: checked.warningCount,
                    diagnostics,
                  }),
                );
              } else if (!success) {
                lastError = "";
                if (
                  !checked.success ||
                  (options.warningsAsErrors && checked.warningCount > 0)
                ) {
                  error(checked.formattedOutput);
                }
                error(
                  `✗ Check failed in ${durationMs}ms (${errorCount} error${errorCount === 1 ? "" : "s"}, ${checked.warningCount} warning${checked.warningCount === 1 ? "" : "s"})`,
                );
              } else {
                lastError = "";
                if (checked.warningCount) warn(checked.formattedOutput);
                const count = entries.length;
                log(
                  `✓ Checked ${count} file${count === 1 ? "" : "s"} in ${durationMs}ms (0 errors, ${checked.warningCount} warning${checked.warningCount === 1 ? "" : "s"})`,
                );
              }

              options.onCycle?.({
                cycle,
                success,
                fileCount: entries.length,
                errorCount,
                warningCount: checked.warningCount,
                durationMs,
                reusedSnapshot: timing?.reusedSnapshot ?? false,
              });
            }
          }
        } catch (err) {
          if (signal.aborted) break;
          process.exitCode = 1;
          reportError(err instanceof Error ? err.message : String(err));
        }
        await waitForNextTick();
      }
    });
  } finally {
    for (const watcher of watchers) {
      try {
        watcher.close();
      } catch {
        // Ignore watcher cleanup errors.
      }
    }
    tsSession?.close();
    cache.clear();
  }
}
