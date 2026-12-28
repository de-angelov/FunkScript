import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  effectiveProjectConfig,
  loadProjectConfig,
} from "../src/compiler/project-config.js";
import { resolveRuleSettings } from "../src/compiler/rule-settings.js";

function readConfig(record: string) {
  const dir = mkdtempSync(path.join(tmpdir(), "funkscript-config-groups-"));
  try {
    writeFileSync(
      path.join(dir, "funkscript.config.fun"),
      `export config = ${record}\n`,
    );
    return loadProjectConfig(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const defaultRules = {
  allowEffectReturnBind: true,
  strict: false,
  noOrDie: "off",
  noSwallowedErrors: "off",
  preservePublicApi: "warning",
  preserveErrorChannels: "warning",
  noNewEscapes: "warning",
  noUnusedBindings: "off",
  requireExplicitExports: "off",
  noWildcardMatch: "off",
  requireTailrec: "off",
  noConsole: "off",
  preferOption: "off",
  requireTypedErrors: "off",
  noBrandWidening: "off",
  noSentinelValue: "off",
  noDuplicateSchema: "off",
  noInvalidState: "off",
  noLossyFallback: "off",
  requireCheckedCallbacks: "warning",
  maxFunctionLength: { limit: 50, severity: "off" },
  maxParameters: { limit: 5, severity: "off" },
  maxPipelineLength: { limit: 8, severity: "off" },
};

describe("grouped project configuration", () => {
  it("normalizes each group and accepts flat fields alongside groups", () => {
    const config = readConfig(`{
      entry: ["app/main.fun"],
      rules: {
        maxMatchDepth: 0,
        maxDestructureDepth: { limit: 4, paths: ["app"] },
        allowEarlyReturns: false,
        allowEffectReturnBind: false,
        allowHoles: ["app/drafts"],
      },
      barePipelines: true,
      boundaries: { noTs: ["app/domain"], noGlobalThis: true, effectOnly: ["app/domain"] },
      compiler: { modularEffectImports: true },
      format: { indentSize: 4, pipelineStyle: "qualified" },
}`);
    expect(config).toEqual({
      entry: ["app/main.fun"],
      maxMatchDepth: 0,
      maxDestructureDepth: { limit: 4, paths: ["app"] },
      allowEarlyReturns: false,
      allowEffectReturnBind: false,
      allowHoles: ["app/drafts"],
      barePipelines: true,
      noTs: ["app/domain"],
      noGlobalThis: true,
      effectOnly: ["app/domain"],
      modularEffectImports: true,
      format: { indentSize: 4, pipelineStyle: "qualified" },
    });
    expect(effectiveProjectConfig(config)).toEqual({
      entry: ["app/main.fun"],
      rules: {
        ...defaultRules,
        maxMatchDepth: 0,
        maxDestructureDepth: { limit: 4, paths: ["app"] },
        allowEarlyReturns: false,
        allowEffectReturnBind: false,
        allowHoles: ["app/drafts"],
        barePipelines: true,
      },
      boundaries: {
        noTs: ["app/domain"],
        noGlobalThis: true,
        effectOnly: ["app/domain"],
      },
      compiler: { modularEffectImports: true },
      format: { indentSize: 4, lineWidth: 100, pipelineStyle: "bare" },
    });
  });

  it("reports defaults without changing the configured policy", () => {
    const config = readConfig("{ rules: {}, boundaries: {}, compiler: {} }");
    expect(config).toEqual({});
    expect(effectiveProjectConfig(config)).toEqual({
      entry: null,
      rules: {
        ...defaultRules,
        maxMatchDepth: 2,
        maxDestructureDepth: null,
        allowEarlyReturns: false,
        allowHoles: false,
        barePipelines: false,
      },
      boundaries: { noTs: false, noGlobalThis: false, effectOnly: [] },
      compiler: { modularEffectImports: false },
      format: { indentSize: 2, lineWidth: 100, pipelineStyle: "bare" },
    });
    expect(
      effectiveProjectConfig({ entry: [], noDeepDestructure: true }),
    ).toMatchObject({ entry: [], rules: { maxDestructureDepth: 2 } });
  });

  it("accepts a legacy flat match depth", () => {
    expect(readConfig("{ maxMatchDepth: 5 }")).toEqual({ maxMatchDepth: 5 });
  });

  it("resolves the strict preset with explicit severity and limit overrides", () => {
    const config = readConfig(`{
      rules: {
        noConsole: "off",
        requireExplicitExports: "error",
        maxFunctionLength: 25,
        maxParameters: { severity: "error", limit: 3 },
        maxPipelineLength: "off",
        strict: true,
      },
}`);
    expect(config.ruleSettings).toEqual({
      strict: true,
      noConsole: "off",
      requireExplicitExports: "error",
      maxFunctionLength: 25,
      maxParameters: { severity: "error", limit: 3 },
      maxPipelineLength: "off",
    });
    expect(resolveRuleSettings(config.ruleSettings)).toEqual({
      noOrDie: { severity: "warning" },
      noSwallowedErrors: { severity: "warning" },
      preservePublicApi: { severity: "warning" },
      preserveErrorChannels: { severity: "warning" },
      noNewEscapes: { severity: "warning" },
      noUnusedBindings: { severity: "warning" },
      requireExplicitExports: { severity: "error" },
      noWildcardMatch: { severity: "warning" },
      requireTailrec: { severity: "warning" },
      noConsole: { severity: "off" },
      preferOption: { severity: "warning" },
      requireTypedErrors: { severity: "warning" },
      noBrandWidening: { severity: "warning" },
      noSentinelValue: { severity: "warning" },
      noDuplicateSchema: { severity: "warning" },
      noInvalidState: { severity: "warning" },
      noLossyFallback: { severity: "warning" },
      requireCheckedCallbacks: { severity: "warning" },
      maxFunctionLength: { limit: 25, severity: "warning" },
      maxParameters: { limit: 3, severity: "error" },
      maxPipelineLength: { limit: 8, severity: "off" },
    });
    expect(effectiveProjectConfig(config).rules).toMatchObject({
      strict: true,
      noConsole: "off",
      preferOption: "warning",
      maxFunctionLength: { limit: 25, severity: "warning" },
      maxPipelineLength: { limit: 8, severity: "off" },
    });
    expect(
      effectiveProjectConfig(
        readConfig("{ rules: { strict: false, maxParameters: 2 } }"),
      ).rules,
    ).toMatchObject({
      strict: false,
      noConsole: "off",
      maxParameters: { limit: 2, severity: "warning" },
    });
  });

  it("normalizes legacy depth policies to a single setting", () => {
    expect(
      readConfig('{ noDeepDestructure: ["src"], maxDestructureDepth: 3 }'),
    ).toEqual({
      maxDestructureDepth: { limit: 3, paths: ["src"] },
    });
    expect(readConfig("{ noDeepDestructure: true }")).toEqual({
      maxDestructureDepth: 2,
    });
    expect(readConfig("{ noDeepDestructure: false }")).toEqual({});
  });

  it.each([
    ["{ maxDestructureDepth: {limit: 11, paths: []} }", "integer between"],
    [
      '{ maxDestructureDepth: {limit: 2, paths: ["../src"]} }',
      "within the project root",
    ],
    ["{ maxDestructureDepth: {limit: 2} }", "must contain both"],
    [
      "{ maxDestructureDepth: {limit: 2, paths: [], paths: []} }",
      "duplicate config field",
    ],
    [
      "{ maxDestructureDepth: {limit: 2, paths: []}, noDeepDestructure: true }",
      "conflicts",
    ],

    ["{ compiler: { exportFromUnknown: true } }", "compiler accepts only"],
    ["{ rules: options }", "rules must be a literal record"],
    ["{ rules: { ...options } }", "rules accepts only"],
    ["{ rules: { typo: true } }", "rules accepts only"],
    ["{ boundaries: { barePipelines: true } }", "boundaries accepts only"],
    [
      "{ compiler: { modularEffectImports: [] } }",
      "modularEffectImports must be a boolean",
    ],
    [
      '{ boundaries: { noTs: ["../src"] } }',
      "noTs paths must be within the project root",
    ],
    ["{ rules: {}, rules: {} }", "duplicate config field 'rules'"],
    [
      "{ rules: { maxMatchDepth: 1, maxMatchDepth: 2 } }",
      "duplicate config field 'maxMatchDepth'",
    ],
    [
      "{ maxMatchDepth: 1, rules: { maxMatchDepth: 2 } }",
      "duplicate config field 'maxMatchDepth'",
    ],
    [
      "{ boundaries: { noTs: true }, noTs: true }",
      "duplicate config field 'noTs'",
    ],
    ["{ rules: { maxMatchDepth: -1 } }", "maxMatchDepth"],
    ["{ maxMatchDepth: 1.5 }", "maxMatchDepth"],
    ['{ rules: { maxMatchDepth: "3" } }', "maxMatchDepth"],
    [
      '{ rules: { allowEffectReturnBind: ["app"] } }',
      "allowEffectReturnBind must be a boolean",
    ],
    ['{ rules: { strict: "warning" } }', "rules.strict must be a boolean"],
    ['{ rules: { noConsole: "warn" } }', "rules.noConsole must be"],
    ["{ rules: { noConsole: 3 } }", "rules.noConsole must be"],
    ['{ noConsole: "error" }', "config accepts only"],
    [
      "{ rules: { strict: true, strict: false } }",
      "duplicate config field 'strict'",
    ],
    [
      '{ rules: { preferOption: "off", preferOption: "error" } }',
      "duplicate config field 'preferOption'",
    ],
    ["{ rules: { maxParameters: 0 } }", "rules.maxParameters must be"],
    ["{ rules: { maxParameters: 1.5 } }", "rules.maxParameters must be"],
    [
      "{ rules: { maxParameters: { limit: 2 } } }",
      "rules.maxParameters must contain both",
    ],
    [
      '{ rules: { maxParameters: { severity: "error", limit: 0 } } }',
      "rules.maxParameters.limit must be",
    ],
    [
      '{ rules: { maxParameters: { severity: "warn", limit: 2 } } }',
      "rules.maxParameters.severity must be",
    ],
    [
      '{ rules: { maxParameters: { severity: "error", limit: 2, extra: true } } }',
      "rules.maxParameters accepts only",
    ],
    [
      '{ rules: { maxParameters: { severity: "error", limit: 2, limit: 3 } } }',
      "duplicate config field 'rules.maxParameters.limit'",
    ],
  ])("rejects malformed configuration %s", (source, message) => {
    expect(() => readConfig(source)).toThrow(message);
  });
});
