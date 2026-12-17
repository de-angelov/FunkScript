#!/usr/bin/env node

import "../bun-compat.js";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import {
  loadProjectConfig,
  type FunkScriptProjectConfig,
} from "../compiler/project-config.js";
import { startLspServer } from "../lsp/index.js";
import { FUNKSCRIPT_VERSION } from "../version.js";
import {
  COMMAND_PARSE_OPTIONS,
  hasHelpFlag,
  hasWatchFlag,
  parseCommandArgs,
  parseHelpTarget,
} from "./args.js";
import { buildCommand } from "./build.js";
import { checkCommand } from "./check.js";
import { cleanCommand } from "./clean.js";
import { renderCliHelp, validateCliArgs } from "./commands.js";
import { docCommand } from "./doc.js";
import { doctorCommand } from "./doctor.js";
import { emitCommand } from "./emit.js";
import { explainCommand } from "./explain.js";
import { fmtCommand } from "./fmt.js";
import { queryCommand } from "./query.js";
import { initProject } from "./init.js";
import { toErrorMessage } from "../errors.js";
import { findFunFiles } from "./io.js";
import { pipelineStyleCommand } from "./pipeline-style.js";
import { applyProjectPolicyFlags } from "./policy.js";
import { startRepl } from "./repl.js";
import { runCommand } from "./run.js";
import { testCommand } from "./test.js";
import { typegenCommand } from "./typegen.js";
import { runTsc } from "./tsc.js";
import { checkCliFiles } from "./typecheck.js";

const bunRuntime =
  typeof Bun !== "undefined" ||
  Boolean((process.versions as { bun?: string }).bun);
if (bunRuntime && !process.env.FUNKSCRIPT_BUN_PRELOADED) {
  const script = fileURLToPath(import.meta.url);
  const preload = path.resolve(path.dirname(script), "../bun-preload.js");
  const result = spawnSync(
    process.execPath,
    ["--preload", preload, script, ...process.argv.slice(2)],
    {
      stdio: "inherit",
      env: { ...process.env, FUNKSCRIPT_BUN_PRELOADED: "1" },
    },
  );
  process.exit(result.status ?? 1);
}

let projectPolicy: FunkScriptProjectConfig = {};

const lspCommand = (_args: string[]) =>
  Effect.callback<void, Error>(() => {
    const server = startLspServer({
      reader: process.stdin,
      writer: process.stdout,
    });
    server.onExit((code) => setImmediate(() => process.exit(code)));
  });

const replCommand = (_args: string[]) =>
  Effect.callback<void, Error>((resume) => {
    const server = startRepl();
    server.on("exit", () => {
      resume(Effect.void);
    });
  });

const initCommand = (args: string[]) =>
  Effect.gen(function* () {
    const { values, positionals } = parseCommandArgs(
      args,
      COMMAND_PARSE_OPTIONS.init,
    );
    const targetDir = positionals[0] ?? ".";

    yield* initProject(targetDir, {
      template: values.template,
      force: Boolean(values.force),
    });
  });

const helpCommand = Console.log(renderCliHelp(FUNKSCRIPT_VERSION));

const program = Effect.gen(function* () {
  const argv = process.argv.slice(2);
  const command = argv[0];
  let commandArgs = argv.slice(1);
  if (command === "help") {
    const helpTarget = parseHelpTarget(commandArgs);
    return yield* Console.log(renderCliHelp(FUNKSCRIPT_VERSION, helpTarget));
  }
  if (command && hasHelpFlag(commandArgs)) {
    return yield* Console.log(renderCliHelp(FUNKSCRIPT_VERSION, command));
  }
  if (
    command &&
    !["help", "-h", "--help", "--version", "-v"].includes(command)
  ) {
    const validationError = validateCliArgs(command, commandArgs);
    if (validationError) {
      process.exitCode = 1;
      return yield* Console.error(validationError);
    }
  }
  if (command && ["check", "build", "emit", "run", "tsc"].includes(command)) {
    projectPolicy = yield* Effect.try({
      try: () => loadProjectConfig(process.cwd()),
      catch: (error) =>
        error instanceof Error ? error : new Error(String(error)),
    });
    if (
      command !== "tsc" &&
      !(command === "build" && hasWatchFlag(commandArgs))
    ) {
      commandArgs = applyProjectPolicyFlags(commandArgs, projectPolicy);
    }
  }

  switch (command) {
    case "build":
      return yield* buildCommand(commandArgs, projectPolicy);
    case "run":
      return yield* runCommand(commandArgs, projectPolicy);
    case "test":
      return yield* testCommand(commandArgs);
    case "init":
    case "new":
      return yield* initCommand(commandArgs);
    case "repl":
      return yield* replCommand(commandArgs);
    case "emit":
      return yield* emitCommand(commandArgs, projectPolicy);
    case "check":
      return yield* checkCommand(commandArgs, projectPolicy);
    case "tsc": {
      const hasSourcePolicy =
        projectPolicy.noTs === true ||
        (Array.isArray(projectPolicy.noTs) && projectPolicy.noTs.length > 0) ||
        projectPolicy.noGlobalThis === true ||
        (Array.isArray(projectPolicy.noGlobalThis) &&
          projectPolicy.noGlobalThis.length > 0) ||
        projectPolicy.barePipelines === true ||
        (Array.isArray(projectPolicy.barePipelines) &&
          projectPolicy.barePipelines.length > 0) ||
        projectPolicy.noDeepDestructure === true ||
        (Array.isArray(projectPolicy.noDeepDestructure) &&
          projectPolicy.noDeepDestructure.length > 0) ||
        projectPolicy.maxDestructureDepth !== undefined ||
        !!projectPolicy.effectOnly?.length;
      if (hasSourcePolicy) {
        const hasSrc = yield* Effect.tryPromise({
          try: async () => (await fs.stat("src")).isDirectory(),
          catch: () => false,
        });
        const sourceRoot = hasSrc ? "src" : ".";
        const files = yield* Effect.tryPromise({
          try: () => findFunFiles(sourceRoot),
          catch: (error: unknown) =>
            new Error(
              `Failed to scan files in '${sourceRoot}': ${toErrorMessage(error)}`,
            ),
        });
        if (
          files.length &&
          !(yield* checkCliFiles(files, {
            noTs: projectPolicy.noTs === true,
            noGlobalThis: projectPolicy.noGlobalThis === true,
            barePipelines: projectPolicy.barePipelines === true,
            noDeepDestructure: projectPolicy.noDeepDestructure === true,
            maxDestructureDepth: projectPolicy.maxDestructureDepth,
            effectOnly: projectPolicy.effectOnly,
            noTsPaths: Array.isArray(projectPolicy.noTs)
              ? projectPolicy.noTs
              : undefined,
            noGlobalThisPaths: Array.isArray(projectPolicy.noGlobalThis)
              ? projectPolicy.noGlobalThis
              : undefined,
            barePipelinesPaths: Array.isArray(projectPolicy.barePipelines)
              ? projectPolicy.barePipelines
              : undefined,
            noDeepDestructurePaths: Array.isArray(
              projectPolicy.noDeepDestructure,
            )
              ? projectPolicy.noDeepDestructure
              : undefined,
          }))
        )
          return;
      }
      const code = yield* Effect.tryPromise({
        try: () => runTsc(commandArgs),
        catch: (error) =>
          error instanceof Error ? error : new Error(String(error)),
      });
      process.exitCode = code;
      return;
    }
    case "typegen":
      return yield* typegenCommand(commandArgs);
    case "lsp":
      return yield* lspCommand(commandArgs);
    case "pipeline-style":
      return yield* pipelineStyleCommand(commandArgs);
    case "fmt":
      return yield* fmtCommand(commandArgs);
    case "doctor":
      return yield* doctorCommand(commandArgs);
    case "explain":
      return yield* explainCommand(commandArgs);
    case "query":
      return yield* queryCommand(commandArgs);
    case "doc":
      return yield* docCommand(commandArgs);
    case "clean":
      return yield* cleanCommand(commandArgs);
    case "version":
    case "-v":
    case "--version":
      return yield* Console.log(`funkscript ${FUNKSCRIPT_VERSION}`);
    case "help":
    case "-h":
    case "--help":
    default:
      return yield* helpCommand;
  }
}).pipe(
  Effect.catch((err: unknown) => {
    process.exitCode = 1;
    return Console.error(`\x1b[31merror\x1b[0m: ${toErrorMessage(err)}`);
  }),
);

// Execute Effect program
void Effect.runPromise(program);
