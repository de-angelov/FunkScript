import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { compileString } from "../compiler.js";
import { toErrorMessage } from "../errors.js";
import type { FunkScriptProjectConfig } from "../compiler/project-config.js";
import { COMMAND_PARSE_OPTIONS, parseCommandArgs } from "./args.js";
import { checkNoTsPaths, readFile, writeFile } from "./io.js";
import {
  hasNoTsPolicy,
  policyFlagsFromValues,
  resolveCliPolicyOptions,
} from "./policy.js";

export const emitCommand = (
  args: string[],
  projectPolicy: FunkScriptProjectConfig = {},
) =>
  Effect.gen(function* () {
    const { values, positionals: fileArgs } = parseCommandArgs(
      args,
      COMMAND_PARSE_OPTIONS.emit,
    );
    const isSourcemap = Boolean(values.sourcemap);
    const isBin = Boolean(values.bin);
    const outPath = values.out;
    const policyFlags = policyFlagsFromValues(values);

    const filePath = fileArgs[0];
    if (!filePath) {
      process.exitCode = 1;
      return yield* Console.error(
        "Usage: funkscript emit <file.fun|file.funx> [--out <file.ts|file.tsx>] [--sourcemap] [--no-ts] [--bin]",
      );
    }
    if (isSourcemap && !outPath) {
      process.exitCode = 1;
      return yield* Console.error(
        "funkscript emit --sourcemap requires --out <file.ts|file.tsx>.",
      );
    }

    if (
      hasNoTsPolicy(projectPolicy, policyFlags) &&
      !(yield* checkNoTsPaths(
        [filePath],
        !(policyFlags.noTs || projectPolicy.noTs === true),
        undefined,
        false,
        projectPolicy,
      ))
    )
      return;
    const source = yield* readFile(filePath);
    const result = yield* compileString(source, filePath, {
      sourcemap: isSourcemap,
      ...resolveCliPolicyOptions(
        projectPolicy,
        policyFlags,
        process.cwd(),
        filePath,
      ),
      outputFile: outPath ? path.basename(outPath) : undefined,
    });

    let tsCode = result.typescript;
    const isExecutable = isBin || source.startsWith("#!");
    if (isBin && !tsCode.startsWith("#!")) {
      tsCode = `#!/usr/bin/env bun\n${tsCode}`;
    }
    if (outPath) {
      if (isSourcemap && result.map) {
        const mapFileName = `${path.basename(outPath)}.map`;
        const mapPath = `${outPath}.map`;
        tsCode += `\n//# sourceMappingURL=${mapFileName}\n`;
        yield* writeFile(mapPath, result.map.toString());
        yield* Console.log(`✓ Emitted ${mapPath}`);
      }
      yield* writeFile(outPath, tsCode);
      if (isExecutable) {
        yield* Effect.tryPromise({
          try: () => fs.chmod(outPath, 0o755),
          catch: (error: unknown) =>
            new Error(
              `Failed to set executable permissions on '${outPath}': ${toErrorMessage(error)}`,
            ),
        });
      }
      yield* Console.log(`✓ Emitted ${outPath}`);
    } else {
      yield* Console.log(tsCode);
    }
  });
