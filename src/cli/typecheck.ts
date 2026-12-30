import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import { typeCheckFiles, type CheckOptions } from "../compiler/check.js";
import { collectFunSourceGraph } from "../compiler/modules/source-graph.js";

/** Include local FunkScript modules in the checker's virtual TypeScript program. */
export const collectCliFiles = (
  entryFiles: string[],
  options?: { cwd?: string | undefined },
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

export const checkCliFiles = (entryFiles: string[], options?: CheckOptions) =>
  Effect.gen(function* () {
    const files = yield* collectCliFiles(entryFiles, options);
    const result = yield* typeCheckFiles(files, options);
    if (!result.success) {
      process.exitCode = 1;
      yield* Console.error(result.formattedOutput);
    }
    return result.success;
  });
