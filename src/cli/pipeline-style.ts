import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { TypeScriptCompilationContext } from "../compiler/typescript-context.js";
import { toErrorMessage } from "../errors.js";
import { convertPipelineStyle } from "../tooling/pipeline-style.js";
import { COMMAND_PARSE_OPTIONS, parseCommandArgs } from "./args.js";
import { findFunFiles, readFile, writeFile } from "./io.js";

export const pipelineStyleCommand = (args: string[]) =>
  Effect.gen(function* () {
    const { positionals } = parseCommandArgs(
      args,
      COMMAND_PARSE_OPTIONS["pipeline-style"],
    );
    const style = positionals[0];
    const targets = positionals.slice(1);
    if ((style !== "bare" && style !== "qualified") || !targets.length) {
      process.exitCode = 1;
      return yield* Console.error(
        "Usage: funkscript pipeline-style <bare|qualified> <file or directory...>",
      );
    }
    for (const target of targets) {
      const stat = yield* Effect.tryPromise({
        try: () => fs.stat(target),
        catch: (error: unknown) => new Error(toErrorMessage(error)),
      });
      const files = stat.isDirectory()
        ? yield* Effect.tryPromise({
            try: () => findFunFiles(target),
            catch: (error: unknown) => new Error(toErrorMessage(error)),
          })
        : [target];
      for (const file of files) {
        try {
          const source = yield* readFile(file);
          const result = convertPipelineStyle(
            source,
            path.resolve(file),
            style,
            {
              compilationContext: new TypeScriptCompilationContext(
                path.resolve(file),
              ),
            },
          );
          if (result.changed) yield* writeFile(file, result.text);
          yield* Console.log(
            `${file}: ${result.changed} converted, ${result.skipped} skipped`,
          );
          for (const skipped of result.skippedStages) {
            const before = source.slice(0, skipped.start);
            const line = before.split("\n").length;
            const column = skipped.start - before.lastIndexOf("\n");
            yield* Console.log(
              `  ${line}:${column} ${skipped.stage.replace(/\s+/gu, " ")} — ${skipped.reason}`,
            );
          }
        } catch (error: unknown) {
          process.exitCode = 1;
          yield* Console.error(`${file}: ${toErrorMessage(error)}`);
        }
      }
    }
  });
