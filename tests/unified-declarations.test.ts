import { describe, expect, it } from "vitest";
import { Effect } from "effect";
import { compileString } from "../src/compiler.js";
import { format } from "../src/formatter/index.js";
import { findHover } from "../src/lsp/hover.js";
import { findFoldingRanges } from "../src/lsp/folding.js";
import {
  typeCheckSource,
  typeCheckVirtualFiles,
} from "../src/compiler/check.js";

const compile = (source: string) =>
  Effect.runPromise(compileString(source, "unified.fun"));

function hoverAt(source: string, word: string): string {
  const match = new RegExp(`\\b${word}\\b`).exec(source);
  if (!match) throw new Error(`missing ${word}`);
  const before = source.slice(0, match.index);
  const line = before.split("\n").length - 1;
  const character = match.index - before.lastIndexOf("\n") - 1;
  const hover = findHover(source, "file:///project/unified.fun", {
    line,
    character,
  });
  return (hover?.contents as { value?: string } | undefined)?.value ?? "";
}

describe("unified declaration shape", () => {
  it("models schema, error, and service bodies as one field list", async () => {
    const { Lexer } = await import("../src/lexer/lexer.js");
    const { Parser } = await import("../src/parser/parser.js");
    const { declarationFields } = await import("../src/ast/fields.js");
    const source = `schema S = { a: String }\nerror E = { b: String }\nservice V = { c: () => Effect<String> }\n`;
    const ast = new Parser(new Lexer(source).tokenize()).parse();
    const fields = ast.body.flatMap((item) => {
      const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
      if (
        decl.kind !== "SchemaDeclaration" ||
        decl.body.kind !== "RecordSchema"
      )
        return decl.kind === "ErrorDeclaration" ||
          decl.kind === "ServiceDeclaration"
          ? (declarationFields(decl) ?? []).map((f) => f.name.name)
          : [];
      return decl.body.fields.map((f) => f.name.name);
    });
    expect(fields).toEqual(["a", "b", "c"]);
  });

  it("compiles `error Name = { ... }` to the same tagged error as the legacy form", async () => {
    const newForm = await compile(`error UserNotFound = {\n  id: Number\n}`);
    const legacy = await compile(`error UserNotFound(id: Number)`);
    expect(newForm.typescript).toBe(legacy.typescript);
  });

  it("compiles `service Name [tag] = { ... }` to a Context.Service", async () => {
    const result = await compile(
      `service Greeter "custom/greeter" = {\n  greet: (name: String) => Effect<String>\n}`,
    );
    expect(result.typescript).toContain(
      `class Greeter extends Context.Service<Greeter, {`,
    );
    expect(result.typescript).toContain(`("custom/greeter") {}`);
  });

  it("keeps legacy forms formatting as before", () => {
    const source = `export error NotFound(id: String)\n\nexport service Greeter "greeter-v1"\n  greet: (name: String) => Effect<String>\n`;
    expect(format(source)).toBe(source);
  });

  it("keeps bare legacy errors bare", () => {
    expect(format("export error Empty\n")).toBe("export error Empty\n");
  });

  it("formats the new forms with braces and is idempotent", () => {
    const formatted = format(
      `error NotFound = {\n  id: String\n}\nservice Greeter = {\n  greet: (name: String) => Effect<String>\n}\n`,
    );
    expect(formatted).toBe(
      `error NotFound = {\n  id: String\n}\n\nservice Greeter = {\n  greet: (name: String) => Effect<String>\n}\n`,
    );
    expect(format(formatted)).toBe(formatted);
  });

  it("folds braced error and service declarations", () => {
    const source = `error NotFound = {\n  id: String\n}\n\nservice Greeter = {\n  greet: (name: String) => Effect<String>\n}`;
    const ranges = findFoldingRanges(source, "file:///project/unified.fun");
    expect(ranges.some((r) => r.startLine === 0 && r.endLine === 2)).toBe(true);
    expect(ranges.some((r) => r.startLine === 4 && r.endLine === 6)).toBe(true);
  });

  it("hovers new-form declarations with the unified syntax", () => {
    const source = `export error NotFound = {\n  id: String\n}\n\nexport service Greeter "custom/greeter" = {\n  greet: (name: String) => Effect<String>\n}`;
    expect(hoverAt(source, "NotFound")).toContain("export error NotFound = {");
    expect(hoverAt(source, "Greeter")).toContain(
      'export service Greeter "custom/greeter" = {',
    );
  });

  it("hovers legacy declarations with their original syntax", () => {
    const source = `export error NotFound(id: String)\n\nexport service Greeter\n  greet: (name: String) => Effect<String>`;
    expect(hoverAt(source, "NotFound")).toContain("export error NotFound(");
    expect(hoverAt(source, "Greeter")).toContain("export service Greeter\n");
  });

  it("emits generic errors as a schema class plus a typed constructor", async () => {
    const source = `export error Box<T extends String> = {\n  value: T\n  label: String\n}`;
    const result = await compile(source);
    expect(result.typescript).toContain(
      'class Box$Class extends Schema.TaggedError<Box$Class>()("Box"',
    );
    expect(result.typescript).toContain("value: Schema.String");
    expect(result.typescript).toContain("label: Schema.String");
    expect(result.typescript).toContain("interface Box<T extends string>");
    expect(result.typescript).toContain("const Box = <T extends string> (");
    const checked = await Effect.runPromise(
      typeCheckSource(source, "generic-error.fun"),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);
  });

  it("rejects generic errors with unconstrained or non-schema type parameters", async () => {
    const loose = await Effect.runPromise(
      typeCheckSource(
        `export error Loose<T> = {\n  value: T\n}`,
        "unconstrained-error.fun",
      ),
    );
    const looseDiagnostics = loose.diagnostics.filter(
      (d) => d.code === "UNCONSTRAINED_GENERIC_ERROR",
    );
    expect(looseDiagnostics).toHaveLength(1);
    expect(looseDiagnostics[0].diagnosticCode).toBe(
      "FS_UNCONSTRAINED_GENERIC_ERROR",
    );
    expect(looseDiagnostics[0].message).toContain(
      "unconstrained type parameter",
    );

    const contracted = await Effect.runPromise(
      typeCheckSource(
        `export schema Lookup = (id: String) => String\n\nexport error Contract<T extends Lookup> = {\n  value: T\n}`,
        "non-schema-error.fun",
      ),
    );
    const contractDiagnostics = contracted.diagnostics.filter(
      (d) => d.code === "UNCONSTRAINED_GENERIC_ERROR",
    );
    expect(contractDiagnostics).toHaveLength(1);
    expect(contractDiagnostics[0].message).toContain(
      "not a runtime schema-backed type",
    );

    const intersected = await Effect.runPromise(
      typeCheckSource(
        `export schema A = { a: Number }\nexport schema B = { b: Number }\n\nexport error Both<T extends A & B> = {\n  value: T\n}`,
        "intersection-error.fun",
      ),
    );
    expect(
      intersected.diagnostics.filter(
        (d) => d.code === "UNCONSTRAINED_GENERIC_ERROR",
      ),
    ).toHaveLength(1);
  });

  it("keeps wrapper structure when a generic error field wraps a type parameter", async () => {
    const source = `export schema Item = {\n  id: Number\n}\n\nexport error Wrapped<T extends Item> = {\n  maybe: Option<T>\n  list: Array<T>\n  both: Record<String, T>\n}`;
    const result = await compile(source);
    expect(result.typescript).toContain("maybe: Schema.Option(Item)");
    expect(result.typescript).toContain("list: Schema.Array(Item)");
    expect(result.typescript).toContain(
      "both: Schema.Record(Schema.String, Item)",
    );
    const checked = await Effect.runPromise(
      typeCheckSource(source, "wrapped-generic-error.fun"),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);
  });

  it("preserves comments inside braced error bodies", () => {
    const source = `export error Box<T extends String> = {\n  // the payload\n  value: T\n}\n\nexport service Repo<T> = {\n  // fetch one\n  find: (id: String) => Effect<T>\n}\n`;
    expect(format(source)).toBe(source);
  });

  it("emits compact empty error and service bodies", async () => {
    const result = await compile(
      `export error Empty = {}\n\nexport service NoMembers = {}`,
    );
    expect(result.typescript).toContain('()("Empty", {}) {}');
    expect(result.typescript).toContain(
      "class NoMembers extends Context.Service<NoMembers, {}>()",
    );
    expect(result.typescript).not.toContain("{\n\n}");
  });

  it("emits generic services as a shape interface, tag class, and type alias", async () => {
    const source = `export service Repo<T> = {\n  find: (id: String) => Effect<T>\n}`;
    const result = await compile(source);
    expect(result.typescript).toContain("interface Repo$Shape<T>");
    expect(result.typescript).toContain(
      'class Repo$Class<T> extends Context.Service<Repo$Class<any>, Repo$Shape<any>>()("app/Repo") {}',
    );
    expect(result.typescript).toContain("const Repo = Repo$Class;");
    expect(result.typescript).toContain("namespace Repo {");
    expect(result.typescript).toContain(
      "export type Service = Repo$Shape<any>;",
    );
    expect(result.typescript).toContain("type Repo<T> = Repo$Shape<T>;");
    const checked = await Effect.runPromise(
      typeCheckSource(source, "generic-service.fun"),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);
  });

  it("typechecks generic service usage with typed bindings and layers", async () => {
    const source = `import { Effect, Layer } from "effect"

export service Repo<T> = {
  find: (id: String) => Effect<T>
  all: () => Effect<Array<T>>
}

export RepoLive = Repo {
  find: (id) => Effect.succeed(Number(id))
  all: () => Effect.succeed([1, 2])
}

use = (repo: Repo<Number>) =>
  effect {
    n <- repo.find("7")
    xs <- repo.all()
    => n + xs.length
  }

export main =
  effect {
    repo <- Repo
    n <- use(repo)
    => n
  }
  |> provide(RepoLive)
`;
    const checked = await Effect.runPromise(
      typeCheckSource(source, "generic-usage.fun"),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);
  });

  it("rejects direct calls on generic services instead of silently using any", async () => {
    const source = `export service Repo<T> = {\n  find: (id: String) => Effect<T>\n}\n\nexport main =\n  effect {\n    x <- Repo.find("x")\n    => x\n  }`;
    const result = await Effect.runPromise(
      typeCheckSource(source, "generic-direct.fun"),
    );
    const diagnostics = result.diagnostics.filter(
      (d) => d.code === "GENERIC_SERVICE_DIRECT_CALL",
    );
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0].diagnosticCode).toBe(
      "FS_GENERIC_SERVICE_DIRECT_CALL",
    );
    expect(diagnostics[0].message).toContain("untyped instance");
    expect(diagnostics[0].suggestedAction).toContain("repo <- Repo");
  });

  it("rejects direct calls on imported generic services", async () => {
    const result = await Effect.runPromise(
      typeCheckVirtualFiles({
        "repo.fun": `export service Repo<T> = {\n  find: (id: String) => Effect<T>\n}`,
        "main.fun": `import { Repo } from "./repo.fun"\n\nexport main =\n  effect {\n    x <- Repo.find("x")\n    => x\n  }`,
      }),
    );
    const diagnostics = result.diagnostics.filter(
      (d) => d.code === "GENERIC_SERVICE_DIRECT_CALL",
    );
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0].file).toContain("main.fun");
  });

  it("rejects direct calls on generic services reached through re-exports", async () => {
    const result = await Effect.runPromise(
      typeCheckVirtualFiles({
        "repo.fun": `export service Repo<T> = {\n  find: (id: String) => Effect<T>\n}`,
        "barrel.fun": `export { Repo as AliasedRepo } from "./repo.fun"`,
        "main.fun": `import { AliasedRepo } from "./barrel.fun"\n\nexport main =\n  effect {\n    x <- AliasedRepo.find("x")\n    => x\n  }`,
      }),
    );
    const diagnostics = result.diagnostics.filter(
      (d) => d.code === "GENERIC_SERVICE_DIRECT_CALL",
    );
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0].message).toContain("AliasedRepo");
  });

  it("typechecks generic services used across modules", async () => {
    const result = await Effect.runPromise(
      typeCheckVirtualFiles({
        "src/repo.fun": `import { Effect } from "effect"\n\nexport service Repo<T> = {\n  find: (id: String) => Effect<T>\n}\n\nexport RepoLive = Repo {\n  find: (id) => Effect.succeed(Number(id))\n}`,
        "src/main.fun": `import { Effect } from "effect"\nimport { Repo, RepoLive } from "./repo.fun"\n\nuseRepo = (repo: Repo<Number>) =>\n  effect {\n    n <- repo.find("7")\n    => n + 1\n  }\n\nexport main =\n  effect {\n    repo <- Repo\n    n <- useRepo(repo)\n    => n\n  }\n  |> provide(RepoLive)`,
      }),
    );
    expect(
      result.success,
      result.diagnostics.map((d) => d.message).join("\n"),
    ).toBe(true);
  });

  it("keeps legacy forms working with type parameters", async () => {
    const source = `export service Repo<T> "custom/repo"\n  find: (id: String) => Effect<T>\n\nexport error Box<T extends String>(value: T)\n`;
    const result = await compile(source);
    expect(result.typescript).toContain("interface Repo$Shape<T>");
    expect(result.typescript).toContain('("custom/repo") {}');
    expect(result.typescript).toContain("interface Box<T extends string>");
    expect(format(source)).toBe(source);
    const checked = await Effect.runPromise(
      typeCheckSource(source, "legacy-generics.fun"),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);
  });

  it("supports constrained and multi-parameter generics with custom tags", async () => {
    const source = `export schema Item = {\n  id: Number\n}\n\nexport error Box<T extends Item> = {\n  value: T\n}\n\nexport service Repo<A, B> "custom/repo" = {\n  pair: () => Effect<{ a: A, b: B }>\n}`;
    const result = await compile(source);
    expect(result.typescript).toContain(
      'class Repo$Class<A, B> extends Context.Service<Repo$Class<any, any>, Repo$Shape<any, any>>()("custom/repo") {}',
    );
    expect(result.typescript).toContain("value: Item");
    const checked = await Effect.runPromise(
      typeCheckSource(source, "generic-multi.fun"),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);
  });

  it("formats and hovers generic declarations", () => {
    const source = format(
      `error Box<T extends String> = {\n  value: T\n}\nservice Repo<T> = {\n  get: () => Effect<T>\n}\n`,
    );
    expect(source).toContain("error Box<T extends String> = {");
    expect(source).toContain("service Repo<T> = {");
    expect(format(source)).toBe(source);
    expect(hoverAt(source, "Box")).toContain("error Box<T extends String> = {");
    expect(hoverAt(source, "Repo")).toContain("service Repo<T> = {");
  });
});
