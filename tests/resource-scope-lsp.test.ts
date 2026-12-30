import { describe, expect, it, vi } from "vitest";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { FunkScriptLspServer } from "../dist/lsp/server.js";

describe("resource scope diagnostics in the language server", () => {
  it("reports a resource returned inside a record", async () => {
    const server = new FunkScriptLspServer();
    const uri = pathToFileURL(resolve("worker-resource-scope.fun")).href;
    const events: Array<{ diagnostics: Array<{ code?: string | number }> }> =
      [];
    server.on("diagnostics", (event) => events.push(event));
    try {
      server.onDidOpenHandler({
        textDocument: {
          uri,
          languageId: "funkscript",
          version: 1,
          text: `import { Effect } from "effect"
export work = effect {
  value <- Effect.acquireRelease(Effect.succeed({ fd: 1 }), (_) => Effect.void)
  => { handle: value }
}`,
        },
      });
      await vi.waitFor(
        () =>
          expect(
            events.some((event) =>
              event.diagnostics.some(
                (diagnostic) =>
                  diagnostic.code === "FS_PREMATURE_FINALIZER_CLOSE" ||
                  diagnostic.code === "PREMATURE_FINALIZER_CLOSE",
              ),
            ),
          ).toBe(true),
        { timeout: 20000 },
      );
    } finally {
      server.dispose();
    }
  }, 30000);

  it("follows unsaved namespace imports and re-exports", async () => {
    const server = new FunkScriptLspServer();
    const uri = (name: string) => pathToFileURL(resolve("src", name)).href;
    const events: Array<{
      uri: string;
      diagnostics: Array<{ code?: string | number }>;
    }> = [];
    server.on("diagnostics", (event) => events.push(event));
    try {
      for (const [name, text] of [
        [
          "resource-provider.fun",
          'import { Effect } from "effect"\nexport open = () => Effect.acquireRelease(Effect.succeed({ fd: 1 }), (_) => Effect.void)',
        ],
        [
          "resource-barrel.fun",
          'export { open as acquire } from "./resource-provider.fun"',
        ],
        [
          "resource-consumer.fun",
          'import * as Database from "./resource-barrel.fun"\nexport work = effect {\n  value <- Database.acquire()\n  => { handle: value }\n}',
        ],
      ] as const) {
        server.onDidOpenHandler({
          textDocument: {
            uri: uri(name),
            languageId: "funkscript",
            version: 1,
            text,
          },
        });
      }
      await vi.waitFor(
        () =>
          expect(
            events.some(
              (event) =>
                event.uri === uri("resource-consumer.fun") &&
                event.diagnostics.some(
                  (diagnostic) =>
                    diagnostic.code === "FS_PREMATURE_FINALIZER_CLOSE" ||
                    diagnostic.code === "PREMATURE_FINALIZER_CLOSE",
                ),
            ),
          ).toBe(true),
        { timeout: 20000 },
      );
    } finally {
      server.dispose();
    }
  }, 30000);
});
