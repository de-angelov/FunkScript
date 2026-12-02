import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as fs from "node:fs/promises";
import {
  auditEscapeHatchesFiles,
  formatEscapeAudit,
  type EscapeAuditReport,
} from "../compiler/escape-audit.js";
import { formatQueryReport, queryFiles } from "../compiler/query.js";
import { toErrorMessage } from "../errors.js";
import { findFunFiles } from "./io.js";

const USAGE =
  "Usage: funkscript query [file.fun|file.funx...] [--symbol <name>] [--escapes] [--json]";

interface ParsedQueryArgs {
  files: string[];
  symbol?: string;
  escapes: boolean;
  json: boolean;
}

function parseQueryArgs(args: string[]): ParsedQueryArgs | string {
  const files: string[] = [];
  let symbol: string | undefined;
  let escapes = false;
  let json = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--json") {
      json = true;
    } else if (arg === "--escapes") {
      escapes = true;
    } else if (arg === "--symbol") {
      const value = args[i + 1];
      if (!value || value.startsWith("-")) {
        return "Option '--symbol' requires a value.";
      }
      symbol = value;
      i++;
    } else if (arg.startsWith("--symbol=")) {
      const value = arg.slice("--symbol=".length);
      if (!value) {
        return "Option '--symbol' requires a value.";
      }
      symbol = value;
    } else if (arg.startsWith("-")) {
      return `Unknown option '${arg}' for 'query'. ${USAGE}`;
    } else {
      files.push(arg);
    }
  }

  return { files, symbol, escapes, json };
}

function filterEscapeReportBySymbol(
  report: EscapeAuditReport,
  symbol: string,
): EscapeAuditReport {
  const counts = {
    rawTs: 0,
    jsInterop: 0,
    wildcardMatch: 0,
    typedHole: 0,
    total: 0,
  };
  const files = report.files.map((fileReport) => {
    const findings = fileReport.findings.filter(
      (f) => f.declaration === symbol,
    );
    const fileCounts = {
      rawTs: 0,
      jsInterop: 0,
      wildcardMatch: 0,
      typedHole: 0,
      total: findings.length,
    };
    for (const finding of findings) {
      switch (finding.kind) {
        case "raw-ts":
          fileCounts.rawTs += 1;
          counts.rawTs += 1;
          break;
        case "js-interop":
          fileCounts.jsInterop += 1;
          counts.jsInterop += 1;
          break;
        case "wildcard-match":
          fileCounts.wildcardMatch += 1;
          counts.wildcardMatch += 1;
          break;
        case "typed-hole":
          fileCounts.typedHole += 1;
          counts.typedHole += 1;
          break;
      }
    }
    counts.total += fileCounts.total;
    return {
      file: fileReport.file,
      counts: fileCounts,
      findings,
    };
  });

  return {
    schemaVersion: 1,
    counts,
    files,
  };
}

function resolveQueryTargets(
  rawTargets: string[],
): Effect.Effect<string[], Error> {
  return Effect.gen(function* () {
    if (rawTargets.length === 0) {
      const hasSrc = yield* Effect.promise(() =>
        fs
          .stat("src")
          .then((stat) => stat.isDirectory())
          .catch(() => false),
      );
      const searchDir = hasSrc ? "src" : ".";
      return yield* Effect.tryPromise({
        try: () => findFunFiles(searchDir),
        catch: (error: unknown) =>
          new Error(
            `Failed to scan files in '${searchDir}': ${toErrorMessage(error)}`,
          ),
      });
    }

    const resolved: string[] = [];
    for (const target of rawTargets) {
      const stat = yield* Effect.tryPromise({
        try: () => fs.stat(target),
        catch: (error: unknown) =>
          new Error(
            `File or directory '${target}' not found: ${toErrorMessage(error)}`,
          ),
      });
      if (stat.isDirectory()) {
        const nested = yield* Effect.tryPromise({
          try: () => findFunFiles(target),
          catch: (error: unknown) =>
            new Error(
              `Failed to scan files in '${target}': ${toErrorMessage(error)}`,
            ),
        });
        resolved.push(...nested);
      } else {
        resolved.push(target);
      }
    }
    return resolved;
  });
}

export const queryCommand = (args: string[]): Effect.Effect<void, Error> =>
  Effect.gen(function* () {
    const parsed = parseQueryArgs(args);
    if (typeof parsed === "string") {
      process.exitCode = 1;
      yield* Console.error(parsed);
      return;
    }

    const filesToQuery = yield* resolveQueryTargets(parsed.files);
    if (filesToQuery.length === 0) {
      yield* Console.error(USAGE);
      return;
    }

    if (parsed.escapes) {
      const rawReport = yield* auditEscapeHatchesFiles(filesToQuery);
      const report = parsed.symbol
        ? filterEscapeReportBySymbol(rawReport, parsed.symbol)
        : rawReport;
      yield* Console.log(formatEscapeAudit(report, { json: parsed.json }));
      return;
    }

    const report = yield* queryFiles(
      filesToQuery,
      parsed.symbol ? { symbol: parsed.symbol } : undefined,
    );
    yield* Console.log(formatQueryReport(report, { json: parsed.json }));
  });
