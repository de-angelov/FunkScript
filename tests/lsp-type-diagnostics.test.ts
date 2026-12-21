import { describe, expect, it, vi } from "vitest";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { Effect } from "effect";
import { FunkScriptLspServer } from "../src/lsp/server.js";
import { ParsedDocumentCache } from "../src/lsp/parsed-documents.js";
import { validateFunkScript } from "../src/lsp/validation.js";
import {
  typeCheckVirtualFiles,
  createTypeCheckCache,
} from "../src/compiler/check.js";
import { TypeScriptCompilationContext } from "../src/compiler/typescript-context.js";
import { withTypeScript7Probe } from "../src/compiler/typescript7-probe.js";

describe("LSP TypeScript diagnostics", () => {
  it("invalidates cached validation when an imported buffer changes", () => {
    const file = path.resolve("validation-consumer.fun");
    const uri = pathToFileURL(file).href;
    const dependency = path.resolve("validation-model.fun");
    const cache = new ParsedDocumentCache();
    const source = `import { value } from "./validation-model.fun"
export label = () => "Value: {value}"`;
    const validate = (model: string) =>
      validateFunkScript(source, uri, 1, cache, new Map([[dependency, model]]));
    expect(validate('export value = "ready"')).toEqual([]);
    expect(validate('export value = "ready"')).toEqual([]);
    expect(validate("export value = { count: 2 }")).toEqual([
      expect.objectContaining({ code: "FS_STRING_CONVERSION" }),
    ]);
  });
  it("maps generic constraint errors to FunkScript and clears them after an edit", async () => {
    const server = new FunkScriptLspServer();
    const uri = pathToFileURL(path.resolve("lsp-generics.fun")).href;
    const events: any[] = [];
    server.on("diagnostics", (event) => events.push(event));
    const source = `ts { type Client = { close: () => void } }
export connect = <A extends Client>(factory: () => A) => factory()
export bad = connect(() => "bad")`;
    try {
      server.onDidOpenHandler({
        textDocument: {
          uri,
          languageId: "funkscript",
          version: 1,
          text: source,
        },
      });
      await vi.waitFor(
        () => {
          const diagnostic = events
            .flatMap((event) => event.diagnostics)
            .find((d: any) => d.code === "TS2322");
          expect(diagnostic).toBeDefined();
          expect(diagnostic.range.start.line).toBe(2);
        },
        { timeout: 20000 },
      );
      server.onDidChangeHandler({
        textDocument: { uri, version: 2 },
        contentChanges: [
          { text: source.replace('"bad"', "{ close: () => {} }") },
        ],
      });
      await vi.waitFor(
        () => {
          expect(
            events.filter(
              (event) => event.version === 2 && event.diagnostics.length === 0,
            ).length,
          ).toBeGreaterThanOrEqual(2);
        },
        { timeout: 20000 },
      );
    } finally {
      server.dispose();
    }
  }, 45000);

  it("publishes one FunkScript diagnostic without generated locations", async () => {
    const server = new FunkScriptLspServer();
    const uri = pathToFileURL(path.resolve("lsp-single-frame.fun")).href;
    const events: any[] = [];
    server.on("diagnostics", (event) => events.push(event));
    const source = `export add = (a: Number, b: Number): Number => a + b

export bad: Number = "not a number"`;
    try {
      server.onDidOpenHandler({
        textDocument: {
          uri,
          languageId: "funkscript",
          version: 1,
          text: source,
        },
      });
      await vi.waitFor(
        () => {
          const diagnostic = events
            .flatMap((event) => event.diagnostics)
            .find((item: any) => item.code === "TS2322");
          expect(diagnostic).toBeDefined();
          expect(diagnostic.source).toBe("funkscript");
          expect(diagnostic.range).toEqual({
            start: { line: 2, character: 7 },
            end: { line: 2, character: 10 },
          });
          expect(diagnostic.message).not.toMatch(/\.ts:\d+:\d+/);
          expect(diagnostic.relatedInformation).toBeUndefined();
        },
        { timeout: 40000 },
      );
    } finally {
      server.dispose();
    }
  }, 60000);

  it("rechecks an open caller when its imported document changes", async () => {
    const server = new FunkScriptLspServer();
    const dependency = pathToFileURL(path.resolve("lsp-dependency.fun")).href;
    const caller = pathToFileURL(path.resolve("lsp-caller.fun")).href;
    const events: any[] = [];
    server.on("diagnostics", (event) => events.push(event));
    try {
      server.onDidOpenHandler({
        textDocument: {
          uri: dependency,
          languageId: "funkscript",
          version: 1,
          text: "export accept = (value: Number) => value",
        },
      });
      server.onDidOpenHandler({
        textDocument: {
          uri: caller,
          languageId: "funkscript",
          version: 1,
          text: 'import { accept } from "./lsp-dependency.js"\nexport result = accept(1)',
        },
      });
      await vi.waitFor(
        () =>
          expect(
            events.filter((event) => event.uri === caller).length,
          ).toBeGreaterThanOrEqual(2),
        { timeout: 20000 },
      );
      server.onDidChangeHandler({
        textDocument: { uri: dependency, version: 2 },
        contentChanges: [{ text: "export accept = (value: String) => value" }],
      });
      await vi.waitFor(
        () => {
          const diagnostic = events
            .filter((event) => event.uri === caller)
            .flatMap((event) => event.diagnostics)
            .find((item: any) => item.code === "TS2345");
          expect(diagnostic?.range.start.line).toBe(1);
        },
        { timeout: 20000 },
      );
    } finally {
      server.dispose();
    }
  }, 45000);

  it("reuses unaffected compilation output across edits", async () => {
    const cache = createTypeCheckCache();
    const files = {
      "modA.fun": "export num = 42\nexport getNum = () => num",
      "modB.fun":
        'import { getNum } from "./modA.js"\nexport result = getNum()',
    };

    const options = { cache, compilerOptions: { rootDir: process.cwd() } };
    const firstResult = await Effect.runPromise(
      typeCheckVirtualFiles(files, options),
    );

    expect(firstResult.success, firstResult.formattedOutput).toBe(true);
    const sourceA = path.resolve("modA.fun");
    const sourceB = path.resolve("modB.fun");
    const cachedA = cache.compiledFiles.get(sourceA);
    const cachedB = cache.compiledFiles.get(sourceB);
    expect(cachedA).toBeDefined();
    expect(cachedB).toBeDefined();

    // Warm edit on modB only
    const updatedFiles = {
      ...files,
      "modB.fun":
        'import { getNum } from "./modA.js"\nexport result = getNum() + 1',
    };
    const secondResult = await Effect.runPromise(
      typeCheckVirtualFiles(updatedFiles, options),
    );

    expect(secondResult.success, secondResult.formattedOutput).toBe(true);
    expect(cache.compiledFiles.get(sourceA)).toBe(cachedA);
    expect(cache.compiledFiles.get(sourceB)).not.toBe(cachedB);
    expect(cache.compiledFiles.get(sourceB)?.compiled.typescript).toContain(
      "getNum() + 1",
    );
  });

  it("loads ts-reset in compiler probes and types JSON.parse as unknown", () => {
    const context = new TypeScriptCompilationContext("test-reset.fun");
    const source =
      'export const parsed = JSON.parse("[]"); export const bad = parsed.foo;';
    const type = withTypeScript7Probe(
      context,
      source,
      (file, checker, program) => {
        expect(
          program.getSourceFile(path.resolve("__funkscript_ts_reset__.d.ts")),
        ).toBeDefined();
        const parsed = checker.getTypeAtPosition(
          file.fileName,
          source.indexOf("parsed"),
        );
        return parsed && checker.typeToString(parsed);
      },
    );
    expect(type).toBe("unknown");
  });

  it("loads JSX intrinsics in compiler probes for .funx files", () => {
    const context = new TypeScriptCompilationContext("test-widget.funx");
    const diagnostics = withTypeScript7Probe(
      context,
      'export const View = () => <div className="container"><span>Hello</span></div>;',
      (file, _checker, program) => {
        expect(
          program.getSourceFile(
            path.resolve("__funkscript_jsx_intrinsics__.d.ts"),
          ),
        ).toBeDefined();
        expect(
          program.getSourceFile(path.resolve("__funkscript_ts_reset__.d.ts")),
        ).toBeDefined();
        return program.getSemanticDiagnostics(file.fileName);
      },
    );
    expect(diagnostics).toEqual([]);
  });

  it("verifies JSON.parse returns unknown rather than any in LSP diagnostics", async () => {
    const server = new FunkScriptLspServer();
    const uri = pathToFileURL(path.resolve("lsp-json-parse.fun")).href;
    const events: any[] = [];
    server.on("diagnostics", (event) => events.push(event));
    const source = `export parsed = ts { JSON.parse("[]") }\nexport bad = parsed.foo`;
    try {
      server.onDidOpenHandler({
        textDocument: {
          uri,
          languageId: "funkscript",
          version: 1,
          text: source,
        },
      });
      await vi.waitFor(
        () => {
          const diagnostic = events
            .flatMap((event) => event.diagnostics)
            .find(
              (d: any) =>
                d.message.includes("'parsed' is of type 'unknown'") ||
                String(d.code) === "18046",
            );
          expect(diagnostic).toBeDefined();
          expect(diagnostic.message).toContain("unknown");
        },
        { timeout: 20000 },
      );
    } finally {
      server.dispose();
    }
  }, 30000);

  it("resolves JSX elements cleanly in .funx files in LSP diagnostics without errors", async () => {
    const server = new FunkScriptLspServer();
    const uri = pathToFileURL(path.resolve("lsp-clean-jsx.funx")).href;
    const events: any[] = [];
    server.on("diagnostics", (event) => events.push(event));
    const source = `export View = () => <div className="container"><span>Hello FunkScript</span></div>`;
    try {
      server.onDidOpenHandler({
        textDocument: {
          uri,
          languageId: "funkscriptx",
          version: 1,
          text: source,
        },
      });
      await vi.waitFor(
        () => {
          const fileEvents = events.filter((e) => e.uri === uri);
          expect(fileEvents.length).toBeGreaterThanOrEqual(1);
          const diagnostics = fileEvents.flatMap((e) => e.diagnostics);
          expect(diagnostics).toHaveLength(0);
        },
        { timeout: 10000 },
      );
    } finally {
      server.dispose();
    }
  });
});
