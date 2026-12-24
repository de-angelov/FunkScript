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
  "maxFunctionLength",
  "maxParameters",
  "maxPipelineLength",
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
  return {
    noOrDie: { severity: settings?.noOrDie ?? defaultSeverity },
    noSwallowedErrors: {
      severity: settings?.noSwallowedErrors ?? defaultSeverity,
    },
    preservePublicApi: { severity: settings?.preservePublicApi ?? "warning" },
    preserveErrorChannels: {
      severity: settings?.preserveErrorChannels ?? "warning",
    },
    noNewEscapes: { severity: settings?.noNewEscapes ?? "warning" },
    noUnusedBindings: {
      severity: settings?.noUnusedBindings ?? defaultSeverity,
    },
    requireExplicitExports: {
      severity: settings?.requireExplicitExports ?? defaultSeverity,
    },
    noWildcardMatch: { severity: settings?.noWildcardMatch ?? defaultSeverity },
    requireTailrec: { severity: settings?.requireTailrec ?? defaultSeverity },
    noConsole: { severity: settings?.noConsole ?? defaultSeverity },
    preferOption: { severity: settings?.preferOption ?? defaultSeverity },
    requireTypedErrors: {
      severity: settings?.requireTypedErrors ?? defaultSeverity,
    },
    noBrandWidening: { severity: settings?.noBrandWidening ?? defaultSeverity },
    noSentinelValue: { severity: settings?.noSentinelValue ?? defaultSeverity },
    noDuplicateSchema: {
      severity: settings?.noDuplicateSchema ?? defaultSeverity,
    },
    noInvalidState: { severity: settings?.noInvalidState ?? defaultSeverity },
    noLossyFallback: { severity: settings?.noLossyFallback ?? defaultSeverity },
    requireCheckedCallbacks: {
      severity: settings?.requireCheckedCallbacks ?? "warning",
    },
    maxFunctionLength: resolveNumericRule("maxFunctionLength"),
    maxParameters: resolveNumericRule("maxParameters"),
    maxPipelineLength: resolveNumericRule("maxPipelineLength"),
  };
}
