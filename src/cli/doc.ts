import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as fs from "node:fs/promises";
import { generateDocs } from "../tooling/doc.js";
import { toErrorMessage } from "../errors.js";
import { COMMAND_PARSE_OPTIONS, parseCommandArgs } from "./args.js";
import { findFunFiles } from "./io.js";

export const docCommand = (args: string[]) =>
  Effect.gen(function* () {
    const { values, positionals } = parseCommandArgs(
      args,
      COMMAND_PARSE_OPTIONS.doc,
    );
    const outDir = values.outDir ?? "docs/api";
    const rawFormat = values.format;
    if (
      rawFormat !== undefined &&
      rawFormat !== "html" &&
      rawFormat !== "markdown" &&
      rawFormat !== "json"
    ) {
      process.exitCode = 1;
      return yield* Console.error(
        `error: Unsupported format '${rawFormat}'. Expected 'html', 'markdown', or 'json'.`,
      );
    }
    const format: "html" | "markdown" | "json" = values.json
      ? "json"
      : (rawFormat ?? "html");
    const open = Boolean(values.open);
    const targets = [...positionals];

    if (targets.length === 0) {
      const hasSrc = yield* Effect.tryPromise({
        try: async () => (await fs.stat("src")).isDirectory(),
        catch: () => false,
      });
      targets.push(hasSrc ? "src" : ".");
    }

    const files: string[] = [];
    for (const target of targets) {
      const stat = yield* Effect.tryPromise({
        try: () => fs.stat(target),
        catch: (err: unknown) =>
          new Error(`Target '${target}' not found: ${toErrorMessage(err)}`),
      });
      if (stat.isDirectory()) {
        const found = yield* Effect.tryPromise({
          try: () => findFunFiles(target),
          catch: (err: unknown) =>
            new Error(`Failed scanning '${target}': ${toErrorMessage(err)}`),
        });
        files.push(...found);
      } else {
        files.push(target);
      }
    }

    if (files.length === 0) {
      process.exitCode = 1;
      return yield* Console.error(
        "error: No FunkScript source files (.fun, .funx) found.",
      );
    }

    const res = yield* Effect.tryPromise({
      try: () => generateDocs(files, { outDir, format, open }),
      catch: (err: unknown) =>
        new Error(`Failed generating documentation: ${toErrorMessage(err)}`),
    });

    yield* Console.log(
      `Generated documentation for ${res.project.modules.length} modules (${format}): ${res.mainFile}`,
    );
  });
