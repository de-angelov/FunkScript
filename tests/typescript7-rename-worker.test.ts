import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { expect, it, vi } from "vitest";

it("keeps the existing rename authoritative while optionally comparing TS7 edits", async () => {
  const root = mkdtempSync(join(tmpdir(), "funkscript-ts7-rename-worker-"));
  const fun = pathToFileURL(join(root, "lib.fun")).href;
  const app = pathToFileURL(join(root, "app.ts")).href;
  const funText = "export value = 1\n";
  const appText =
    'import { value as local } from "./lib.js";\nconsole.log(local);\n';
  writeFileSync(join(root, "lib.fun"), funText);
  writeFileSync(join(root, "app.ts"), appText);
  const worker = new Worker(
    new URL("../dist/lsp/rename-worker.js", import.meta.url),
    {
      env: { ...process.env, FUNKSCRIPT_TS7_RENAME_PARITY: "1" },
    },
  );
  const messages: Array<Record<string, unknown>> = [];
  worker.on("message", (message) => messages.push(message));
  try {
    worker.postMessage({
      id: 1,
      method: "rename",
      roots: [pathToFileURL(root).href],
      documents: [
        { uri: fun, text: funText, languageId: "funscript", version: 1 },
        { uri: app, text: appText, languageId: "typescript", version: 1 },
      ],
      params: {
        textDocument: { uri: fun },
        position: { line: 0, character: 8 },
        newName: "amount",
      },
    });
    await vi.waitFor(
      () =>
        expect(
          messages.some((message) => message.id === 1 && "result" in message),
        ).toBe(true),
      { timeout: 15000 },
    );
    const authoritative = messages.find(
      (message) => message.id === 1 && "result" in message,
    );
    expect(authoritative).toMatchObject({
      result: { changes: { [app]: expect.any(Array) } },
    });
    await vi.waitFor(
      () =>
        expect(
          messages.some(
            (message) =>
              message.kind === "native-rename-parity" && message.id === 1,
          ),
        ).toBe(true),
      { timeout: 15000 },
    );
    expect(
      messages.find((message) => message.kind === "native-rename-parity"),
    ).toMatchObject({ matched: true });
  } finally {
    await worker.terminate();
    rmSync(root, { recursive: true, force: true });
  }
}, 30000);
