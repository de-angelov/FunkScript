import { describe, expect, it } from "vitest";
import { Effect } from "effect";
import {
  typeCheckSource,
  typeCheckVirtualFiles,
} from "../src/compiler/check.js";

describe("Compiler static rules: unreachable match arms and duplicate service tags", () => {
  describe("Unreachable match arms (UNREACHABLE_MATCH_ARM)", () => {
    it("warns on arms appearing after an unguarded wildcard '_' catch-all", async () => {
      const result = await Effect.runPromise(
        typeCheckSource(
          `
schema Color =
  | Red
  | Green
  | Blue

export label = (c: Color) =>
  match c
    | Red => "red"
    | _ => "other"
    | Green => "green"
`.trim(),
          "unreachable-wildcard.fun",
        ),
      );

      const warnings = result.diagnostics.filter(
        (d) => d.code === "UNREACHABLE_MATCH_ARM",
      );
      expect(warnings).toHaveLength(1);
      expect(warnings[0]!.diagnosticCode).toBe("FS_UNREACHABLE_MATCH_ARM");
      expect(warnings[0]!.category).toBe("warning");
      expect(warnings[0]!.line).toBe(10);
      expect(warnings[0]!.message).toContain("'_'");
    });

    it("warns on arms after an unguarded variable catch-all and on duplicate unguarded patterns", async () => {
      const result = await Effect.runPromise(
        typeCheckSource(
          `
import { Option } from "effect"

export first = (o: Option<Number>) =>
  match o
    | Some(x) => x
    | Some(y) => y + 1
    | None => 0

export second = (n: Number) =>
  match n
    | 1 => "one"
    | other => "any"
    | 2 => "two"
`.trim(),
          "unreachable-dup.fun",
        ),
      );

      const warnings = result.diagnostics.filter(
        (d) => d.code === "UNREACHABLE_MATCH_ARM",
      );
      expect(warnings).toHaveLength(2);
      expect(warnings.map((w) => w.line)).toEqual([6, 13]);
    });

    it("handles subjectless matches, or-patterns, and guarded wildcards accurately", async () => {
      const validResult = await Effect.runPromise(
        typeCheckSource(
          `
export classify = (x: Number, flag: Boolean) =>
  match
    | x > 0 => "pos"
    | x < 0 => "neg"
    | _ => "zero"

export guarded = (x: Number) =>
  match x
    | _ when flag => "flagged"
    | 1 => "one"
    | _ => "other"
`.trim(),
          "valid-matches.fun",
        ),
      );
      expect(
        validResult.diagnostics.filter(
          (d) => d.code === "UNREACHABLE_MATCH_ARM",
        ),
      ).toHaveLength(0);

      const dupResult = await Effect.runPromise(
        typeCheckSource(
          `
schema Tag =
  | A
  | B
  | C

export checkOr = (t: Tag) =>
  match t
    | A | B => 1
    | A => 2
    | C => 3

export checkSubjectless = (x: Number) =>
  match
    | x > 0 => "first"
    | x > 0 => "dup"
    | _ => "zero"
    | x < 0 => "after-wildcard"
`.trim(),
          "dup-or-subjectless.fun",
        ),
      );

      const warnings = dupResult.diagnostics.filter(
        (d) => d.code === "UNREACHABLE_MATCH_ARM",
      );
      expect(warnings).toHaveLength(3);
      expect(warnings.map((w) => w.line)).toEqual([9, 15, 17]);
    });
  });

  describe("Duplicate service tags (DUPLICATE_SERVICE_TAG)", () => {
    it("rejects duplicate service declarations and colliding custom tags within a module", async () => {
      const result = await Effect.runPromise(
        typeCheckSource(
          `
export service Logger = {
  log: (msg: String) => Effect<Void>
}
export service AuditLogger "app/Logger" = {
  audit: (msg: String) => Effect<Void>
}
export service Config "app/cfg" = {
  get: (key: String) => Effect<String>
}
export service Config "app/cfg2" = {
  get: (key: String) => Effect<String>
}
`.trim(),
          "dup-services.fun",
        ),
      );

      expect(result.success).toBe(false);
      const dupDiags = result.diagnostics.filter(
        (d) => d.code === "DUPLICATE_SERVICE_TAG",
      );
      expect(dupDiags).toHaveLength(2);
      expect(dupDiags[0]!.diagnosticCode).toBe("FS_DUPLICATE_SERVICE_TAG");
      expect(dupDiags[0]!.message).toContain("app/Logger");
      expect(dupDiags[1]!.message).toContain("Config");
    });

    it("rejects duplicate service tags across modules in a project", async () => {
      const result = await Effect.runPromise(
        typeCheckVirtualFiles({
          "a.fun": `
export service Repo = {
  find: (id: String) => Effect<String>
}
`.trim(),
          "b.fun": `
export service UserRepo "app/Repo" = {
  load: (id: String) => Effect<String>
}
`.trim(),
        }),
      );

      expect(result.success).toBe(false);
      const dupDiags = result.diagnostics.filter(
        (d) => d.code === "DUPLICATE_SERVICE_TAG",
      );
      expect(dupDiags).toHaveLength(1);
      expect(dupDiags[0]!.file).toContain("b.fun");
      expect(dupDiags[0]!.message).toContain("app/Repo");
      expect(dupDiags[0]!.related?.file).toContain("a.fun");
    });

    it("allows services in different modules with distinct custom tags", async () => {
      const result = await Effect.runPromise(
        typeCheckVirtualFiles({
          "a.fun": `
export service Repo "app/a-repo" = {
  find: (id: String) => Effect<String>
}
`.trim(),
          "b.fun": `
export service Repo "app/b-repo" = {
  load: (id: String) => Effect<String>
}
`.trim(),
        }),
      );

      expect(
        result.diagnostics.filter((d) => d.code === "DUPLICATE_SERVICE_TAG"),
      ).toHaveLength(0);
      expect(result.success).toBe(true);
    });
  });
});
