import { describe, expect, it } from "vitest";
import * as path from "node:path";
import { Effect, Schema } from "effect";
import { compileString } from "../src/compiler.js";
import { format } from "../src/formatter/index.js";
import { findHover } from "../src/lsp/hover.js";
import { findFoldingRanges } from "../src/lsp/folding.js";
import {
  typeCheckSource,
  typeCheckVirtualFiles,
} from "../src/compiler/check.js";
import { execute } from "./helpers/index.js";

const compile = (source: string) =>
  Effect.runPromise(compileString(source, "unified.fun"));

function hoverAt(source: string, word: string, occurrence = 0): string {
  const pattern = new RegExp(`\\b${word}\\b`, "g");
  let match: RegExpExecArray | null = null;
  for (let index = 0; index <= occurrence; index++) {
    match = pattern.exec(source);
    if (!match) throw new Error(`missing ${word} #${occurrence}`);
  }
  const before = source.slice(0, match!.index);
  const line = before.split("\n").length - 1;
  const character = match!.index - before.lastIndexOf("\n") - 1;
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

  it("compiles multi-line and single-line error bodies identically", async () => {
    const multiline = await compile(`error UserNotFound = {\n  id: Number\n}`);
    const inline = await compile(`error UserNotFound = { id: Number }`);
    expect(multiline.typescript).toBe(inline.typescript);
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

  it("rejects the legacy error and service bodies", async () => {
    await expect(compile(`error NotFound(id: String)`)).rejects.toThrow(
      /use a braced body/,
    );
    await expect(
      compile(`service Greeter\n  greet: (name: String) => Effect<String>`),
    ).rejects.toThrow(/use a braced body/);
  });

  it("requires a comma or newline between declaration fields", async () => {
    await expect(compile("error E = { a: String b: String }")).rejects.toThrow(
      /Expected ',' or newline between error fields/,
    );
    await expect(
      compile("service S = { a: () => String b: () => String }"),
    ).rejects.toThrow(/Expected ',' or newline between service fields/);
    await expect(compile("service S = {} value = 1")).rejects.toThrow(
      /Expected newline after service declaration/,
    );

    await expect(
      compile(`error E = { a: String, b: String, }
service S = {
  a: () => String
  b: () => String,
}`),
    ).resolves.toHaveProperty("typescript");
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

  it("resolves unannotated layer parameters from the service contract", () => {
    const source = `export service Greeter = {\n  greet: (who: String) => Effect<String>\n}\n\nexport Live = Greeter {\n  greet: (who) => Effect.succeed(who)\n}`;
    expect(hoverAt(source, "who", 1)).toContain("who: String");
  });

  it("hovers declarations with the canonical braced syntax", () => {
    const source = `export error NotFound = { id: String }\n\nexport service Greeter = {\n  greet: (name: String) => Effect<String>\n}`;
    expect(hoverAt(source, "NotFound")).toContain("export error NotFound = {");
    expect(hoverAt(source, "Greeter")).toContain("export service Greeter = {");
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
    expect(result.typescript).toContain("const Box = <T extends string>(");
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
    expect(looseDiagnostics[0]!.diagnosticCode).toBe(
      "FS_UNCONSTRAINED_GENERIC_ERROR",
    );
    expect(looseDiagnostics[0]!.message).toContain(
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
    expect(contractDiagnostics[0]!.message).toContain(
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

  it("allows monomorphic recursive tagged unions and rejects generic recursive tagged unions as generic error constraints", async () => {
    const tree = "export schema Tree = | Branch(tree: Tree) | Leaf";
    const monomorphic = await compile(
      `${tree}\nexport error Failed<T extends Tree> = { value: T }`,
    );
    expect(monomorphic.typescript).toContain(
      "export const Tree: Schema.Codec<Tree, unknown> = Schema.TaggedUnion({",
    );

    const genericTree =
      "export schema Tree<A> = | Branch(tree: Tree<A>) | Leaf(value: A)";
    await expect(
      compile(
        `${genericTree}\nexport error Failed<T extends Tree<String>> = { value: T }`,
      ),
    ).rejects.toThrow(/not a runtime schema-backed type/);
    const sources = {
      "src/tree.fun": genericTree,
      "src/barrel.fun": 'export { Tree as Alias } from "./tree.fun"',
      "src/main.fun": `import { Alias } from "./barrel.fun"
export error Failed<T extends Alias<String>> = { value: T }`,
    };
    const virtualSources = new Map(
      Object.entries(sources).map(([file, source]) => [
        path.resolve(file),
        source,
      ]),
    );
    await expect(
      Effect.runPromise(
        compileString(sources["src/main.fun"], "src/main.fun", {
          virtualSources,
        }),
      ),
    ).rejects.toThrow(/not a runtime schema-backed type/);
    const checked = await Effect.runPromise(typeCheckVirtualFiles(sources));
    expect(checked.diagnostics).toContainEqual(
      expect.objectContaining({
        diagnosticCode: "FS_UNCONSTRAINED_GENERIC_ERROR",
      }),
    );
  });

  it("validates indexed fields using their record constraints", async () => {
    const source = `export error Payload<T extends { id: Number }> = { ids: Array<T["id"]> }`;
    const checked = await Effect.runPromise(
      typeCheckSource(source, "generic-error-indexed-field.fun"),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);
    const mod = await execute(source);
    const decode = Schema.decodeUnknownSync(mod.Payload$Class);
    expect(decode({ _tag: "Payload", ids: [1] })).toMatchObject({ ids: [1] });
    expect(() => decode({ _tag: "Payload", ids: ["invalid"] })).toThrow();
    await expect(
      compile(`schema Item = { id: Number }
error Payload<T extends Item> = { id: T["id"] }`),
    ).rejects.toThrow(/not a runtime schema-backed type/);
  });

  it("preserves native error members and the typed Effect failure channel", async () => {
    const source = `export error Failed<T extends String> = { value: T }
export message = Failed({ value: "bad" }).message
export fail = (): Effect<Number, Failed<String>> =>
  effect {
    _ <- Failed({ value: "bad" })
    => 0
  }
export recovered = fail() |> Effect.catchTag("Failed", (failure) => Effect.succeed(failure.value))
`;
    const checked = await Effect.runPromise(
      typeCheckSource(source, "generic-error-yieldable.fun"),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);
    const mod = await execute(source);
    await expect(Effect.runPromise(mod.recovered)).resolves.toBe("bad");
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
    expect(diagnostics[0]!.diagnosticCode).toBe(
      "FS_GENERIC_SERVICE_DIRECT_CALL",
    );
    expect(diagnostics[0]!.message).toContain("untyped instance");
    expect(diagnostics[0]!.suggestedAction).toContain("repo <- Repo");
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
    expect(diagnostics[0]!.file).toContain("main.fun");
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
    expect(diagnostics[0]!.message).toContain("AliasedRepo");
  });

  it("allows Effect tag helpers on generic services", async () => {
    const result = await Effect.runPromise(
      typeCheckVirtualFiles({
        "src/repo.fun": `export service Repo<T> = { find: () => Effect<T> }
export repo = Repo.of({ find: () => Effect.succeed(1) })`,
        "src/barrel.fun": 'export { Repo as AliasedRepo } from "./repo.fun"',
        "src/main.fun": `import { AliasedRepo as ImportedRepo } from "./barrel.fun"
export imported = ImportedRepo.of({ find: () => Effect.succeed(2) })
export tag = ImportedRepo.pipe((value) => value)`,
      }),
    );
    expect(result.success, result.formattedOutput).toBe(true);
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

  it("supports type parameters on the canonical braced form", async () => {
    const source = `export service Repo<T> "custom/repo" = {\n  find: (id: String) => Effect<T>\n}\n\nexport error Box<T extends String> = {\n  value: T\n}\n`;
    const result = await compile(source);
    expect(result.typescript).toContain("interface Repo$Shape<T>");
    expect(result.typescript).toContain('("custom/repo") {}');
    expect(result.typescript).toContain("interface Box<T extends string>");
    expect(format(source)).toBe(source);
    const checked = await Effect.runPromise(
      typeCheckSource(source, "generic-forms.fun"),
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
