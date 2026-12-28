import { AUTHORING_RULES } from "../compiler/rules/authoring-report.js";
import {
  RULE_NAMES,
  isComparisonRule,
  resolveRuleSettings,
} from "../compiler/rule-settings.js";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as path from "node:path";
import {
  effectiveProjectConfig,
  loadProjectConfig,
  type FunkScriptProjectConfig,
} from "../compiler/project-config.js";
import {
  fileCompileOptions,
  projectCheckOptions,
} from "../compiler/project-policy.js";
import {
  EFFECT_RETURN_BIND_ACTION,
  EFFECT_RETURN_BIND_MESSAGE,
} from "../compiler/rules/control-flow.js";
import { SHADOWING_ACTION } from "../compiler/rules/shadowing.js";
import { COMMAND_PARSE_OPTIONS, parseCommandArgs } from "./args.js";

function fileConfig(
  project: FunkScriptProjectConfig,
  root: string,
  file: string,
) {
  const relative = path.relative(root, path.resolve(root, file));
  if (
    !relative ||
    relative === ".." ||
    relative.startsWith(".." + path.sep) ||
    path.isAbsolute(relative)
  )
    throw new Error("--file must name a file within the project root");
  const { effectOnly, ...resolved } = fileCompileOptions(
    projectCheckOptions(project),
    root,
    file,
  );
  const config = effectiveProjectConfig({
    ...project,
    ...resolved,
  });
  return {
    ...config,
    rules: {
      ...config.rules,
      maxDestructureDepth: resolved.maxDestructureDepth ?? null,
    },
    boundaries: { ...config.boundaries, effectOnly },
    effectOnlyDirectories: project.effectOnly ?? [],
  };
}

/** Describe enforced constraints for the selected file. Do not invent model-only policies. */
export function authoringRules(
  project: FunkScriptProjectConfig,
  root: string,
  file: string,
) {
  const config = fileConfig(project, root, file);
  const { rules, boundaries } = config;
  const active: Array<{
    id: string;
    reason: string;
    action: string;
    diagnosticCode: string;
    severity: "warning" | "error";
  }> = [];
  const comparison: typeof active = [];
  function add(
    id: string,
    reason: string,
    action: string,
    diagnosticCode = "FS_POLICY",
    severity: "warning" | "error" = "error",
  ) {
    active.push({ id, reason, action, diagnosticCode, severity });
  }
  if (rules.maxMatchDepth)
    add(
      "rules.maxMatchDepth",
      `At most ${rules.maxMatchDepth} match levels per function. Arm bodies increase depth.`,
      "Use a guard, a tuple match or a separate helper function.",
      "FS_NESTED_MATCH",
    );
  if (rules.maxDestructureDepth)
    add(
      "rules.maxDestructureDepth",
      `Destructuring is limited to ${rules.maxDestructureDepth} levels.`,
      "Split deep patterns into separate local bindings.",
    );
  if (!rules.allowEarlyReturns)
    add(
      "rules.allowEarlyReturns",
      "Early returns are disabled.",
      "Return a match expression instead of an early when clause.",
    );
  if (!rules.allowEffectReturnBind)
    add(
      "rules.allowEffectReturnBind",
      EFFECT_RETURN_BIND_MESSAGE,
      EFFECT_RETURN_BIND_ACTION,
    );
  if (rules.banShadowing)
    add(
      "rules.banShadowing",
      "Inner bindings may not shadow an outer binding.",
      SHADOWING_ACTION,
    );
  if (!rules.allowHoles)
    add(
      "rules.allowHoles",
      "Typed holes are disabled.",
      "Replace ??? with a complete expression before checking.",
      "FS_TYPED_HOLE",
    );
  if (rules.barePipelines)
    add(
      "rules.barePipelines",
      "Redundant companion prefixes are forbidden.",
      "Use bare pipeline stages where the receiver determines the companion.",
    );
  if (boundaries.noTs)
    add(
      "boundaries.noTs",
      "Raw TypeScript and AssemblyScript escapes are disabled.",
      "Use native FunkScript expressions or a permitted module.",
    );
  if (boundaries.noGlobalThis)
    add(
      "boundaries.noGlobalThis",
      "Direct globalThis access is disabled.",
      "Pass dependencies explicitly.",
    );
  if (boundaries.effectOnly)
    add(
      "boundaries.effectOnly",
      "This file is inside an Effect-only directory.",
      "Use Effect APIs and local FunkScript imports within effectOnlyDirectories. Avoid JS interop, raw escapes and ambient side effects.",
    );
  const settings = resolveRuleSettings(project.ruleSettings);
  for (const name of RULE_NAMES) {
    const setting = settings[name];
    if (setting.severity === "off") continue;
    const meta = AUTHORING_RULES[name];
    const limit = "limit" in setting ? " Maximum " + setting.limit + "." : "";
    if (isComparisonRule(name)) {
      comparison.push({
        id: "rules." + name,
        reason: meta.explanation,
        action: meta.suggestedAction,
        diagnosticCode: meta.code,
        severity: setting.severity,
      });
      continue;
    }
    add(
      "rules." + name,
      meta.explanation + limit,
      meta.suggestedAction,
      meta.code,
      setting.severity,
    );
  }
  // Recommendations are review prompts, never extra compiler errors.
  const suggestions = [
    {
      id: "preserve-contract",
      action:
        "Compare exported types and Effect error channels before and after the edit.",
      inspect: ["funkscript", "query", "--json", "--", file],
    },
    {
      id: "review-escapes",
      action:
        "Review newly introduced holes, catch-all arms and interop escapes.",
      inspect: ["funkscript", "query", "--escapes", "--json", "--", file],
    },
    {
      id: "cover-branches",
      action:
        "Test a normal input and a failing or boundary input. Check that fallback branches preserve the intended behavior.",
    },
  ];
  return {
    schemaVersion: 1,
    file,
    config,
    active,
    comparison,
    suggestions,
    verify: ["funkscript", "check", "--json", "--", file],
  };
}

export const configCommand = (args: string[]) =>
  Effect.gen(function* () {
    const { values, positionals } = parseCommandArgs(
      args,
      COMMAND_PARSE_OPTIONS.config,
    );
    const output = yield* Effect.try({
      try: () => {
        const root = process.cwd();
        const project = loadProjectConfig(root);
        if (positionals[0] === "rules") {
          const rules = authoringRules(project, root, values.file!);
          if (values.json) return JSON.stringify(rules);
          return [
            `Rules for ${rules.file}`,
            ...rules.active.map(
              (r) => `${r.id} [${r.severity}]  ${r.reason} ${r.action}`,
            ),
            "With check --against <git-ref>",
            ...rules.comparison.map(
              (r) => `${r.id} [${r.severity}]  ${r.reason} ${r.action}`,
            ),
            "Suggested review",
            ...rules.suggestions.map((s) => s.action),
          ].join("\n");
        }
        const config = values.file
          ? fileConfig(project, root, values.file)
          : effectiveProjectConfig(project);
        return JSON.stringify(config, null, values.json ? undefined : 2);
      },
      catch: (error) =>
        error instanceof Error ? error : new Error(String(error)),
    });
    yield* Console.log(output);
  });
