import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import * as path from "node:path";
import * as Effect from "effect/Effect";
import {
  formatDiagnostics,
  type TypeCheckResult,
  type TypeCheckDiagnostic,
} from "../compiler/check.js";
import { auditEscapeHatches } from "../compiler/escape-audit.js";
import { collectFunSourceGraph } from "../compiler/modules/source-graph.js";
import { isFunSourceFile } from "../compiler/modules/source-files.js";
import { queryVirtualFiles, type QueriedSymbol } from "../compiler/query.js";
import {
  resolveRuleSettings,
  type ComparisonRule,
  type RuleSettings,
} from "../compiler/rule-settings.js";
import { AUTHORING_RULES } from "../compiler/rules/authoring-report.js";

interface Change {
  changeId: string;
  symbol: string;
  before: string | null;
  after: string | null;
}
type Location = { line: number; column: number };

async function contracts(targets: string[], sources?: Map<string, string>) {
  const graph = collectFunSourceGraph(targets, {
    sources,
    strict: true,
    virtualOnly: !!sources,
  });
  const files = Object.fromEntries(
    graph.map(({ file, source }) => [file, source]),
  );
  const report = await Effect.runPromise(
    queryVirtualFiles(files, {
      includeModuleExports: true,
      auxiliaryTypeScript:
        sources &&
        new Map([...sources].filter(([file]) => !isFunSourceFile(file))),
    }),
  );
  return new Map(
    report.files.map(({ file, symbols }) => [
      file,
      new Map(symbols.filter((s) => s.exported).map((s) => [s.name, s])),
    ]),
  );
}

function escapes(source: string, file: string) {
  return auditEscapeHatches(source, file, true).findings.filter(
    (f) => f.kind === "raw-ts" || f.kind === "js-interop",
  );
}
function escapeKey(f: ReturnType<typeof escapes>[number]) {
  return JSON.stringify([
    f.kind,
    f.declaration,
    f.snippet.replaceAll("\r\n", "\n"),
  ]);
}

export async function compareProject(
  baseline: Map<string, string>,
  oldFiles: string[],
  currentFiles: string[],
  settings?: RuleSettings,
  accept?: string,
) {
  const rules = resolveRuleSettings(settings);
  const changes = new Map<TypeCheckDiagnostic, Change>();
  const accepted = new Set(accept === undefined ? [] : accept.split(","));
  const acceptedIds: string[] = [];
  const current = new Set(currentFiles.map((f) => path.resolve(f)));
  const previous = new Set(oldFiles);
  function add(
    rule: ComparisonRule,
    file: string,
    location: Location,
    symbol: string,
    before: string | null,
    after: string | null,
    identity?: string,
  ) {
    const category = rules[rule].severity;
    if (category === "off") return;
    const meta = AUTHORING_RULES[rule];
    const changeId = createHash("sha256")
      .update(JSON.stringify([rule, file, symbol, before, after, identity]))
      .digest("hex")
      .slice(0, 20);
    if (accepted.delete(changeId)) {
      acceptedIds.push(changeId);
      return;
    }
    const message = `${meta.summary} ${symbol} (${before ?? "absent"} → ${after ?? "absent"})`;
    const { line, column } = location;
    const diagnostic: TypeCheckDiagnostic = {
      file,
      line,
      column,
      category,
      diagnosticCode: meta.code,
      message,
      explanation: meta.explanation,
      suggestedAction: meta.suggestedAction,
      formatted: `${file}:${line}:${column} - ${category} ${meta.code} ${message} [${changeId}]\n${meta.suggestedAction}`,
    };
    changes.set(diagnostic, { changeId, symbol, before, after });
  }
  if (
    rules.preservePublicApi.severity !== "off" ||
    rules.preserveErrorChannels.severity !== "off"
  ) {
    const before = await contracts([...previous], baseline);
    const after = await contracts([...current].filter((f) => previous.has(f)));
    for (const absolute of previous) {
      const file = path.relative(process.cwd(), absolute);
      for (const old of before.get(absolute)?.values() ?? []) {
        const next = after.get(absolute)?.get(old.name);
        const loc = next ?? { line: 1, column: 1 };
        if (!next || old.kind !== next.kind || old.type !== next.type) {
          const signature = (s: QueriedSymbol) => s.kind + " " + s.type;
          add(
            "preservePublicApi",
            file,
            loc,
            old.name,
            signature(old),
            next ? signature(next) : null,
          );
        }
        if (next && old.effect?.error !== next.effect?.error) {
          add(
            "preserveErrorChannels",
            file,
            loc,
            old.name,
            old.effect?.error ?? null,
            next.effect?.error ?? null,
          );
        }
      }
    }
  }
  if (rules.noNewEscapes.severity !== "off") {
    for (const absolute of current) {
      const file = path.relative(process.cwd(), absolute);
      const old = baseline.get(absolute) ?? "";
      const source = await readFile(absolute, "utf8");
      if (old === source) continue;
      const counts = new Map<string, number>();
      for (const f of escapes(old, file)) {
        const key = escapeKey(f);
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      for (const f of escapes(source, file)) {
        const key = escapeKey(f);
        const remaining = counts.get(key) ?? 0;
        counts.set(key, remaining - 1);
        if (remaining <= 0)
          add(
            "noNewEscapes",
            file,
            f,
            f.declaration ?? "<module>",
            null,
            f.kind,
            key + ":" + remaining,
          );
      }
    }
  }
  if (accepted.size)
    throw new Error(
      "Unmatched --accept-change ID. Rerun check --against without acknowledgements.",
    );
  return { changes, acceptedIds };
}

export function withChanges(
  result: TypeCheckResult,
  changes: Map<TypeCheckDiagnostic, Change>,
): TypeCheckResult {
  const diagnostics = [...result.diagnostics, ...changes.keys()];
  const errorCount = diagnostics.filter((d) => d.category === "error").length;
  const warningCount = diagnostics.filter(
    (d) => d.category === "warning",
  ).length;
  return {
    diagnostics,
    errorCount,
    warningCount,
    success: result.success && !errorCount,
    formattedOutput: formatDiagnostics(diagnostics),
  };
}
