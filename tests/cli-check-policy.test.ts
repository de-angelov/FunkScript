import { describe, expect, it } from "vitest";
import {
  checkOptionsFromPolicy,
  commandCheckOptions,
} from "../src/cli/check-policy.js";

describe("CLI checker policy", () => {
  it("keeps path-scoped policy separate from command flags", () => {
    const policy = {
      noTs: ["src/strict"],
      noGlobalThis: ["src/server"],
      barePipelines: ["src/functional"],
      noDeepDestructure: ["src/domain"],
      allowHoles: ["src/drafts"],
      allowEarlyReturns: ["src/legacy"],
      effectOnly: ["src/core"],
      maxDestructureDepth: 3,
    };
    const options = commandCheckOptions(policy, ["--no-global-this"]);
    expect(options).toMatchObject({
      noTs: false,
      noGlobalThis: true,
      barePipelines: false,
      noDeepDestructure: false,
      noTsPaths: ["src/strict"],
      noGlobalThisPaths: ["src/server"],
      barePipelinesPaths: ["src/functional"],
      noDeepDestructurePaths: ["src/domain"],
      allowHoles: false,
      allowHolesPaths: ["src/drafts"],
      allowEarlyReturns: false,
      allowEarlyReturnsPaths: ["src/legacy"],
      effectOnly: ["src/core"],
      maxDestructureDepth: 3,
    });
  });

  it("preserves callers' global flags and the global destructuring policy", () => {
    const policy = { noTs: true, noDeepDestructure: true, allowHoles: true };
    const command = commandCheckOptions(policy, []);
    expect(command).toMatchObject({
      noTs: false,
      noDeepDestructure: true,
      allowHoles: true,
    });
    const watch = checkOptionsFromPolicy(policy, { noTs: true });
    expect(watch).toMatchObject({
      noTs: true,
      noDeepDestructure: true,
      allowHoles: true,
    });
  });
});
