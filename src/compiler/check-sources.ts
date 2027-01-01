import {
  funSourceToTypeScriptFile,
  toVirtualTsPath,
} from "./modules/source-files.js";
import { resolveFunModule } from "./modules/resolution.js";
import { TraceMap } from "@jridgewell/trace-mapping";
import * as Effect from "effect/Effect";
import { existsSync } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import { compileString } from "../compiler.js";
import type { Program } from "../ast/types.js";
import { isBunRuntime } from "../bun-env.js";
import { FunkScriptError } from "../errors.js";
import { Lexer } from "../lexer/lexer.js";
import { Parser } from "../parser/parser.js";
import {
  captureVerifier,
  collectEnvironmentVerifiers,
  computeCompiledFileCacheKey,
  isPersistentCheckCacheEnabled,
  readCompiledFileCache,
  sha256,
  writeCompiledFileCache,
  type CachedCompiledFile,
  type FileVerifier,
} from "./check-cache.js";
import type {
  CheckWorkerInitData,
  CheckWorkerMessageToWorker,
  CheckWorkerResult,
  CheckWorkerTask,
} from "./check-worker.js";
import {
  buildProbeAuxiliaries,
  type AuxiliaryModuleEntry,
} from "./modules/probe-sources.js";
import type {
  CheckOptions,
  CheckSourceTiming,
  TypeCheckDiagnostic,
} from "./check.js";
import { compileFailureDiagnostic } from "./compile-diagnostic.js";
import { incrementalDependencyKeys } from "./incremental-dependencies.js";
import { fileCompileOptions } from "./project-policy.js";
import { runWithProbeSessionAsync } from "./typescript7-probe.js";

interface CheckSource {
  funPath: string;
  funSource: string;
  tsCode: string;
  traceMap: TraceMap;
  ast: Program;
  checkedDecoderSkips: ReadonlyMap<
    string,
    import("../semantic/record-contracts.js").CheckedDecoderSkip
  >;
}

/** Lower the FunkScript snapshot before native TypeScript checking. */
export async function prepareCheckSources(
  inputs: Readonly<Record<string, string>>,
  cwd: string,
  options?: CheckOptions,
  timing?: CheckSourceTiming,
) {
  const virtualSources = new Map(
    Object.entries(inputs).map(([file, source]) => [
      path.resolve(cwd, file),
      source,
    ]),
  );
  const cache = options?.cache?.compiledFiles;
  const previous = cache ? new Map(cache) : undefined;
  const next: NonNullable<typeof cache> = new Map();
  const dependencyStart = timing ? performance.now() : 0;
  const parsedSources = previous
    ? new Map<string, { source: string; ast: Program }>()
    : undefined;
  for (const [file, entry] of previous ?? []) {
    const ast = entry.compiled.ast;
    if (parsedSources && ast && virtualSources.get(file) === entry.source)
      parsedSources.set(file, { source: entry.source, ast });
  }
  const dependencies =
    cache && incrementalDependencyKeys(virtualSources, cwd, parsedSources);
  if (timing) timing.dependencyMs = performance.now() - dependencyStart;
  const session = options?.typeScriptSession;
  const sources = new Map<string, CheckSource>();
  const diagnostics: TypeCheckDiagnostic[] = [];
  const plans = Object.entries(inputs).map(([file, source]) => {
    const sourcePath = path.resolve(cwd, file);
    const policy = fileCompileOptions(options ?? {}, cwd, sourcePath);
    const graphKey = dependencies?.get(sourcePath);
    const dependencyKey =
      graphKey && JSON.stringify([graphKey, policy, options?.compilerOptions]);
    const existing = previous?.get(sourcePath);
    const hit =
      dependencyKey &&
      existing?.dependencyKey === dependencyKey &&
      existing.source === source &&
      existing.compiled.map &&
      existing.compiled.ast
        ? existing
        : undefined;
    return { file, source, sourcePath, policy, dependencyKey, hit };
  });
  // Share the probe across compilation misses. Probes use a stable synthetic
  // root, so files with the same imports reuse the native project while only
  // the root contents change.
  const hasMisses = plans.some((plan) => !plan.hit);
  const optionalArgumentContext =
    session && hasMisses
      ? session.prepareOptionalArguments.bind(session)
      : undefined;

  const useDiskCache =
    !cache && !session && !timing && isPersistentCheckCacheEnabled();

  // Parse all source files once to build the local import graph (for both
  // persistent per-file disk cache keys and shared probe auxiliary TS).
  const parsedByPath = new Map<string, Program>();
  const directImports = new Map<string, string[]>();
  const directLocalNonFunImports = new Map<string, string[]>();
  const importedTargets = new Set<string>();
  const fileHasAsDeclaration = new Set<string>();
  if (hasMisses && (plans.length > 1 || useDiskCache)) {
    const hasVirtual = (candidate: string) => virtualSources.has(candidate);
    for (const plan of plans) {
      let ast = parsedSources?.get(plan.sourcePath)?.ast;
      if (!ast) {
        try {
          ast = new Parser(
            new Lexer(plan.source, plan.file).tokenize(),
            plan.file,
            plan.source,
          ).parse();
        } catch (error) {
          if (!(error instanceof FunkScriptError)) throw error;
          continue;
        }
      }
      parsedByPath.set(plan.sourcePath, ast);
      const targets: string[] = [];
      const nonFunTargets: string[] = [];
      for (const item of ast.body) {
        if (item.kind === "AsDeclaration") {
          fileHasAsDeclaration.add(plan.sourcePath);
        }
        if (
          item.kind !== "ImportDeclaration" &&
          item.kind !== "ExportFromDeclaration"
        )
          continue;
        const firstPart = item.source.parts[0];
        if (
          item.source.parts.length !== 1 ||
          firstPart?.kind !== "StringRawPart"
        )
          continue;
        const specifier = firstPart.value;
        const resolved = resolveFunModule(
          plan.sourcePath,
          specifier,
          hasVirtual,
        );
        if (resolved) {
          targets.push(resolved);
          importedTargets.add(resolved);
        } else if (specifier.startsWith(".")) {
          nonFunTargets.push(
            path.resolve(path.dirname(plan.sourcePath), specifier),
          );
        }
      }
      directImports.set(plan.sourcePath, targets);
      directLocalNonFunImports.set(plan.sourcePath, nonFunTargets);
    }
  }

  // Tier 1 persistent per-file disk cache lookup.
  const sourceHashByPath = new Map<string, string>();
  const diskCacheMeta = new Map<
    string,
    { key: string; verifiers: readonly FileVerifier[] }
  >();
  const diskHits = new Map<string, CachedCompiledFile>();
  if (useDiskCache && hasMisses) {
    for (const [p, src] of virtualSources) {
      sourceHashByPath.set(p, sha256(src));
    }
    const envVerifiersByDir = new Map<string, readonly FileVerifier[]>();
    const getEnvVerifiers = (dir: string): readonly FileVerifier[] => {
      let cached = envVerifiersByDir.get(dir);
      if (!cached) {
        cached = collectEnvironmentVerifiers([dir]);
        envVerifiersByDir.set(dir, cached);
      }
      return cached;
    };
    const localTsExts = [
      "",
      ".ts",
      ".tsx",
      ".d.ts",
      ".js",
      ".mjs",
      ".cjs",
      ".json",
    ];
    for (const plan of plans) {
      if (plan.hit || !parsedByPath.has(plan.sourcePath)) continue;
      if (fileHasAsDeclaration.has(plan.sourcePath)) continue;
      const visited = new Set<string>([plan.sourcePath]);
      const queue = [...(directImports.get(plan.sourcePath) ?? [])];
      let hasAs = false;
      const localNonFun = new Set<string>(
        directLocalNonFunImports.get(plan.sourcePath) ?? [],
      );
      while (queue.length > 0) {
        const dep = queue.pop()!;
        if (visited.has(dep)) continue;
        visited.add(dep);
        if (fileHasAsDeclaration.has(dep)) hasAs = true;
        for (const nf of directLocalNonFunImports.get(dep) ?? []) {
          localNonFun.add(nf);
        }
        for (const nextDep of directImports.get(dep) ?? []) {
          if (!visited.has(nextDep)) queue.push(nextDep);
        }
      }
      if (hasAs) continue;
      const transitiveFunHashes: Array<readonly [string, string]> = [...visited]
        .filter((p) => p !== plan.sourcePath)
        .sort()
        .map((p) => [p, sourceHashByPath.get(p) ?? ""]);
      const cacheKey = computeCompiledFileCacheKey({
        sourcePath: plan.sourcePath,
        sourceHash:
          sourceHashByPath.get(plan.sourcePath) ?? sha256(plan.source),
        transitiveFunHashes,
        policy: plan.policy,
        compilerOptions: options?.compilerOptions,
        banShadowing: options?.banShadowing,
      });
      const hit = readCompiledFileCache(cacheKey);
      if (hit) {
        diskHits.set(plan.sourcePath, hit);
      } else {
        const seenVerifiers = new Set<string>();
        const verifiers: FileVerifier[] = [];
        const addVerifier = (targetPath: string) => {
          const resolved = path.resolve(targetPath);
          if (seenVerifiers.has(resolved)) return;
          seenVerifiers.add(resolved);
          verifiers.push(captureVerifier(resolved));
        };
        for (const v of getEnvVerifiers(path.dirname(plan.sourcePath))) {
          if (!seenVerifiers.has(v.path)) {
            seenVerifiers.add(v.path);
            verifiers.push(v);
          }
        }
        addVerifier(path.dirname(plan.sourcePath));
        for (const nf of localNonFun) {
          addVerifier(path.dirname(nf));
          const stem = nf.replace(/\.(?:jsx?|mjs|cjs)$/, "");
          for (const ext of localTsExts) {
            addVerifier(ext === "" ? nf : `${stem}${ext}`);
          }
        }
        diskCacheMeta.set(plan.sourcePath, { key: cacheKey, verifiers });
      }
    }
  }

  const missedIndices = plans
    .map((plan, index) =>
      plan.hit || diskHits.has(plan.sourcePath) ? -1 : index,
    )
    .filter((index) => index >= 0);

  // Only emit probe auxiliary TS for imported files if we actually have misses!
  let sharedAuxiliary = new Map<string, string>();
  const fileAuxCache = new Map<string, ReadonlyMap<string, string>>();
  const transitiveWeight = new Map<string, number>();
  if (missedIndices.length > 0 && plans.length > 1) {
    // Topological post-order so leaf dependencies resolve pipelines before importers.
    const orderedTargets: string[] = [];
    const visitedTargets = new Set<string>();
    const visitTarget = (target: string) => {
      if (visitedTargets.has(target)) return;
      visitedTargets.add(target);
      for (const dep of directImports.get(target) ?? []) {
        if (importedTargets.has(dep)) visitTarget(dep);
      }
      orderedTargets.push(target);
    };
    for (const target of importedTargets) visitTarget(target);

    const auxEntries: AuxiliaryModuleEntry[] = [];
    for (const target of orderedTargets) {
      const ast = parsedByPath.get(target);
      const virtualFile = funSourceToTypeScriptFile(target);
      if (ast && virtualFile) {
        auxEntries.push({ file: target, virtualFile, ast });
      }
    }
    const precompiledAux = new Map<string, string>();
    for (const [p, hit] of diskHits) {
      precompiledAux.set(p, hit.typescript);
    }
    sharedAuxiliary = buildProbeAuxiliaries(
      auxEntries,
      virtualSources,
      precompiledAux,
    );
    for (const idx of missedIndices) {
      const plan = plans[idx]!;
      if (!parsedByPath.has(plan.sourcePath)) continue;
      const visited = new Set<string>([plan.sourcePath]);
      const queue = [...(directImports.get(plan.sourcePath) ?? [])];
      const aux = new Map<string, string>();
      while (queue.length > 0) {
        const dep = queue.pop()!;
        if (visited.has(dep)) continue;
        visited.add(dep);
        const virtualFile = funSourceToTypeScriptFile(dep);
        const emitted = virtualFile
          ? sharedAuxiliary.get(virtualFile)
          : undefined;
        if (virtualFile && emitted !== undefined) aux.set(virtualFile, emitted);
        for (const nextDep of directImports.get(dep) ?? []) {
          if (!visited.has(nextDep)) queue.push(nextDep);
        }
      }
      fileAuxCache.set(plan.sourcePath, aux);
      transitiveWeight.set(
        plan.sourcePath,
        aux.size * 2500 + plan.source.length,
      );
    }
  }

  // Record all disk cache hits first (preserving order in final map below).
  const compiledResultsByIndex = new Map<
    number,
    | {
        readonly ok: true;
        readonly typescript: string;
        readonly mapString: string;
        readonly ast: Program;
        readonly checkedDecoderSkips: ReadonlyMap<
          string,
          import("../semantic/record-contracts.js").CheckedDecoderSkip
        >;
      }
    | { readonly ok: false; readonly diagnostic: TypeCheckDiagnostic }
  >();
  for (let i = 0; i < plans.length; i++) {
    const diskHit = diskHits.get(plans[i]!.sourcePath);
    if (diskHit) {
      compiledResultsByIndex.set(i, {
        ok: true,
        typescript: diskHit.typescript,
        mapString: diskHit.mapString,
        ast: diskHit.ast,
        checkedDecoderSkips: diskHit.checkedDecoderSkips,
      });
    }
  }

  const workerUrl = new URL("./check-worker.js", import.meta.url);
  const canUseWorkers =
    !cache &&
    !session &&
    !timing &&
    !isBunRuntime() &&
    process.env.FUNKSCRIPT_NO_WORKERS !== "1" &&
    missedIndices.length >= 6 &&
    import.meta.url.endsWith(".js") &&
    existsSync(fileURLToPath(workerUrl));

  if (canUseWorkers) {
    const cpuCount = os.cpus().length;
    const workerCount = Math.min(
      5,
      Math.max(2, Math.floor(cpuCount / 2)),
      Math.ceil(missedIndices.length / 4),
    );
    // Work-stealing queue ordered heaviest-first (transitive imports + size)
    // so long-running files start immediately and workers finish together.
    const taskQueue: CheckWorkerTask[] = [...missedIndices]
      .sort(
        (a, b) =>
          (transitiveWeight.get(plans[b]!.sourcePath) ??
            plans[b]!.source.length) -
          (transitiveWeight.get(plans[a]!.sourcePath) ??
            plans[a]!.source.length),
      )
      .map((planIdx) => {
        const plan = plans[planIdx]!;
        const cachedAux = fileAuxCache.get(plan.sourcePath);
        return {
          index: planIdx,
          file: plan.file,
          source: plan.source,
          sourcePath: plan.sourcePath,
          policy: plan.policy,
          ...(cachedAux ? { auxiliary: [...cachedAux] } : {}),
          highlightCode: options?.highlightCode,
        };
      });

    let nextTaskCursor = 0;
    const virtualEntries = [...virtualSources];
    const sharedAuxEntries = [...sharedAuxiliary];
    const workerInit: CheckWorkerInitData = {
      cwd,
      virtualSources: virtualEntries,
      sharedAuxiliary: sharedAuxEntries,
    };

    await Promise.all(
      Array.from(
        { length: workerCount },
        () =>
          new Promise<void>((resolve, reject) => {
            const worker = new Worker(workerUrl, {
              workerData: workerInit,
              execArgv: [],
            });
            let settled = false;
            const finish = (cb: () => void) => {
              if (settled) return;
              settled = true;
              void worker.terminate();
              cb();
            };
            const dispatchNext = () => {
              if (nextTaskCursor < taskQueue.length) {
                const msg: CheckWorkerMessageToWorker = {
                  type: "task",
                  task: taskQueue[nextTaskCursor++]!,
                };
                worker.postMessage(msg);
              } else {
                const msg: CheckWorkerMessageToWorker = { type: "shutdown" };
                worker.postMessage(msg);
              }
            };
            worker.on(
              "message",
              (msg: { ready?: true } | CheckWorkerResult) => {
                if ("ready" in msg && msg.ready) {
                  dispatchNext();
                  return;
                }
                const result = msg as CheckWorkerResult;
                dispatchNext();
                compiledResultsByIndex.set(result.index, result);
                if (result.ok) {
                  const meta = diskCacheMeta.get(
                    plans[result.index]!.sourcePath,
                  );
                  if (meta) {
                    writeCompiledFileCache(meta.key, meta.verifiers, {
                      typescript: result.typescript,
                      mapString: result.mapString,
                      ast: result.ast,
                      checkedDecoderSkips: result.checkedDecoderSkips,
                    });
                  }
                }
              },
            );
            worker.once("error", (err) => {
              finish(() => reject(err));
            });
            worker.once("exit", (code) => {
              if (!settled) {
                if (code === 0) finish(resolve);
                else
                  finish(() =>
                    reject(
                      new Error(
                        `Check worker exited unexpectedly with code ${code}`,
                      ),
                    ),
                  );
              }
            });
          }),
      ),
    );

    for (let i = 0; i < plans.length; i++) {
      const plan = plans[i]!;
      const outcome = compiledResultsByIndex.get(i);
      if (!outcome) continue;
      if (outcome.ok) {
        sources.set(toVirtualTsPath(plan.sourcePath), {
          funPath: plan.file,
          funSource: plan.source,
          tsCode: outcome.typescript,
          traceMap: new TraceMap(outcome.mapString),
          ast: outcome.ast,
          checkedDecoderSkips: outcome.checkedDecoderSkips,
        });
      } else {
        diagnostics.push(outcome.diagnostic);
      }
    }
  } else {
    await runWithProbeSessionAsync(async () => {
      for (let i = 0; i < plans.length; i++) {
        const { file, source, sourcePath, policy, dependencyKey, hit } =
          plans[i]!;
        const diskResult = compiledResultsByIndex.get(i);
        if (diskResult && diskResult.ok) {
          sources.set(toVirtualTsPath(sourcePath), {
            funPath: file,
            funSource: source,
            tsCode: diskResult.typescript,
            traceMap: new TraceMap(diskResult.mapString),
            ast: diskResult.ast,
            checkedDecoderSkips: diskResult.checkedDecoderSkips,
          });
          continue;
        }
        if (timing) {
          if (hit) timing.reusedCompilations++;
          else timing.compiledFiles++;
        }
        try {
          let compiled = hit?.compiled;
          if (!compiled) {
            const compileStart = timing ? performance.now() : 0;
            const cachedAux = fileAuxCache.get(sourcePath);
            try {
              compiled = await Effect.runPromise(
                compileString(source, file, {
                  ...policy,
                  sourcemap: true,
                  preserveFunImports: true,
                  sourcePath,
                  virtualSources,
                  ...(cachedAux
                    ? {
                        probeSources: {
                          virtualSources,
                          auxiliary: cachedAux,
                        },
                      }
                    : {}),
                  // The checker reports all depth violations with source spans after lowering.
                  maxMatchDepth: 0,
                  passTiming: timing,
                  optionalArgumentContext,
                }),
              );
            } finally {
              if (timing) timing.compileMs += performance.now() - compileStart;
            }
          }
          if (!compiled.map || !compiled.ast)
            throw new Error(`Missing compiler output for ${file}`);
          if (dependencyKey)
            next.set(sourcePath, hit ?? { source, dependencyKey, compiled });
          const mapString = compiled.map.toString();
          const checkedDecoderSkips = compiled.checkedDecoderSkips ?? new Map();
          const meta = diskCacheMeta.get(sourcePath);
          if (meta && !hit) {
            writeCompiledFileCache(meta.key, meta.verifiers, {
              typescript: compiled.typescript,
              mapString,
              ast: compiled.ast,
              checkedDecoderSkips,
            });
          }
          sources.set(toVirtualTsPath(sourcePath), {
            funPath: file,
            funSource: source,
            tsCode: compiled.typescript,
            traceMap: new TraceMap(mapString),
            ast: compiled.ast,
            checkedDecoderSkips,
          });
        } catch (error) {
          diagnostics.push(
            compileFailureDiagnostic(
              error,
              file,
              source,
              options?.highlightCode,
            ),
          );
        }
      }
    }, sharedAuxiliary);
  }
  if (cache) {
    cache.clear();
    for (const [file, entry] of next) cache.set(file, entry);
  }
  return { sources, virtualSources, diagnostics };
}
