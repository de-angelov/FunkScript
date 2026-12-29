import * as Effect from "effect/Effect";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { toErrorMessage } from "../errors.js";

export function readFile(filePath: string, cwd?: string) {
  return Effect.tryPromise({
    try: () =>
      fs.readFile(
        cwd && !path.isAbsolute(filePath)
          ? path.resolve(cwd, filePath)
          : filePath,
        "utf-8",
      ),
    catch: (error: unknown) =>
      new Error(`Failed to read file '${filePath}': ${toErrorMessage(error)}`),
  });
}

/** Keep caller-provided names as diagnostic keys even with a custom project root. */
export function readSourceFiles(files: readonly string[], cwd?: string) {
  return Effect.gen(function* () {
    const sources: Record<string, string> = {};
    for (const file of files) sources[file] = yield* readFile(file, cwd);
    return sources;
  });
}
