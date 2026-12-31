import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { authoringRules } from "../src/cli/config.js";
import {
  effectiveProjectConfig,
  loadProjectConfig,
} from "../src/compiler/project-config.js";
import {
  fileCompileOptions,
  projectCheckOptions,
} from "../src/compiler/project-policy.js";
import { compile, compileFailure, typeCheck } from "./helpers/index.js";

const shadowedSources = [
  [
    "a parameter",
    `value = 1
export read = (value: Number): Number => value`,
  ],
  [
    "a block binding",
    `value = 1
export read = (input: Number): Number =>
  value = input + 1
  => value`,
  ],
  [
    "an effect bind",
    `import { Effect } from "effect"
value = 1
export read = (input: Number) =>
  effect {
    value <- Effect.succeed(input)
    => value
  }`,
  ],
  [
    "a match pattern",
    `value = "outer"
export read = (input: Option<String>): String =>
  match input
    | Some(value) => value
    | None => "none"`,
  ],
  [
    "a mut draft parameter",
    `items = []
export update = (input: Array<String>) =>
  input
  |> mut (items) =>
    items.push("x")
    => items`,
  ],
  [
    "a destructured binding",
    `value = 1
export read = (record: { value: Number }): Number =>
  { value } = record
  => value`,
  ],
] as const;

describe("shadowing policy", () => {
  it.each(shadowedSources)(
    "rejects shadowing in %s by default",
    async (_label, source) => {
      const failure = await compileFailure(source, "shadow.fun");
      expect(failure.message).toContain("shadows an outer binding");
      expect(failure.message).toContain("rules.banShadowing to false");
      expect(failure.span).toBeDefined();
    },
  );

  it.each(shadowedSources)(
    "allows shadowing in %s when rules.banShadowing is disabled",
    async (_label, source) => {
      await expect(
        compile(source, "shadow.fun", { banShadowing: false }),
      ).resolves.toMatchObject({ typescript: expect.any(String) });
    },
  );

  it("allows underscore-prefixed bindings and sibling scopes with the same local name", async () => {
    await expect(
      compile(
        `_value = 1
export read = (_value: Number): Number => _value`,
        "underscore.fun",
      ),
    ).resolves.toMatchObject({ typescript: expect.any(String) });

    const siblings = `export first = (): Number =>
  value = 1
  => value
export second = (): Number =>
  value = 2
  => value`;
    const checked = await typeCheck(siblings, "siblings.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
  });

  it("ignores type parameters when checking value bindings", async () => {
    const source = `export schema Box<T> = { value: T }
export unwrap = (T: Number): Number => T`;
    const checked = await typeCheck(source, "type-params.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
  });

  it("reports shadowing as an FS_POLICY diagnostic", async () => {
    const checked = await typeCheck(
      `value = 1
export read = (value: Number): Number => value`,
      "shadow-policy.fun",
    );
    expect(checked.success).toBe(false);
    const diagnostic = checked.diagnostics.find(
      (entry) => entry.diagnosticCode === "FS_POLICY",
    );
    expect(diagnostic).toMatchObject({
      code: "POLICY",
      diagnosticCode: "FS_POLICY",
      line: 2,
      column: 16,
      category: "error",
    });
    expect(diagnostic?.message).toContain(
      "Binding 'value' shadows an outer binding.",
    );
    expect(diagnostic?.suggestedAction).toContain("rules.banShadowing");
  });

  it("reads rules.banShadowing from project config and defaults it to true", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "funkscript-shadowing-"));
    try {
      writeFileSync(
        path.join(dir, "funkscript.config.fun"),
        "export config = { rules: { banShadowing: false } }",
      );
      const config = loadProjectConfig(dir);
      expect(config).toEqual({ banShadowing: false });
      expect(effectiveProjectConfig(config).rules.banShadowing).toBe(false);
      expect(effectiveProjectConfig({}).rules.banShadowing).toBe(true);
      expect(projectCheckOptions(config).banShadowing).toBe(false);
      expect(
        fileCompileOptions(projectCheckOptions(config), dir, "src/a.fun")
          .banShadowing,
      ).toBe(false);

      const checked = await typeCheck(
        `value = 1
export read = (value: Number): Number => value`,
        "src/a.fun",
        { cwd: dir },
      );
      expect(checked.success, checked.formattedOutput).toBe(true);

      const rules = authoringRules(config, dir, "src/a.fun");
      expect(rules.config.rules.banShadowing).toBe(false);
      expect(rules.active.map((rule) => rule.id)).not.toContain(
        "rules.banShadowing",
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("reports the default shadowing policy in config rules output", () => {
    const rules = authoringRules({}, process.cwd(), "sample.fun");
    expect(rules.active).toContainEqual(
      expect.objectContaining({
        id: "rules.banShadowing",
        diagnosticCode: "FS_POLICY",
        severity: "error",
      }),
    );
  });

  it("allows destructuring par(n) outputs with the same branch binding names", async () => {
    const source = `import { Effect } from "effect"

export load = () =>
  effect {
    { article, comments } <- par (2) {
      article <- Effect.succeed("post")
      comments <- Effect.succeed(["c1"])
    }
    => { article, comments }
  }`;
    await expect(compile(source, "par-destructure.fun")).resolves.toMatchObject(
      { typescript: expect.any(String) },
    );
  });

  it("allows destructuring piped par(n) outputs with the same branch binding names", async () => {
    const source = `import { Effect } from "effect"

export load = () =>
  effect {
    { article, comments } <- par (2) {
      article <- Effect.succeed("post")
      comments <- Effect.succeed(["c1"])
    } |> Effect.tap((_) => Effect.void)
    => { article, comments }
  }`;
    await expect(
      compile(source, "par-piped-destructure.fun"),
    ).resolves.toMatchObject({ typescript: expect.any(String) });
  });

  it("still rejects par(n) destructuring when a branch name shadows an enclosing binding", async () => {
    const source = `import { Effect } from "effect"

article = "outer"
export load = () =>
  effect {
    { article, comments } <- par (2) {
      article <- Effect.succeed("post")
      comments <- Effect.succeed(["c1"])
    }
    => { article, comments }
  }`;
    const failure = await compileFailure(source, "par-outer-shadow.fun");
    expect(failure.message).toContain(
      "Binding 'article' shadows an outer binding",
    );
  });
});
