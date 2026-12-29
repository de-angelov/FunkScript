import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as path from "node:path";
import { compileString } from "../compiler.js";
import type { FunkScriptProjectConfig } from "../compiler/project-config.js";
import { COMMAND_PARSE_OPTIONS, parseCommandArgs } from "./args.js";
import { checkNoTsPaths, readFile, writeCompiledOutput } from "./io.js";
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

    yield* writeCompiledOutput({
      outPath,
      source,
      typescript: result.typescript,
      map: result.map,
      sourcemap: isSourcemap,
      bin: isBin,
      verb: "Emitted",
    });
  });
