import { validateCliArgs } from "../src/cli/commands.js";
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
      allowHoles: ["src/drafts"],
      allowEarlyReturns: ["src/legacy"],
      effectOnly: ["src/core"],
      maxDestructureDepth: { limit: 3, paths: ["src/domain"] },
    };
    const options = commandCheckOptions(policy, ["--no-global-this"]);
    expect(options).toMatchObject({
      noTs: false,
      noGlobalThis: true,
      barePipelines: false,
      noTsPaths: ["src/strict"],
      noGlobalThisPaths: ["src/server"],
      barePipelinesPaths: ["src/functional"],
      maxDestructureDepthPaths: ["src/domain"],
      allowHoles: false,
      allowHolesPaths: ["src/drafts"],
      allowEarlyReturns: false,
      allowEarlyReturnsPaths: ["src/legacy"],
      effectOnly: ["src/core"],
      maxDestructureDepth: 3,
    });
  });

  it("preserves callers' global flags and the global destructuring policy", () => {
    const policy = { noTs: true, maxDestructureDepth: 2, allowHoles: true };
    const command = commandCheckOptions(policy, []);
    expect(command).toMatchObject({
      noTs: true,
      maxDestructureDepth: 2,
      allowHoles: true,
    });
    const watch = checkOptionsFromPolicy(policy, { noTs: true });
    expect(watch).toMatchObject({
      noTs: true,
      maxDestructureDepth: 2,
      allowHoles: true,
    });
  });
});

it.each(["build", "run", "check", "emit"])(
  "requires an explicit depth for %s",
  (command) => {
    expect(validateCliArgs(command, ["--no-deep-destructure"])).toContain(
      "--max-destructure-depth 2",
    );
    for (const bad of ["0", "11", "1.5", "bad"])
      expect(
        validateCliArgs(command, ["--max-destructure-depth", bad]),
      ).toContain("integer between");
    expect(
      validateCliArgs(command, ["--max-destructure-depth=10"]),
    ).toBeUndefined();
  },
);
