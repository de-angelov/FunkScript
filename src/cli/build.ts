import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import { existsSync } from "node:fs";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { uniq } from "es-toolkit";
import { compileString } from "../compiler.js";
import { toErrorMessage } from "../errors.js";
import { sourceOutputCollision } from "../compiler/modules/output-collisions.js";
import { planBuildOutputs } from "../compiler/modules/output-plan.js";
import type { FunkScriptProjectConfig } from "../compiler/project-config.js";
import { COMMAND_PARSE_OPTIONS, parseCommandArgs } from "./args.js";
import { buildBunExecutable } from "./build-bun.js";
import { watchBuild } from "./build-watch.js";
import { checkNoTsPaths, findFunFiles, readFile, writeFile } from "./io.js";
import { checkCliFiles, collectCliFiles } from "./typecheck.js";
import { commandCheckOptions } from "./check-policy.js";
import {
  hasNoTsPolicy,
  policyFlagsFromValues,
  resolveCliPolicyOptions,
} from "./policy.js";

let projectPolicy: FunkScriptProjectConfig = {};
const checkNoTsPathsProxy = (
  targets: string[],
  effectOnly = false,
  ownedOutputs?: ReadonlyMap<string, string>,
  quiet = false,
) => checkNoTsPaths(targets, effectOnly, ownedOutputs, quiet, projectPolicy);

export const buildCommand = (
  args: string[],
  initialProjectPolicy: FunkScriptProjectConfig = {},
) =>
  Effect.gen(function* () {
    projectPolicy = initialProjectPolicy;
    const { values, positionals: rawFileArgs } = parseCommandArgs(
      args,
      COMMAND_PARSE_OPTIONS.build,
    );
    const isSourcemap = Boolean(values.sourcemap);
    const isBin = Boolean(values.bin);
    const outPath = values.out;
    const outDir = values.outDir;
    const target = values.target;
    const rawEngine = values.engine;
    if (
      rawEngine !== undefined &&
      rawEngine !== "esbuild" &&
      rawEngine !== "bun"
    ) {
      process.exitCode = 1;
      return yield* Console.error(
        `Unsupported build engine '${rawEngine}'; supported engines: esbuild, bun.`,
      );
    }
    const engine = rawEngine;
    const isFast = Boolean(values.fast);
    const isWatch = Boolean(values.watch);
    const noCheck = Boolean(values["no-check"]);
    const policyFlags = policyFlagsFromValues(values);
    if (target !== undefined && target !== "bun") {
      process.exitCode = 1;
      return yield* Console.error(
        `Unsupported build target '${target}'; supported target: bun.`,
      );
    }
    const bunTarget = target === "bun";
    // `build` defaults to a project output directory. `--out` remains the
    // explicit single-file escape hatch for callers that need another layout.
    const buildOutDir = outDir ?? (outPath ? undefined : "dist");

    let filesToBuild: string[] = [];
    let sourceRoots: string[] = [];

    if (!isWatch) {
      if (rawFileArgs.length === 0) {
        const hasSrc = yield* Effect.tryPromise({
          try: async () => {
            const s = await fs.stat("src");
            return s.isDirectory();
          },
          catch: () => false,
        });
        const searchDir = hasSrc ? "src" : ".";
        sourceRoots = [path.resolve(searchDir)];
        if (
          hasNoTsPolicy(projectPolicy, policyFlags) &&
          !(yield* checkNoTsPathsProxy(
            [searchDir],
            !(policyFlags.noTs || projectPolicy.noTs === true),
          ))
        )
          return;
        filesToBuild = yield* Effect.tryPromise({
          try: () => findFunFiles(searchDir),
          catch: (error: unknown) =>
            new Error(
              `Failed to scan files in '${searchDir}': ${toErrorMessage(error)}`,
            ),
        });
      } else {
        if (
          hasNoTsPolicy(projectPolicy, policyFlags) &&
          !(yield* checkNoTsPathsProxy(
            rawFileArgs,
            !(policyFlags.noTs || projectPolicy.noTs === true),
          ))
        )
          return;
        for (const target of rawFileArgs) {
          const absoluteTarget = path.resolve(target);
          const stat = yield* Effect.tryPromise({
            try: () => fs.stat(target),
            catch: (error: unknown) =>
              new Error(
                `File or directory '${target}' not found: ${toErrorMessage(error)}`,
              ),
          });
          if (stat.isDirectory()) {
            sourceRoots.push(absoluteTarget);
            const nested = yield* Effect.tryPromise({
              try: () => findFunFiles(target),
              catch: (error: unknown) =>
                new Error(
                  `Failed to scan files in '${target}': ${toErrorMessage(error)}`,
                ),
            });
            filesToBuild.push(...nested);
          } else {
            const parts = absoluteTarget.split(path.sep);
            const srcIndex = parts.lastIndexOf("src");
            sourceRoots.push(
              srcIndex > 0
                ? parts.slice(0, srcIndex + 1).join(path.sep)
                : path.dirname(absoluteTarget),
            );
            filesToBuild.push(target);
          }
        }
      }
    }

    if (isWatch) {
      if (bunTarget) {
        process.exitCode = 1;
        return yield* Console.error(
          "Watch mode does not support --target bun.",
        );
      }
      if (isSourcemap || isBin || noCheck) {
        process.exitCode = 1;
        return yield* Console.error(
          "Watch mode does not yet support --sourcemap, --bin, or --no-check.",
        );
      }
      const controller = new AbortController();
      const ownedOutputs = new Map<string, string>();
      let auditFailed = false;
      const stop = () => controller.abort();
      process.once("SIGINT", stop);
      process.once("SIGTERM", stop);
      try {
        yield* Effect.tryPromise({
          try: () =>
            watchBuild(
              {
                targets: rawFileArgs,
                out: outPath,
                outDir: outDir ?? (outPath ? undefined : "dist"),
                flags: policyFlags,
                onOutput: (file, content) => ownedOutputs.set(file, content),
                audit: async (targets, policy) => {
                  projectPolicy = policy;
                  const active = targets.filter((target) => existsSync(target));
                  if (!active.length || !hasNoTsPolicy(policy, policyFlags))
                    return true;
                  const valid = await Effect.runPromise(
                    checkNoTsPathsProxy(
                      active,
                      !(policyFlags.noTs || policy.noTs === true),
                      ownedOutputs,
                      auditFailed,
                    ),
                  );
                  auditFailed = !valid;
                  return valid;
                },
              },
              controller.signal,
            ),
          catch: (error) =>
            error instanceof Error ? error : new Error(String(error)),
        });
      } finally {
        process.removeListener("SIGINT", stop);
        process.removeListener("SIGTERM", stop);
      }
      return;
    }

    if (filesToBuild.length === 0) {
      return yield* Console.log("No .fun or .funx files found to build");
    }

    if (bunTarget) {
      const entryFiles = uniq(filesToBuild.map((file) => path.resolve(file)));
      if (entryFiles.length !== 1) {
        process.exitCode = 1;
        return yield* Console.error(
          "--target bun requires exactly one entry file; pass its path explicitly.",
        );
      }
      const entryFile = entryFiles[0];
      const entryRoot = sourceRoots[0] ?? path.dirname(entryFile);
      const relativeEntry = path
        .relative(entryRoot, entryFile)
        .replace(/\.funx?$/, ".js");
      const targetOut =
        outPath ??
        path.join(
          buildOutDir ?? "dist",
          relativeEntry ||
            `${path.basename(entryFile).replace(/\.funx?$/, "")}.js`,
        );
      if (
        !noCheck &&
        !(yield* checkCliFiles(
          [entryFile],
          commandCheckOptions(projectPolicy, policyFlags),
        ))
      )
        return;
      yield* Effect.tryPromise({
        try: () =>
          buildBunExecutable(entryFile, targetOut, {
            sourcemap: isSourcemap,
            noTs: policyFlags.noTs,
            noGlobalThis: policyFlags.noGlobalThis,
            barePipelines: policyFlags.barePipelines,
            noDeepDestructure:
              policyFlags.noDeepDestructure ||
              projectPolicy.noDeepDestructure === true,
            maxDestructureDepth: projectPolicy.maxDestructureDepth,
            allowEarlyReturns: projectPolicy.allowEarlyReturns === true,
            engine: isFast ? "bun" : engine,
          }),
        catch: (error) =>
          error instanceof Error ? error : new Error(String(error)),
      });
      yield* Console.log(`✓ Built executable ${targetOut}`);
      return;
    }

    const entryFiles = uniq(filesToBuild.map((file) => path.resolve(file)));
    filesToBuild = uniq(yield* collectCliFiles(entryFiles));
    const sources = new Map<string, string>();
    for (const file of filesToBuild) sources.set(file, yield* readFile(file));
    const collision = sourceOutputCollision(sources);
    if (collision) {
      process.exitCode = 1;
      return yield* Console.error(collision);
    }
    if (outPath && filesToBuild.length > 1) {
      process.exitCode = 1;
      return yield* Console.error(
        "--out requires a single file with no local FunkScript imports; use --outDir to build a module graph.",
      );
    }

    let plannedOutputs: Map<string, string>;
    try {
      plannedOutputs = planBuildOutputs(filesToBuild, sourceRoots, {
        cwd: process.cwd(),
        out: outPath,
        outDir: buildOutDir,
      });
    } catch (error) {
      process.exitCode = 1;
      return yield* Console.error(toErrorMessage(error));
    }

    if (
      !noCheck &&
      !(yield* checkCliFiles(
        filesToBuild,
        commandCheckOptions(projectPolicy, policyFlags),
      ))
    )
      return;

    for (const filePath of filesToBuild) {
      const source = yield* readFile(filePath);

      const targetOut = plannedOutputs.get(filePath)!;

      const result = yield* compileString(source, filePath, {
        sourcemap: isSourcemap,
        ...resolveCliPolicyOptions(
          projectPolicy,
          policyFlags,
          process.cwd(),
          filePath,
        ),
        outputFile: path.basename(targetOut),
      });

      let tsCode = result.typescript;
      const isExecutable = isBin || source.startsWith("#!");
      if (isBin && !tsCode.startsWith("#!")) {
        tsCode = `#!/usr/bin/env bun\n${tsCode}`;
      }
      if (isSourcemap && result.map) {
        const mapFileName = `${path.basename(targetOut)}.map`;
        const mapPath = `${targetOut}.map`;
        tsCode += `\n//# sourceMappingURL=${mapFileName}\n`;
        yield* writeFile(mapPath, result.map.toString());
        yield* Console.log(`✓ Built ${mapPath}`);
      }

      yield* writeFile(targetOut, tsCode);
      if (isExecutable) {
        yield* Effect.tryPromise({
          try: () => fs.chmod(targetOut, 0o755),
          catch: (error: unknown) =>
            new Error(
              `Failed to set executable permissions on '${targetOut}': ${toErrorMessage(error)}`,
            ),
        });
      }
      yield* Console.log(`✓ Built ${targetOut}`);
    }
  });
