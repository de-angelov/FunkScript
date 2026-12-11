import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import { fork, spawn } from "node:child_process";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import {
  type FunkScriptProjectConfig,
  isPathPolicyEnabled,
} from "../compiler/project-config.js";
import {
  COMMAND_PARSE_OPTIONS,
  parseCommandArgs,
  splitPassthroughArgs,
} from "./args.js";
import { buildRunBundle, isBunAvailable } from "./build-bun.js";
import { checkNoTsPaths } from "./io.js";
import { checkCliFiles } from "./typecheck.js";
import { commandCheckOptions } from "./check-policy.js";
import { hasNoTsPolicy, policyFlagsFromValues } from "./policy.js";

let projectPolicy: FunkScriptProjectConfig = {};
const checkNoTsPathsProxy = (
  targets: string[],
  effectOnly = false,
  ownedOutputs?: ReadonlyMap<string, string>,
  quiet = false,
) => checkNoTsPaths(targets, effectOnly, ownedOutputs, quiet, projectPolicy);

export const runCommand = (
  args: string[],
  initialProjectPolicy: FunkScriptProjectConfig = {},
) =>
  Effect.gen(function* () {
    projectPolicy = initialProjectPolicy;
    const { args: commandArgs, passthrough: programArgs } =
      splitPassthroughArgs(args);
    const { values, positionals } = parseCommandArgs(
      commandArgs,
      COMMAND_PARSE_OPTIONS.run,
    );
    const isFast = Boolean(values.fast);
    const noCheck = Boolean(values["no-check"]);
    const engine = values.engine;
    if (engine !== undefined && engine !== "esbuild" && engine !== "bun") {
      process.exitCode = 1;
      return yield* Console.error(
        `Unsupported run engine '${engine}'; supported engines: esbuild, bun.`,
      );
    }
    const filePath = positionals[0];
    if (!filePath) {
      process.exitCode = 1;
      return yield* Console.error(
        "Usage: funkscript run <file.fun|file.funx> [--no-check] [--no-ts]",
      );
    }
    const policyFlags = policyFlagsFromValues(values);

    if (
      hasNoTsPolicy(projectPolicy, policyFlags) &&
      !(yield* checkNoTsPathsProxy(
        [filePath],
        !(policyFlags.noTs || projectPolicy.noTs === true),
      ))
    )
      return;
    if (
      !noCheck &&
      !(yield* checkCliFiles(
        [filePath],
        commandCheckOptions(projectPolicy, policyFlags),
      ))
    )
      return;

    const isUnderBun =
      typeof Bun !== "undefined" ||
      (typeof process !== "undefined" && Boolean(process.versions?.bun));
    const useNativeBun =
      engine === "bun" || isFast || (engine !== "esbuild" && isUnderBun);

    // In-process native execution under Bun
    if (isUnderBun && useNativeBun) {
      yield* Effect.tryPromise({
        try: async () => {
          const { plugin } = await import("bun");
          const { funkscriptBunPlugin } = await import("../plugins/bun.js");
          plugin(
            funkscriptBunPlugin({
              noTs: policyFlags.noTs,
              noGlobalThis: policyFlags.noGlobalThis,
              barePipelines: policyFlags.barePipelines,
              noDeepDestructure:
                policyFlags.noDeepDestructure ||
                projectPolicy.noDeepDestructure === true,
              maxDestructureDepth: projectPolicy.maxDestructureDepth,
              allowEarlyReturns: isPathPolicyEnabled(
                projectPolicy.allowEarlyReturns,
                process.cwd(),
                filePath,
              ),
            }) as unknown as { name: string; setup: (build: unknown) => void },
          );
          const fullPath = path.resolve(filePath);
          const originalArgv = process.argv;
          process.argv = [process.argv[0], fullPath, ...programArgs];
          try {
            const mod = (await import(fullPath)) as { main?: unknown };
            if (mod && mod.main) {
              if (Effect.isEffect(mod.main)) {
                await Effect.runPromise(
                  mod.main as Effect.Effect<unknown, unknown, never>,
                );
              } else if (typeof mod.main === "function") {
                await (mod.main as () => unknown)();
              }
            }
          } finally {
            process.argv = originalArgv;
          }
        },
        catch: (error) =>
          error instanceof Error ? error : new Error(String(error)),
      });
      return;
    }

    // Direct Bun runner when invoked from Node with --fast or --engine bun
    if (useNativeBun && isBunAvailable()) {
      yield* Effect.callback<void, Error>((resume) => {
        const currentDir =
          typeof __dirname !== "undefined"
            ? __dirname
            : path.dirname(fileURLToPath(import.meta.url));
        const bunPluginPath = path.resolve(currentDir, "../plugins/bun.js");
        const bunPreloadPath = path.resolve(currentDir, "../bun-preload.js");
        const fullPath = path.resolve(filePath);
        const runnerScript = `
import { plugin } from "bun";
import { funkscriptBunPlugin } from ${JSON.stringify(bunPluginPath)};
import * as Effect from "effect/Effect";

plugin(funkscriptBunPlugin({
  noTs: ${policyFlags.noTs},
  noGlobalThis: ${policyFlags.noGlobalThis},
  barePipelines: ${policyFlags.barePipelines},
  noDeepDestructure: ${Boolean(policyFlags.noDeepDestructure || projectPolicy.noDeepDestructure === true)},
  maxDestructureDepth: ${typeof projectPolicy.maxDestructureDepth === "number" ? projectPolicy.maxDestructureDepth : "undefined"},
  allowEarlyReturns: ${Boolean(isPathPolicyEnabled(projectPolicy.allowEarlyReturns, process.cwd(), filePath))},
}));

process.argv = [process.argv[0], ${JSON.stringify(fullPath)}, ...${JSON.stringify(programArgs)}];
const mod = await import(${JSON.stringify(fullPath)});
if (mod && mod.main) {
  if (Effect.isEffect(mod.main)) {
    await Effect.runPromise(mod.main);
  } else if (typeof mod.main === "function") {
    await mod.main();
  }
}
`;
        const child = spawn(
          "bun",
          ["--preload", bunPreloadPath, "-e", runnerScript],
          {
            stdio: "inherit",
          },
        );
        child.on("exit", (code: number | null) => {
          if (code === 0) resume(Effect.void);
          else {
            process.exitCode = code ?? 1;
            resume(Effect.void);
          }
        });
        child.on("error", (err: Error) => resume(Effect.fail(err)));
      });
      return;
    }

    const cacheDir = path.resolve(".funkscript-cache");
    const ext = path.extname(filePath);
    const targetFile = path.join(
      cacheDir,
      `${path.basename(filePath, ext)}.mjs`,
    );
    yield* Effect.tryPromise({
      try: () =>
        buildRunBundle(filePath, targetFile, {
          noTs: policyFlags.noTs,
          noGlobalThis: policyFlags.noGlobalThis,
          barePipelines: policyFlags.barePipelines,
          noDeepDestructure:
            policyFlags.noDeepDestructure ||
            projectPolicy.noDeepDestructure === true,
          maxDestructureDepth: projectPolicy.maxDestructureDepth,
          allowEarlyReturns: isPathPolicyEnabled(
            projectPolicy.allowEarlyReturns,
            process.cwd(),
            filePath,
          ),
          engine: isFast ? "bun" : undefined,
        }),
      catch: (error) =>
        error instanceof Error ? error : new Error(String(error)),
    });

    yield* Effect.callback<void, Error>((resume) => {
      const child = fork(targetFile, programArgs, { stdio: "inherit" });
      child.on("exit", (code) => {
        if (code === 0) resume(Effect.void);
        else resume(Effect.fail(new Error(`Program exited with code ${code}`)));
      });
      child.on("error", (err) => resume(Effect.fail(err)));
    });
  });
