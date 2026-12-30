import { describe, it, expect, vi } from "vitest";
import {
  findAutoImportCodeActions,
  findImportCodeActions,
  findRemoveUnusedImportsCodeActions,
} from "../src/lsp/imports.js";
import { Parser } from "../src/parser/parser.js";
import { FunkScriptLspServer } from "../src/lsp/index.js";
import * as path from "node:path";

describe("LSP Auto-Import and Remove Unused Imports Code Actions", () => {
  const uri = `file://${path.resolve(process.cwd(), "tests/fixtures/import-test.fun")}`;

  it("parses once to produce both import action kinds", () => {
    const source =
      'import { Console } from "effect"\nexport value = Ref.make(0)\n';
    const range = {
      start: { line: 1, character: 16 },
      end: { line: 1, character: 19 },
    };
    const parse = vi.spyOn(Parser.prototype, "parse");
    try {
      const actions = findImportCodeActions(source, uri, range);
      expect(
        actions.some((action) => action.title.includes("Add import { Ref }")),
      ).toBe(true);
      expect(
        actions.some((action) => action.title === "Remove all unused imports"),
      ).toBe(true);
      expect(parse).toHaveBeenCalledTimes(1);
    } finally {
      parse.mockRestore();
    }
  });

  describe("Auto-Import", () => {
    it("adds a separate import rather than deleting comments in an existing import", () => {
      const source =
        'import {\n  // logging\n  Console,\n  Ref\n} from "effect"\nexport value = Array.map\n';
      const actions = findAutoImportCodeActions(source, uri, {
        start: { line: 5, character: 16 },
        end: { line: 5, character: 21 },
      });
      const edit = actions[0]?.edit?.changes?.[uri]?.[0];
      expect(edit?.range.start).toEqual({ line: 5, character: 0 });
      expect(edit?.range.end).toEqual(edit?.range.start);
      expect(edit?.newText).toBe('import { Array } from "effect"\n');
    });
    it("suggests auto-importing an unimported Effect module into existing import", () => {
      const source = `
import { Console } from "effect"

export main =
  effect {
    r <- Ref.make(0)
    _ <- Console.log("Hello")
    => void
  }
`;
      // Cursor on Ref
      const actions = findAutoImportCodeActions(source, uri, {
        start: { line: 5, character: 9 },
        end: { line: 5, character: 12 },
      });

      expect(actions.length).toBe(1);
      expect(actions[0]!.title).toBe('Add import { Ref } from "effect"');
      expect(actions[0]!.kind).toBe("quickfix");
      const edit = actions[0]!.edit?.changes?.[uri]?.[0];
      expect(edit).toBeDefined();
      expect(edit?.newText).toBe('import { Console, Ref } from "effect"');
    });

    it("creates a new import line when no effect import exists yet", () => {
      const source = `
export main =
  effect {
    t <- Duration.seconds(5)
    => void
  }
`;
      // Cursor on Duration
      const actions = findAutoImportCodeActions(source, uri, {
        start: { line: 3, character: 9 },
        end: { line: 3, character: 17 },
      });

      expect(actions.length).toBe(1);
      expect(actions[0]!.title).toBe('Add import { Duration } from "effect"');
      const edit = actions[0]!.edit?.changes?.[uri]?.[0];
      expect(edit?.newText).toContain('import { Duration } from "effect"');
    });

    it("does not suggest import if symbol is already imported", () => {
      const source = `
import { Ref, Console } from "effect"

export main = Ref.make(0)
`;
      const actions = findAutoImportCodeActions(source, uri, {
        start: { line: 3, character: 14 },
        end: { line: 3, character: 17 },
      });

      expect(actions.length).toBe(0);
    });

    it("does not suggest import if symbol is declared locally in module", () => {
      const source = `
export schema Ref = {
  id: String
}

export makeRef = Ref({ id: "1" })
`;
      const actions = findAutoImportCodeActions(source, uri, {
        start: { line: 5, character: 17 },
        end: { line: 5, character: 20 },
      });

      expect(actions.length).toBe(0);
    });

    it("preserves as Alias and type modifiers when adding to an existing effect import", () => {
      const source = `
import { Console as C, type Scope } from "effect"

export main = (s: Scope) =>
  effect {
    r <- Ref.make(0)
    _ <- C.log("Hello")
    => r
  }
`;
      const actions = findAutoImportCodeActions(source, uri, {
        start: { line: 5, character: 9 },
        end: { line: 5, character: 12 },
      });

      expect(actions.length).toBe(1);
      const edit = actions[0]!.edit?.changes?.[uri]?.[0];
      expect(edit?.newText).toBe(
        'import { Console as C, Ref, type Scope } from "effect"',
      );
    });
  });

  describe("Remove Unused Imports", () => {
    it("does not offer edits that discard comments inside an import", () => {
      const source =
        'import {\n  // logging\n  Console,\n  // concurrency\n  Ref\n} from "effect"\nexport value = Console.log("ok")\n';
      const actions = findRemoveUnusedImportsCodeActions(source, uri, {
        start: { line: 0, character: 0 },
        end: { line: 5, character: 15 },
      });
      expect(actions).toEqual([]);
    });
    it("suggests removing an unused specifier from a partially used import", () => {
      const source = `
import { Console, Ref, Array } from "effect"

export main =
  effect {
    _ <- Console.log("Hello")
    => void
  }
`;
      // Cursor on the import line
      const actions = findRemoveUnusedImportsCodeActions(source, uri, {
        start: { line: 1, character: 5 },
        end: { line: 1, character: 15 },
      });

      const targeted = actions.find((a) =>
        a.title.includes("Remove unused import 'Ref, Array'"),
      );
      expect(targeted).toBeDefined();
      expect(targeted?.edit?.changes?.[uri]?.[0]?.newText).toBe(
        'import { Console } from "effect"',
      );

      const organize = actions.find(
        (a) => a.title === "Remove all unused imports",
      );
      expect(organize).toBeDefined();
      expect(organize?.kind).toBe("source.organizeImports");
    });

    it("deletes the entire import declaration when all specifiers are unused", () => {
      const source = `
import { Schedule } from "effect"
import { Console } from "effect"

export main = Console.log("Only console used")
`;
      // Cursor on line 1 (Schedule)
      const actions = findRemoveUnusedImportsCodeActions(source, uri, {
        start: { line: 1, character: 2 },
        end: { line: 1, character: 20 },
      });

      const removeSchedule = actions.find((a) =>
        a.title.includes('Remove unused import from "effect"'),
      );
      expect(removeSchedule).toBeDefined();
      const edit = removeSchedule?.edit?.changes?.[uri]?.[0];
      expect(edit?.newText).toBe("");
    });

    it("preserves as Alias and type modifiers when removing unused imports", () => {
      const source = `
import { Console as C, type Scope, Unused } from "effect"
import type { Duration, UnusedType } from "effect"

export main = (s: Scope, d: Duration.Duration) => C.log("hi")
`;
      const actions = findRemoveUnusedImportsCodeActions(source, uri, {
        start: { line: 1, character: 0 },
        end: { line: 2, character: 50 },
      });

      const organize = actions.find(
        (a) => a.title === "Remove all unused imports",
      );
      expect(organize).toBeDefined();
      const edits = organize?.edit?.changes?.[uri] ?? [];
      expect(edits).toHaveLength(2);
      expect(edits[0]!.newText).toBe(
        'import { Console as C, type Scope } from "effect"',
      );
      expect(edits[1]!.newText).toBe('import type { Duration } from "effect"');
    });
  });

  describe("LSP Server Integration", () => {
    it("provides auto-import and unused import actions via onCodeActionHandler", () => {
      const server = new FunkScriptLspServer();
      server.onInitializeHandler({
        capabilities: {},
        rootUri: `file://${process.cwd()}`,
      } as any);

      const docUri = `file://${process.cwd()}/test-server-import.fun`;
      const source = `
import { Console, UnusedModule } from "effect"

export main =
  effect {
    q <- Queue.unbounded()
    _ <- Console.log("Queue created")
    => void
  }
`;
      server.onDidOpenHandler({
        textDocument: {
          uri: docUri,
          languageId: "funkscript",
          version: 1,
          text: source,
        },
      });

      // 1. Cursor on Queue (line 5)
      const queueActions = server.onCodeActionHandler({
        textDocument: { uri: docUri },
        range: {
          start: { line: 5, character: 9 },
          end: { line: 5, character: 14 },
        },
        context: { diagnostics: [] },
      });

      const autoImportQueue = queueActions.find(
        (a) => a.title === 'Add import { Queue } from "effect"',
      );
      expect(autoImportQueue).toBeDefined();

      // 2. Cursor on import line (line 1)
      const importActions = server.onCodeActionHandler({
        textDocument: { uri: docUri },
        range: {
          start: { line: 1, character: 0 },
          end: { line: 1, character: 10 },
        },
        context: { diagnostics: [] },
      });

      const removeUnused = importActions.find((a) =>
        a.title.includes("Remove unused import"),
      );
      expect(removeUnused).toBeDefined();
    });
  });
});

it("offers only real Effect root exports, including implicit namespaces", async () => {
  const effect = await import("effect");
  const { EFFECT_MODULE_EXPORTS, EFFECT_BUILTIN_MODULES } =
    await import("../src/effect-modules.js");
  for (const name of EFFECT_MODULE_EXPORTS)
    expect(name in effect, name).toBe(true);
  for (const name of EFFECT_BUILTIN_MODULES)
    expect(EFFECT_MODULE_EXPORTS.has(name)).toBe(true);
  const actions = (name: string) =>
    findAutoImportCodeActions(
      "export a = " + name + ".foo()",
      "file:///test.fun",
      { start: { line: 0, character: 12 }, end: { line: 0, character: 13 } },
    );
  expect(actions("Either")).toEqual([]);
  expect(actions("FiberMap")[0]?.title).toContain("FiberMap");
});

it.each([
  'import * as Effect from "effect/Effect"',
  'import Effect from "other"',
  'import { Foo as Effect } from "other"',
])("avoids a second binding after %s", (decl) => {
  expect(
    findAutoImportCodeActions(
      decl + "\nexport x = Effect.foo()",
      "file:///imports.fun",
      { start: { line: 1, character: 12 }, end: { line: 1, character: 13 } },
    ),
  ).toEqual([]);
});
it("never imports a member name", () => {
  expect(
    findAutoImportCodeActions("export x = obj.Effect", "file:///imports.fun", {
      start: { line: 0, character: 16 },
      end: { line: 0, character: 17 },
    }),
  ).toEqual([]);
});

it("routes HTTP companions to effect/http and reuses an existing import", async () => {
  const { COMPANION_IMPORT_SOURCE } =
    await import("../src/compiler/pipelines/catalog.js");
  const http = await import("effect/http");
  const uri = "file:///http.fun";
  for (const [name, source] of Object.entries(COMPANION_IMPORT_SOURCE)) {
    expect(name in http).toBe(true);
    const action = findAutoImportCodeActions(
      "export x = " + name + ".foo()",
      uri,
      { start: { line: 0, character: 12 }, end: { line: 0, character: 13 } },
    )[0]!;
    expect(action.edit?.changes?.[uri]![0]!.newText).toBe(
      `import { ${name} } from "${source}"\n`,
    );
  }
  const action = findAutoImportCodeActions(
    'import { Headers } from "effect/http"\nexport x = HttpClient.foo()',
    uri,
    { start: { line: 1, character: 12 }, end: { line: 1, character: 13 } },
  )[0]!;
  expect(action.edit?.changes?.[uri]![0]!.newText).toBe(
    'import { Headers, HttpClient } from "effect/http"',
  );
});

it.each([
  "item.foo",
  "{ foo: 1 }",
  "(foo: Number) => foo",
  "() =>\n  foo = 1\n  => foo",
])("ignores non-import references in %s", (expr) => {
  const actions = findRemoveUnusedImportsCodeActions(
    'import { foo } from "lib"\nexport x = ' + expr,
    "file:///imports.fun",
    { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } },
  );
  expect(actions.map((a) => a.title)).toContain("Remove all unused imports");
});
it.each([
  "foo.bar",
  "{ foo }",
  "(n: Number) => foo(n)",
  "() =>\n  foo = foo(1)\n  => foo",
])("retains real references in %s", (expr) => {
  expect(
    findRemoveUnusedImportsCodeActions(
      'import { foo } from "lib"\nexport x = ' + expr,
      "file:///imports.fun",
      { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } },
    ),
  ).toEqual([]);
});

it.each([
  "ts { export const result = foo() }",
  "export result = ts { foo() }",
  "as { const result = foo() }",
])("keeps imports used by %s", (body) => {
  const uri = "file:///embedded.fun";
  const actions = findRemoveUnusedImportsCodeActions(
    'import { foo, unused } from "lib"\n' + body,
    uri,
    { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } },
  );
  expect(actions[0]?.edit?.changes?.[uri]?.[0]?.newText).toBe(
    'import { foo } from "lib"',
  );
});

it("counts only the root of a qualified type as an imported name", () => {
  const uri = "file:///types.fun";
  const source =
    'import type { Foo, Bar } from "lib"\nexport x = (n: Bar.Foo) => n';
  const actions = findRemoveUnusedImportsCodeActions(source, uri, {
    start: { line: 0, character: 0 },
    end: { line: 0, character: 1 },
  });
  expect(actions[0]?.edit?.changes?.[uri]?.[0]?.newText).toBe(
    'import type { Bar } from "lib"',
  );
});
it("ignores comments and literal text in TypeScript while retaining template expressions", () => {
  const uri = "file:///embedded.fun";
  const source =
    'import { foo, bar, unused } from "lib"\nts { export const result = `unused ${foo()} ${bar()}`; // unused\n }';
  const actions = findRemoveUnusedImportsCodeActions(source, uri, {
    start: { line: 0, character: 0 },
    end: { line: 0, character: 1 },
  });
  expect(actions[0]?.edit?.changes?.[uri]?.[0]?.newText).toBe(
    'import { foo, bar } from "lib"',
  );
});
