import { TraceMap } from "@jridgewell/trace-mapping";
import * as Effect from "effect/Effect";
import * as path from "node:path";
import { compileString } from "../compiler.js";
import type { Program } from "../ast/types.js";
import type {
  CheckOptions,
  CheckSourceTiming,
  TypeCheckDiagnostic,
} from "./check.js";
import { compileFailureDiagnostic } from "./compile-diagnostic.js";
import { incrementalDependencyKeys } from "./incremental-dependencies.js";
import { isEffectOnlyFile, isPathPolicyEnabled } from "./project-config.js";

interface CheckSource {
  funPath: string;
  funSource: string;
  tsCode: string;
  traceMap: TraceMap;
  ast: Program;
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
    const policy = {
      noTs:
        !!options?.noTs ||
        isPathPolicyEnabled(options?.noTsPaths, cwd, sourcePath),
      noGlobalThis:
        !!options?.noGlobalThis ||
        isPathPolicyEnabled(options?.noGlobalThisPaths, cwd, sourcePath),
      barePipelines:
        !!options?.barePipelines ||
        isPathPolicyEnabled(options?.barePipelinesPaths, cwd, sourcePath),
      noDeepDestructure:
        !!options?.noDeepDestructure ||
        isPathPolicyEnabled(options?.noDeepDestructurePaths, cwd, sourcePath),
      maxDestructureDepth: options?.maxDestructureDepth,
      allowHoles:
        !!options?.allowHoles ||
        isPathPolicyEnabled(options?.allowHolesPaths, cwd, sourcePath),
      allowEarlyReturns:
        !!options?.allowEarlyReturns ||
        isPathPolicyEnabled(options?.allowEarlyReturnsPaths, cwd, sourcePath),
      effectOnly: isEffectOnlyFile(
        { effectOnly: options?.effectOnly },
        cwd,
        sourcePath,
      ),
      effectOnlyDirectories: options?.effectOnly,
    };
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
  const optionalArgumentContext =
    session && plans.some((plan) => !plan.hit)
      ? session.prepareOptionalArguments.bind(session)
      : undefined;
  for (const {
    file,
    source,
    sourcePath,
    policy,
    dependencyKey,
    hit,
  } of plans) {
    if (timing) {
      if (hit) timing.reusedCompilations++;
      else timing.compiledFiles++;
    }
    try {
      let compiled = hit?.compiled;
      if (!compiled) {
        const compileStart = timing ? performance.now() : 0;
        try {
          compiled = await Effect.runPromise(
            compileString(source, file, {
              ...policy,
              sourcemap: true,
              preserveFunImports: true,
              sourcePath,
              virtualSources,
              policyRoot: cwd,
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
      sources.set(sourcePath + (file.endsWith(".funx") ? ".tsx" : ".ts"), {
        funPath: file,
        funSource: source,
        tsCode: compiled.typescript,
        traceMap: new TraceMap(compiled.map.toString()),
        ast: compiled.ast,
      });
    } catch (error) {
      diagnostics.push(
        compileFailureDiagnostic(error, file, source, options?.highlightCode),
      );
    }
  }
  if (cache) {
    cache.clear();
    for (const [file, entry] of next) cache.set(file, entry);
  }
  return { sources, virtualSources, diagnostics };
}
