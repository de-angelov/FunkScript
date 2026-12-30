import * as Effect from "effect/Effect";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { typeCheckSource } from "../src/compiler/check.js";
import { toLspDiagnostic } from "../src/lsp/diagnostic-presentation.js";
import { FunkScriptLspServer } from "../src/lsp/server.js";
import { validateSyntax } from "../src/lsp/validation.js";

function open(
  server: FunkScriptLspServer,
  uri: string,
  text: string,
  version: number,
) {
  server.onDidOpenHandler({
    textDocument: { uri, text, version, languageId: "funkscript" },
  });
}

describe("diagnostic repair actions", () => {
  it.each([
    ["===", "@="],
    ["!==", "@!"],
  ])(
    "preserves reference comparison in the %s quick fix",
    (operator, replacement) => {
      const server = new FunkScriptLspServer();
      const uri = pathToFileURL(resolve("repair-identity.fun")).href;
      const source = `export compare = (left: Unknown, right: Unknown) => left ${operator} right`;
      try {
        open(server, uri, source, 1);
        const diagnostic = validateSyntax(source, uri, 1).diagnostics[0]!;
        const actions = server.onCodeActionHandler({
          textDocument: { uri },
          range: diagnostic.range,
          context: { diagnostics: [diagnostic] },
        });
        expect(
          actions.find((action) => action.kind === "quickfix")?.edit
            ?.documentChanges?.[0],
        ).toMatchObject({
          edits: [{ newText: replacement }],
        });
      } finally {
        server.dispose();
      }
    },
  );
  it.each(["let", "const"])(
    "offers to remove the redundant %s keyword",
    (keyword) => {
      const server = new FunkScriptLspServer();
      const uri = pathToFileURL(resolve("repair-binding.fun")).href;
      const source = `${keyword} value = 42`;
      try {
        open(server, uri, source, 1);
        const diagnostic = validateSyntax(source, uri, 1).diagnostics[0]!;
        const actions = server.onCodeActionHandler({
          textDocument: { uri },
          range: diagnostic.range,
          context: { diagnostics: [diagnostic] },
        });
        expect(
          actions.find((action) => action.title.includes(`Remove '${keyword}'`))
            ?.edit?.documentChanges,
        ).toEqual([
          {
            textDocument: { uri, version: 1 },
            edits: [
              {
                range: {
                  start: { line: 0, character: 0 },
                  end: { line: 0, character: keyword.length + 1 },
                },
                newText: "",
              },
            ],
          },
        ]);
      } finally {
        server.dispose();
      }
    },
  );

  it("returns the versioned quick fix through the language-server worker", async () => {
    const { FunkScriptLspServer: BuiltServer } =
      await import("../dist/lsp/server.js");
    const server = new BuiltServer();
    const uri = pathToFileURL(resolve("repair-worker.fun")).href;
    const source = "export allowed = true && false";
    const published: any[] = [];
    server.on("diagnostics", (event) => published.push(event));
    try {
      server.onInitializeHandler({
        processId: null,
        rootUri: null,
        capabilities: {
          workspace: { workspaceEdit: { documentChanges: true } },
        },
      });
      server.onDidOpenHandler({
        textDocument: {
          uri,
          text: source,
          version: 3,
          languageId: "funkscript",
        },
      });
      const diagnostic = published
        .flatMap((event) => event.diagnostics)
        .find((item: any) => item.data?.documentVersion === 3);
      expect(diagnostic).toBeDefined();
      const response = await server.handleMessage({
        jsonrpc: "2.0",
        id: 1,
        method: "textDocument/codeAction",
        params: {
          textDocument: { uri },
          range: diagnostic.range,
          context: { diagnostics: [diagnostic] },
        },
      });
      const actions = (response as { result: any[] }).result;
      const fix = actions.find((action) =>
        action.title.includes("Replace '&&'"),
      );
      expect(fix?.edit?.documentChanges?.[0]?.textDocument).toEqual({
        uri,
        version: 3,
      });
      expect(fix?.edit?.documentChanges?.[0]?.edits?.[0]?.newText).toBe("and");
      server.onInitializeHandler({
        processId: null,
        rootUri: null,
        capabilities: {},
      });
      const unsupported = await server.handleMessage({
        jsonrpc: "2.0",
        id: 2,
        method: "textDocument/codeAction",
        params: {
          textDocument: { uri },
          range: diagnostic.range,
          context: { diagnostics: [diagnostic] },
        },
      });
      expect(
        (unsupported as { result: any[] }).result.some((action) =>
          action.title.includes("Replace '&&'"),
        ),
      ).toBe(false);
    } finally {
      server.dispose();
    }
  }, 20000);
  it("offers a versioned quick fix from a syntax diagnostic and rejects stale or tampered edits", () => {
    const server = new FunkScriptLspServer();
    const uri = pathToFileURL(resolve("repair-boolean.fun")).href;
    const source = "export allowed = true && false";
    try {
      open(server, uri, source, 1);
      const diagnostic = validateSyntax(source, uri, 1).diagnostics[0]!;
      const actions = server.onCodeActionHandler({
        textDocument: { uri },
        range: diagnostic.range,
        context: { diagnostics: [diagnostic] },
      });
      const fix = actions.find(
        (action) =>
          action.kind === "quickfix" && action.title.includes("Replace '&&'"),
      );
      expect(fix?.edit?.documentChanges).toEqual([
        {
          textDocument: { uri, version: 1 },
          edits: [
            {
              range: {
                start: { line: 0, character: 22 },
                end: { line: 0, character: 24 },
              },
              newText: "and",
            },
          ],
        },
      ]);

      const forged = structuredClone(diagnostic);
      forged.data.repairHints[0].edits[0].replacement = "unsafe";
      const safe = server
        .onCodeActionHandler({
          textDocument: { uri },
          range: forged.range,
          context: { diagnostics: [forged] },
        })
        .find((action) => action.title.includes("Replace '&&'"));
      expect(safe).toBeUndefined();
      const wrongFile = structuredClone(diagnostic);
      wrongFile.data.repairHints[0].edits[0].file = "/tmp/unrelated.fun";
      expect(
        server
          .onCodeActionHandler({
            textDocument: { uri },
            range: wrongFile.range,
            context: { diagnostics: [wrongFile] },
          })
          .some((action) => action.title.includes("Replace '&&'")),
      ).toBe(false);
      server.onDidChangeHandler({
        textDocument: { uri, version: 2 },
        contentChanges: [{ text: source.replace("&&", "and") }],
      });
      const stale = server.onCodeActionHandler({
        textDocument: { uri },
        range: diagnostic.range,
        context: { diagnostics: [diagnostic] },
      });
      expect(
        stale.some((action) => action.title.includes("Replace '&&'")),
      ).toBe(false);
    } finally {
      server.dispose();
    }
  });

  it("offers a versioned primitive type quick fix at the nested type token", () => {
    const server = new FunkScriptLspServer();
    const uri = pathToFileURL(resolve("repair-primitive.fun")).href;
    const source = 'export values: Array<string> = ["string"]';
    try {
      open(server, uri, source, 5);
      const [diagnostic] = validateSyntax(source, uri, 5).diagnostics;
      const fix = server
        .onCodeActionHandler({
          textDocument: { uri },
          range: diagnostic!.range,
          context: { diagnostics: [diagnostic!] },
        })
        .find(
          (action) =>
            action.kind === "quickfix" &&
            action.title === "Replace 'string' with 'String'",
        );
      const character = source.indexOf("string");
      expect(fix?.edit?.documentChanges).toEqual([
        {
          textDocument: { uri, version: 5 },
          edits: [
            {
              range: {
                start: { line: 0, character },
                end: { line: 0, character: character + "string".length },
              },
              newText: "String",
            },
          ],
        },
      ]);
    } finally {
      server.dispose();
    }
  });

  it("keeps Effect-bind hints as guidance when the expression type is not verified", async () => {
    const server = new FunkScriptLspServer();
    const file = resolve("repair-effect.fun");
    const uri = pathToFileURL(file).href;
    const source = `import { Effect } from "effect"
export eff = effect {
  Effect.log("starting")
  => 42
}`;
    try {
      open(server, uri, source, 4);
      const result = await Effect.runPromise(typeCheckSource(source, file));
      const item = result.diagnostics.find((diagnostic) =>
        diagnostic.message.includes("Non-final bare expression"),
      );
      expect(item).toBeDefined();
      const diagnostic = toLspDiagnostic(item!, source, 4);
      expect(
        diagnostic.data.repairHints.some(
          (hint: any) => hint.kind === "discard-effect-bind",
        ),
      ).toBe(true);
      const fix = server
        .onCodeActionHandler({
          textDocument: { uri },
          range: diagnostic.range,
          context: { diagnostics: [diagnostic] },
        })
        .find(
          (action) =>
            action.kind === "quickfix" && action.title.includes("discard"),
        );
      expect(fix).toBeUndefined();
      const corrected = source.replace(
        'Effect.log("starting")',
        '_ <- Effect.log("starting")',
      );
      const checked = await Effect.runPromise(typeCheckSource(corrected, file));
      expect(checked.success).toBe(true);
    } finally {
      server.dispose();
    }
  });
});
