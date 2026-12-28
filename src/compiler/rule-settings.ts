const COMPARISON_RULES = [
  "preservePublicApi",
  "preserveErrorChannels",
  "noNewEscapes",
] as const;
export type ComparisonRule = (typeof COMPARISON_RULES)[number];
export function isComparisonRule(name: RuleName): name is ComparisonRule {
  return COMPARISON_RULES.some((rule) => rule === name);
}
const SIMPLE_RULE_NAMES = [
  ...COMPARISON_RULES,
  "noOrDie",
  "noSwallowedErrors",
  "noUnusedBindings",
  "requireExplicitExports",
  "noWildcardMatch",
  "requireTailrec",
  "noConsole",
  "preferOption",
  "requireTypedErrors",
  "noBrandWidening",
  "noSentinelValue",
  "noDuplicateSchema",
  "noInvalidState",
  "noLossyFallback",
  "requireCheckedCallbacks",
] as const;

const DEFAULT_RULE_LIMITS = {
  maxFunctionLength: 50,
  maxParameters: 5,
  maxPipelineLength: 8,
} as const;

type SimpleRuleName = (typeof SIMPLE_RULE_NAMES)[number];
type NumericRuleName = keyof typeof DEFAULT_RULE_LIMITS;

export type RuleName = SimpleRuleName | NumericRuleName;
export type RuleSeverity = "off" | "warning" | "error";
export type RuleSettings = { strict?: boolean } & Partial<
  Record<SimpleRuleName, RuleSeverity>
> &
  Partial<
    Record<
      NumericRuleName,
      RuleSeverity | number | { limit: number; severity: RuleSeverity }
    >
  >;

type ResolvedRuleSettings = Record<SimpleRuleName, { severity: RuleSeverity }> &
  Record<NumericRuleName, { severity: RuleSeverity; limit: number }>;

export const RULE_NAMES: readonly RuleName[] = [
  ...SIMPLE_RULE_NAMES,
  ...(Object.keys(DEFAULT_RULE_LIMITS) as NumericRuleName[]),
];

export function isRuleName(name: string): name is RuleName {
  return (RULE_NAMES as readonly string[]).includes(name);
}

export function isNumericRule(name: RuleName): name is NumericRuleName {
  return Object.hasOwn(DEFAULT_RULE_LIMITS, name);
}

export function resolveRuleSettings(
  settings?: RuleSettings,
): ResolvedRuleSettings {
  const defaultSeverity = settings?.strict ? "warning" : "off";
  function resolveNumericRule(name: NumericRuleName) {
    const setting = settings?.[name];
    if (typeof setting === "object") return setting;
    if (typeof setting === "number") {
      return { limit: setting, severity: "warning" as const };
    }
    return {
      limit: DEFAULT_RULE_LIMITS[name],
      severity: setting ?? defaultSeverity,
    };
  }
  const rules = {} as ResolvedRuleSettings;
  for (const name of RULE_NAMES) {
    if (isNumericRule(name)) rules[name] = resolveNumericRule(name);
    else {
      const alwaysWarn =
        isComparisonRule(name) || name === "requireCheckedCallbacks";
      rules[name] = {
        severity:
          settings?.[name] ?? (alwaysWarn ? "warning" : defaultSeverity),
      };
    }
  }
  return rules;
}
