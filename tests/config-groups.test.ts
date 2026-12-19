import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  effectiveProjectConfig,
  loadProjectConfig,
} from "../src/compiler/project-config.js";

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

describe("grouped project configuration", () => {
  it("normalizes each group and accepts flat fields alongside groups", () => {
    const config = readConfig(`{
      entry: ["app/main.fun"],
      rules: {
        maxMatchDepth: 0,
        maxDestructureDepth: 4,
        noDeepDestructure: ["app"],
        allowEarlyReturns: false,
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
      maxDestructureDepth: 4,
      noDeepDestructure: ["app"],
      allowEarlyReturns: false,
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
        maxMatchDepth: 0,
        maxDestructureDepth: 4,
        noDeepDestructure: ["app"],
        allowEarlyReturns: false,
        allowHoles: ["app/drafts"],
        barePipelines: true,
      },
      boundaries: {
        noTs: ["app/domain"],
        noGlobalThis: true,
        effectOnly: ["app/domain"],
      },
      compiler: { modularEffectImports: true },
      format: { indentSize: 4, lineWidth: 100, pipelineStyle: "qualified" },
    });
  });

  it("reports defaults without changing the configured policy", () => {
    const config = readConfig("{ rules: {}, boundaries: {}, compiler: {} }");
    expect(config).toEqual({});
    expect(effectiveProjectConfig(config)).toEqual({
      entry: null,
      rules: {
        maxMatchDepth: 2,
        maxDestructureDepth: null,
        noDeepDestructure: false,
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

  it.each([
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
  ])("rejects malformed configuration %s", (source, message) => {
    expect(() => readConfig(source)).toThrow(message);
  });
});
