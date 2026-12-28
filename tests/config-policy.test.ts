import { expect, it } from "vitest";
import * as Effect from "effect/Effect";
import { checkString, compileString } from "../src/compiler.js";
import {
  projectCheckOptions,
  fileCompileOptions,
} from "../src/compiler/project-policy.js";
import { resolvePluginCompileOptions } from "../src/plugins/shared.js";
import { resolveCliPolicyOptions } from "../src/cli/policy.js";
import { authoringRules } from "../src/cli/config.js";

const project = {
  maxMatchDepth: 1,
  noTs: ["app"],
  allowEarlyReturns: ["legacy"],
  maxDestructureDepth: { limit: 3, paths: ["app"] },
  modularEffectImports: true,
};
const root = process.cwd();
it.each(["app/a.fun", "legacy/b.fun", "app2/c.fun"])(
  "uses the same policies in agents, editor, bundlers and CLI for %s",
  (file) => {
    const policy = fileCompileOptions(projectCheckOptions(project), root, file);
    expect(resolveCliPolicyOptions(project, [], root, file)).toEqual(policy);
    expect(resolvePluginCompileOptions({}, project, root, file)).toMatchObject(
      policy,
    );
    const { config, active } = authoringRules(project, root, file);
    expect(config.rules.allowEarlyReturns).toBe(file.startsWith("legacy/"));
    expect(config.rules.maxDestructureDepth).toBe(
      file.startsWith("app/") ? 3 : null,
    );
    expect(config.boundaries.noTs).toBe(policy.noTs);
    expect(config.compiler.modularEffectImports).toBe(true);
    expect(active.map((r) => r.id)).toContain("rules.maxMatchDepth");
  },
);
it("checks depth on direct compilation and accepts the unlimited override", async () => {
  const source = `export f = (a: Number): Number =>
  match
    | a > 0 => match a
      | 1 => 1
      | _ => 2
    | _ => 0`;
  await expect(
    Effect.runPromise(compileString(source, "app/f.fun", { maxMatchDepth: 1 })),
  ).rejects.toThrow("configured maximum of 1");
  expect(
    Effect.runSync(checkString(source, "app/f.fun", { maxMatchDepth: 0 })).body,
  ).toHaveLength(1);
  expect(Effect.runSync(checkString(source)).body).toHaveLength(1);
});

it("enforces scoped limits only on matching files and supports global overrides", () => {
  const source = "export f = ({ user: { profile: { name } } }) => name";
  const config = { maxDestructureDepth: { limit: 2, paths: ["app"] } };
  const check = (file: string, args: string[] = []) =>
    Effect.runSync(
      checkString(
        source,
        file,
        resolveCliPolicyOptions(config, args, root, file),
      ),
    );
  expect(() => check("app/a.fun")).toThrow("maximum allowed depth of 2");
  expect(() => check("app2/a.fun")).not.toThrow();
  expect(() => check("app2/a.fun", ["--max-destructure-depth", "2"])).toThrow(
    "maximum allowed depth of 2",
  );
  expect(
    resolvePluginCompileOptions(
      { maxDestructureDepth: 1 },
      config,
      root,
      "app2/a.fun",
    ).maxDestructureDepth,
  ).toBe(1);
});
