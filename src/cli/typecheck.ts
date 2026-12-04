import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import { typeCheckFiles } from "../compiler/check.js";
import { collectFunSourceGraph } from "../compiler/modules/source-graph.js";

/** Include local FunkScript modules in the checker's virtual TypeScript program. */
export const collectCliFiles = (
  entryFiles: string[],
  options?: { cwd?: string },
) =>
  Effect.try({
    try: () =>
      collectFunSourceGraph(entryFiles, {
        cwd: options?.cwd,
        strict: true,
      }).map((entry) => entry.file),
    catch: (error) =>
      error instanceof Error ? error : new Error(String(error)),
  });

export const checkCliFiles = (
  entryFiles: string[],
  options?: {
    cwd?: string;
    noTs?: boolean;
    noGlobalThis?: boolean;
    barePipelines?: boolean;
    noDeepDestructure?: boolean;
    maxDestructureDepth?: number;
    effectOnly?: string[];
    noTsPaths?: string[];
    noGlobalThisPaths?: string[];
    barePipelinesPaths?: string[];
    noDeepDestructurePaths?: string[];
    allowHoles?: boolean;
    allowHolesPaths?: string[];
    allowEarlyReturns?: boolean;
    allowEarlyReturnsPaths?: string[];
  },
) =>
  Effect.gen(function* () {
    const files = yield* collectCliFiles(entryFiles, options);
    const result = yield* typeCheckFiles(files, {
      cwd: options?.cwd,
      noTs: options?.noTs,
      noGlobalThis: options?.noGlobalThis,
      barePipelines: options?.barePipelines,
      noDeepDestructure: options?.noDeepDestructure,
      maxDestructureDepth: options?.maxDestructureDepth,
      effectOnly: options?.effectOnly,
      allowHoles: options?.allowHoles,
      allowHolesPaths: options?.allowHolesPaths,
      allowEarlyReturns: options?.allowEarlyReturns,
      allowEarlyReturnsPaths: options?.allowEarlyReturnsPaths,
      noTsPaths: options?.noTsPaths,
      noGlobalThisPaths: options?.noGlobalThisPaths,
      barePipelinesPaths: options?.barePipelinesPaths,
      noDeepDestructurePaths: options?.noDeepDestructurePaths,
    });
    if (!result.success) {
      process.exitCode = 1;
      yield* Console.error(result.formattedOutput);
    }
    return result.success;
  });
