import { TraceMap } from "@jridgewell/trace-mapping";
import * as Effect from "effect/Effect";
import * as path from "node:path";
import { compileString } from "../compiler.js";
import type { Program } from "../ast/types.js";
import type { CheckOptions, TypeCheckDiagnostic } from "./check.js";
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

/** Lower the complete FunkScript snapshot for either TypeScript backend. */
export async function prepareCheckSources(
  inputs: Readonly<Record<string, string>>,
  cwd: string,
  options?: Omit<CheckOptions, "compilerOptions">,
  legacyCompilerOptions?: CheckOptions["compilerOptions"],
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
  const dependencies = cache && incrementalDependencyKeys(virtualSources, cwd);
  const sources = new Map<string, CheckSource>();
  const diagnostics: TypeCheckDiagnostic[] = [];
  for (const [file, source] of Object.entries(inputs)) {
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
      graphKey && JSON.stringify([graphKey, policy, legacyCompilerOptions]);
    const existing = previous?.get(sourcePath);
    const hit =
      dependencyKey &&
      existing?.dependencyKey === dependencyKey &&
      existing.source === source &&
      existing.compiled.map &&
      existing.compiled.ast
        ? existing
        : undefined;
    try {
      const compiled =
        hit?.compiled ??
        (await Effect.runPromise(
          compileString(source, file, {
            ...policy,
            sourcemap: true,
            preserveFunImports: true,
            sourcePath,
            virtualSources,
            policyRoot: cwd,
          }),
        ));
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
