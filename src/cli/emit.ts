import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { compileString } from "../compiler.js";
import { toErrorMessage } from "../errors.js";
import type { FunScriptProjectConfig } from "../compiler/project-config.js";
import { checkNoTsPaths, readFile, writeFile } from "./io.js";
import { hasNoTsPolicy, resolveCliPolicyOptions } from "./policy.js";

export const emitCommand = (
  args: string[],
  projectPolicy: FunScriptProjectConfig = {},
) =>
  Effect.gen(function* () {
    const isSourcemap = args.includes("--sourcemap");
    const isBin = args.includes("--bin");
    const outIndex = args.indexOf("--out");
    const outPath = outIndex !== -1 ? args[outIndex + 1] : undefined;
    const fileArgs = args.filter((a, idx) => {
      if (
        a === "--sourcemap" ||
        a === "--no-ts" ||
        a === "--no-global-this" ||
        a === "--bare-pipelines" ||
        a === "--no-deep-destructure" ||
        a === "--bin"
      )
        return false;
      if (a === "--out" || (outIndex !== -1 && idx === outIndex + 1))
        return false;
      return true;
    });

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
      hasNoTsPolicy(projectPolicy, args) &&
      !(yield* checkNoTsPaths(
        [filePath],
        !(args.includes("--no-ts") || projectPolicy.noTs === true),
        undefined,
        false,
        projectPolicy,
      ))
    )
      return;
    const source = yield* readFile(filePath);
    const result = yield* compileString(source, filePath, {
      sourcemap: isSourcemap,
      ...resolveCliPolicyOptions(projectPolicy, args, process.cwd(), filePath),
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
