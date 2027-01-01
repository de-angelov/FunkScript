import { readBaseline, underTarget } from "./git-baseline.js";
import { isFunSourceFile } from "../compiler/modules/source-files.js";
import { compareProject, withChanges } from "./compare-project.js";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import { existsSync } from "node:fs";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import { typeCheckFiles, type TypeCheckDiagnostic } from "../compiler/check.js";
import {
  attachRepairHints,
  diagnosticFields,
} from "../compiler/diagnostics-json.js";
import { FunkScriptError, toErrorMessage } from "../errors.js";
import {
  isPathPolicyEnabled,
  loadFormatConfigForFile,
  type FunkScriptProjectConfig,
} from "../compiler/project-config.js";
import { format } from "../formatter/index.js";
import { auditIdiomaticFunkScript } from "../tooling/idiomatic.js";
import { COMMAND_PARSE_OPTIONS, parseCommandArgs } from "./args.js";
import { checkNoTsPaths, scanFunFiles } from "./io.js";
import { collectCliFiles } from "./typecheck.js";
import { commandCheckOptions } from "./check-policy.js";
import { watchCheck } from "./check-watch.js";
import { hasNoTsPolicy, policyFlagsFromValues } from "./policy.js";

let projectPolicy: FunkScriptProjectConfig = {};
const checkNoTsPathsProxy = (
  targets: string[],
  effectOnly = false,
  ownedOutputs?: ReadonlyMap<string, string>,
  quiet = false,
) => checkNoTsPaths(targets, effectOnly, ownedOutputs, quiet, projectPolicy);

export const checkCommand = (
  args: string[],
  initialProjectPolicy: FunkScriptProjectConfig = {},
) =>
  Effect.gen(function* () {
    projectPolicy = initialProjectPolicy;
    const { values, positionals: rawFileArgs } = parseCommandArgs(
      args,
      COMMAND_PARSE_OPTIONS.check,
    );
    const isIdiomatic = Boolean(values.idiomatic);
    const jsonOutput = Boolean(values.json);
    const sarifOutput = Boolean(values.sarif);
    const warningsAsErrors = Boolean(values["warnings-as-errors"]);
    const isFix = Boolean(values.fix);
    const isWatch = Boolean(values.watch);
    const policyFlags = policyFlagsFromValues(values);
    if (jsonOutput && sarifOutput) {
      process.exitCode = 1;
      return yield* Console.error(
        "Choose one diagnostic format: --json or --sarif.",
      );
    }
    if (isWatch) {
      if (values.against !== undefined) {
        process.exitCode = 1;
        return yield* Console.error("Cannot combine --watch with --against.");
      }
      if (sarifOutput) {
        process.exitCode = 1;
        return yield* Console.error("Cannot combine --watch with --sarif.");
      }
      if (isFix) {
        process.exitCode = 1;
        return yield* Console.error("Cannot combine --watch with --fix.");
      }
      const controller = new AbortController();
      let auditFailed = false;
      const stop = () => controller.abort();
      process.once("SIGINT", stop);
      process.once("SIGTERM", stop);
      try {
        yield* Effect.tryPromise({
          try: () =>
            watchCheck(
              {
                targets: rawFileArgs,
                flags: policyFlags,
                idiomatic: isIdiomatic,
                json: jsonOutput,
                warningsAsErrors,
                audit: async (targets, policy) => {
                  projectPolicy = policy;
                  const active = targets.filter((target) => existsSync(target));
                  if (!active.length || !hasNoTsPolicy(policy, policyFlags))
                    return true;
                  const valid = await Effect.runPromise(
                    checkNoTsPathsProxy(
                      active,
                      !(policyFlags.noTs || policy.noTs === true),
                      undefined,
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
        process.off("SIGINT", stop);
        process.off("SIGTERM", stop);
      }
      return;
    }

    if (values.against === "")
      return yield* Effect.fail(new Error("--against requires a Git ref"));
    if (values["accept-change"] !== undefined && !values.against)
      return yield* Effect.fail(
        new Error("--accept-change requires --against"),
      );
    const baseline =
      values.against === undefined
        ? undefined
        : yield* Effect.try({
            try: () => readBaseline(values.against!),
            catch: (error) =>
              new Error("Cannot read Git baseline: " + toErrorMessage(error)),
          });
    const oldFiles = new Set<string>();
    function includeBaseline(target: string) {
      if (!baseline) return;
      const relative = path.relative(process.cwd(), path.resolve(target));
      if (
        relative === ".." ||
        relative.startsWith(".." + path.sep) ||
        path.isAbsolute(relative)
      )
        throw new Error("--against targets must be inside the project");
      for (const file of baseline.keys())
        if (isFunSourceFile(file) && underTarget(file, target))
          oldFiles.add(file);
    }
    let filesToCheck: string[] = [];
    if (rawFileArgs.length === 0) {
      const hasSrc = yield* Effect.promise(() =>
        fs.stat("src").then(
          (s) => s.isDirectory(),
          () => false,
        ),
      );
      const searchDir =
        hasSrc ||
        (baseline &&
          [...baseline.keys()].some(
            (file) => isFunSourceFile(file) && underTarget(file, "src"),
          ))
          ? "src"
          : ".";
      includeBaseline(searchDir);
      if (
        hasNoTsPolicy(projectPolicy, policyFlags) &&
        !(yield* checkNoTsPathsProxy(
          [searchDir],
          !(policyFlags.noTs || projectPolicy.noTs === true),
        ))
      )
        return;
      filesToCheck = yield* scanFunFiles(searchDir);
      if (filesToCheck.length === 0 && !oldFiles.size) {
        return yield* Console.error(
          "Usage: funkscript check [file.fun|file.funx...] [--idiomatic] [--no-ts]",
        );
      }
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
        includeBaseline(target);
        const stat = yield* Effect.tryPromise({
          try: () =>
            fs.stat(target).catch((error: NodeJS.ErrnoException) => {
              if (
                error.code === "ENOENT" &&
                [...oldFiles].some((file) => underTarget(file, target))
              )
                return null;
              throw error;
            }),
          catch: (error: unknown) =>
            new Error(
              `File or directory '${target}' not found: ${toErrorMessage(error)}`,
            ),
        });
        if (!stat) continue;
        if (stat.isDirectory()) {
          const nested = yield* scanFunFiles(target);
          filesToCheck.push(...nested);
        } else {
          filesToCheck.push(target);
        }
      }
    }

    if (isFix) {
      let fixedCount = 0;
      for (const target of filesToCheck) {
        try {
          const original = yield* Effect.tryPromise({
            try: () => fs.readFile(target, "utf-8"),
            catch: () => "",
          });
          if (!original) continue;

          const formatConfig = loadFormatConfigForFile(path.resolve(target));
          const requireBarePipelines =
            policyFlags.barePipelines ||
            isPathPolicyEnabled(
              projectPolicy.barePipelines,
              process.cwd(),
              target,
            );
          const formatted = format(original, {
            ...formatConfig,
            ...(requireBarePipelines ? { pipelineStyle: "bare" } : {}),
            filename: path.resolve(target),
          });
          if (formatted !== original) {
            yield* Effect.tryPromise({
              try: () => fs.writeFile(target, formatted, "utf-8"),
              catch: (err: unknown) =>
                new Error(`Failed writing '${target}': ${toErrorMessage(err)}`),
            });
            fixedCount++;
            if (!jsonOutput && !sarifOutput) {
              yield* Console.log(`✓ Fixed ${target}`);
            }
          }
        } catch (error) {
          /* Skip unfixable files */
          if (!(error instanceof FunkScriptError)) throw error;
        }
      }
      if (fixedCount > 0 && !jsonOutput && !sarifOutput) {
        yield* Console.log(
          `✓ Fixed formatting and style in ${fixedCount} file${fixedCount === 1 ? "" : "s"}.`,
        );
      }
    }

    let idiomaticPassed = true;
    const idiomaticDiagnostics: Array<{
      file: string;
      line: number;
      column: number;
      message: string;
    }> = [];
    if (isIdiomatic) {
      const idiomaticSources = yield* Effect.promise(() =>
        Promise.all(
          filesToCheck.map((target) =>
            fs.readFile(target, "utf-8").catch(() => ""),
          ),
        ),
      );
      for (let i = 0; i < filesToCheck.length; i++) {
        const target = filesToCheck[i]!;
        const source = idiomaticSources[i] ?? "";
        const audit = auditIdiomaticFunkScript(source, target);
        if (!audit.success) {
          idiomaticPassed = false;
          for (const d of audit.diagnostics) {
            idiomaticDiagnostics.push({
              file: d.file,
              line: d.line,
              column: d.column,
              message: d.message,
            });
            if (!jsonOutput && !sarifOutput)
              yield* Console.error(
                `${d.file}:${d.line}:${d.column} - error: ${d.message}`,
              );
          }
        }
      }
    }

    const allFiles = yield* collectCliFiles(filesToCheck);
    const checked =
      filesToCheck.length === 0
        ? {
            success: true,
            diagnostics: [],
            errorCount: 0,
            warningCount: 0,
            formattedOutput: "",
          }
        : yield* typeCheckFiles(
            allFiles,
            commandCheckOptions(projectPolicy, policyFlags),
          );
    const comparison =
      baseline && checked.success
        ? yield* Effect.tryPromise({
            try: () =>
              compareProject(
                baseline,
                [...oldFiles],
                filesToCheck,
                projectPolicy.ruleSettings,
                values["accept-change"],
              ),
            catch: (error) =>
              new Error("Baseline comparison failed: " + toErrorMessage(error)),
          })
        : undefined;
    const result = comparison
      ? withChanges(checked, comparison.changes)
      : checked;
    const success =
      result.success &&
      idiomaticPassed &&
      !(warningsAsErrors && result.warningCount > 0);
    if (warningsAsErrors && result.warningCount > 0) process.exitCode = 1;
    const diagnostics = (
      result.diagnostics as (TypeCheckDiagnostic & { code?: string | number })[]
    )
      .map((d) => ({ ...diagnosticFields(d), ...comparison?.changes.get(d) }))
      .concat(
        idiomaticDiagnostics.map((diagnostic) => ({
          ...diagnostic,
          severity: "error",
          code: "FS_IDIOMATIC",
          explanation: undefined,
          help: undefined,
          endLine: undefined,
          endColumn: undefined,
        })),
      );
    if (jsonOutput) {
      if (!success) process.exitCode = 1;
      const sourcesByFile = new Map<string, string>();
      for (const diagnostic of diagnostics) {
        if (!diagnostic.file || sourcesByFile.has(diagnostic.file)) continue;
        // Removed exports can refer to files that no longer exist.
        if (diagnostic.changeId) continue;
        const content = yield* Effect.promise(() =>
          fs.readFile(diagnostic.file, "utf-8").catch(() => ""),
        );
        if (content) sourcesByFile.set(diagnostic.file, content);
      }
      const enrichedDiagnostics = diagnostics.map((diagnostic) =>
        attachRepairHints(diagnostic, sourcesByFile.get(diagnostic.file)),
      );
      yield* Console.log(
        JSON.stringify({
          success,
          errorCount: result.errorCount + idiomaticDiagnostics.length,
          warningCount: result.warningCount,
          diagnostics: enrichedDiagnostics,
          ...(baseline
            ? {
                comparison: {
                  against: values.against,
                  completed: !!comparison,
                  accepted: comparison?.acceptedIds ?? [],
                },
              }
            : {}),
        }),
      );
    } else if (sarifOutput) {
      if (!success) process.exitCode = 1;
      const rules = [
        ...new Map(
          diagnostics.map((diagnostic) => [
            diagnostic.code ?? "FS_DIAGNOSTIC",
            {
              id: diagnostic.code ?? "FS_DIAGNOSTIC",
              shortDescription: { text: diagnostic.message.slice(0, 120) },
              ...(diagnostic.explanation
                ? { fullDescription: { text: diagnostic.explanation } }
                : {}),
              ...(diagnostic.help ? { help: { text: diagnostic.help } } : {}),
            },
          ]),
        ).values(),
      ];
      const results = diagnostics.map((diagnostic) => ({
        ruleId: diagnostic.code ?? "FS_DIAGNOSTIC",
        level:
          diagnostic.severity === "error"
            ? "error"
            : diagnostic.severity === "warning"
              ? "warning"
              : "note",
        message: { text: diagnostic.message },
        locations: [
          {
            physicalLocation: {
              artifactLocation: {
                uri: pathToFileURL(path.resolve(diagnostic.file)).href,
              },
              region: {
                startLine: diagnostic.line,
                startColumn: diagnostic.column,
                ...(diagnostic.endLine ? { endLine: diagnostic.endLine } : {}),
                ...(diagnostic.endColumn
                  ? { endColumn: diagnostic.endColumn }
                  : {}),
              },
            },
          },
        ],
        ...(diagnostic.explanation || diagnostic.help
          ? {
              properties: {
                explanation: diagnostic.explanation,
                help: diagnostic.help,
              },
            }
          : {}),
      }));
      process.stdout.write(
        `${JSON.stringify({ $schema: "https://json.schemastore.org/sarif-2.1.0.json", version: "2.1.0", runs: [{ tool: { driver: { name: "FunkScript", rules } }, results }] }, null, 2)}\n`,
      );
    } else if (!success) {
      process.exitCode = 1;
      if (!result.success || (warningsAsErrors && result.warningCount > 0)) {
        yield* Console.error(result.formattedOutput);
      }
    } else {
      if (result.warningCount) yield* Console.warn(result.formattedOutput);
      if (filesToCheck.length === 1) {
        yield* Console.log(
          `✓ ${filesToCheck[0]} checked successfully (${result.errorCount} errors, ${result.warningCount} warnings)`,
        );
      } else {
        yield* Console.log(
          `✓ Checked ${filesToCheck.length} files successfully (${result.errorCount} errors, ${result.warningCount} warnings)`,
        );
      }
    }
  });
