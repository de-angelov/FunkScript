import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import { createScanner, LanguageVariant, SyntaxKind } from "typescript71/ast";
import type {
  Position,
  TextEdit,
  WorkspaceEdit,
} from "vscode-languageserver/node";

export interface TypeScript7RenameDocument {
  uri: string;
  text: string;
  languageId:
    "typescript" | "typescriptreact" | "javascript" | "javascriptreact";
}

export interface TypeScript7RenameOptions {
  root: string;
  documents: readonly TypeScript7RenameDocument[];
  target: { uri: string; position: Position };
  /** Additional virtual declarations that represent the same FunkScript export. */
  additionalTargets?: readonly { uri: string; position: Position }[];
  newName: string;
  /** Files known to require an edit; absence means resolution was incomplete. */
  requiredUris: readonly string[];
  /** Optional independent oracle for all non-virtual edits during migration. */
  expectedChanges?: Readonly<Record<string, readonly TextEdit[]>>;
  /** Existing name, to allow a no-op rename through collision checks. */
  oldName?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}

/** Experimental native LSP bridge. Callers must conservatively identify affected files. */
export async function renameTypeScript7(
  options: TypeScript7RenameOptions,
): Promise<WorkspaceEdit | null> {
  if (options.signal?.aborted) return null;
  const allowed = new Set(options.documents.map((document) => document.uri));
  if (
    !allowed.has(options.target.uri) ||
    options.additionalTargets?.some((target) => !allowed.has(target.uri)) ||
    options.requiredUris.some((uri) => !allowed.has(uri))
  )
    return null;
  let executable: string;
  try {
    const require = createRequire(import.meta.url);
    const packageRoot = path.dirname(
      require.resolve("typescript71/package.json"),
    );
    // Avoid orphaning the compiler behind the package's synchronous Node wrapper.
    const { default: getExePath } = (await import(
      pathToFileURL(path.join(packageRoot, "lib/getExePath.js")).href
    )) as { default: () => string };
    executable = getExePath();
  } catch {
    return null;
  }
  const child = spawn(executable, ["--lsp", "--stdio"], {
    cwd: options.root,
    stdio: ["pipe", "pipe", "pipe"],
  });
  let buffer = Buffer.alloc(0);
  let sequence = 0;
  let failure: Error | undefined;
  const pending = new Map<
    number,
    { resolve(value: unknown): void; reject(error: Error): void }
  >();
  const fail = (error: Error) => {
    failure ??= error;
    for (const waiter of pending.values()) waiter.reject(error);
    pending.clear();
  };
  const abort = () => {
    fail(new Error("TypeScript 7 rename cancelled"));
    child.kill();
  };
  options.signal?.addEventListener("abort", abort, { once: true });
  if (options.signal?.aborted) abort();
  const send = (message: unknown) => {
    const body = Buffer.from(JSON.stringify(message));
    child.stdin.write(`Content-Length: ${body.length}\r\n\r\n`);
    child.stdin.write(body);
  };
  const notify = (method: string, params: unknown) =>
    send({ jsonrpc: "2.0", method, params });
  const request = (method: string, params: unknown) =>
    new Promise<unknown>((resolve, reject) => {
      if (failure) return reject(failure);
      const id = ++sequence;
      pending.set(id, { resolve, reject });
      send({ jsonrpc: "2.0", id, method, params });
    });
  child.on("error", fail);
  child.on("exit", () =>
    fail(new Error("TypeScript 7 language server exited")),
  );
  child.stdin.on("error", fail);
  child.stderr.resume();
  child.stdout.on("data", (data: Buffer) => {
    buffer = Buffer.concat([buffer, data]);
    if (buffer.length > 32 * 1024 * 1024)
      return fail(new Error("TypeScript 7 response is too large"));
    try {
      for (;;) {
        const end = buffer.indexOf("\r\n\r\n");
        if (end < 0) break;
        const header = buffer.subarray(0, end).toString("ascii");
        const match = /(?:^|\r\n)content-length:\s*(\d+)/i.exec(header);
        if (!match) throw new Error("Invalid TypeScript 7 LSP header");
        const length = Number(match[1]);
        if (length > 32 * 1024 * 1024)
          throw new Error("TypeScript 7 response is too large");
        if (buffer.length < end + 4 + length) break;
        const message = JSON.parse(
          buffer.subarray(end + 4, end + 4 + length).toString("utf8"),
        ) as {
          id?: number | string;
          method?: string;
          result?: unknown;
          error?: unknown;
          params?: { items?: unknown[] };
        };
        buffer = buffer.subarray(end + 4 + length);
        if (message.method && message.id !== undefined) {
          const result =
            message.method === "workspace/configuration"
              ? (message.params?.items ?? []).map(() => null)
              : null;
          send({ jsonrpc: "2.0", id: message.id, result });
        } else if (typeof message.id === "number") {
          const waiter = pending.get(message.id);
          if (waiter) {
            pending.delete(message.id);
            if (message.error)
              waiter.reject(new Error("TypeScript 7 LSP request failed"));
            else waiter.resolve(message.result);
          }
        }
      }
    } catch (error) {
      fail(error instanceof Error ? error : new Error(String(error)));
    }
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const work = (async () => {
      const rootUri = pathToFileURL(path.resolve(options.root)).href;
      await request("initialize", {
        processId: process.pid,
        rootUri,
        capabilities: {
          workspace: { workspaceEdit: { documentChanges: false } },
        },
      });
      notify("initialized", {});
      for (const document of options.documents)
        notify("textDocument/didOpen", {
          textDocument: { ...document, version: 1 },
        });
      const changes: Record<string, TextEdit[]> = {};
      for (const target of [
        options.target,
        ...(options.additionalTargets ?? []),
      ]) {
        const result = await request("textDocument/rename", {
          textDocument: { uri: target.uri },
          position: target.position,
          newName: options.newName,
        });
        if (!result || typeof result !== "object" || !("changes" in result))
          return null;
        const part = (result as { changes?: Record<string, TextEdit[]> })
          .changes;
        if (!part || Object.keys(part).some((uri) => !allowed.has(uri)))
          return null;
        for (const [uri, edits] of Object.entries(part)) {
          if (!Array.isArray(edits)) return null;
          const output = (changes[uri] ??= []);
          for (const edit of edits) {
            const existing = output.find(
              (entry) =>
                entry.range.start.line === edit.range.start.line &&
                entry.range.start.character === edit.range.start.character &&
                entry.range.end.line === edit.range.end.line &&
                entry.range.end.character === edit.range.end.character,
            );
            if (existing && existing.newText !== edit.newText) return null;
            if (!existing) output.push(edit);
          }
        }
      }
      if (options.requiredUris.some((uri) => !changes[uri]?.length))
        return null;
      for (const [uri, edits] of Object.entries(changes)) {
        const document = options.documents.find((item) => item.uri === uri);
        if (!document) return null;
        const lines = document.text.split("\n");
        const offset = (position: Position): number | undefined => {
          if (
            !Number.isInteger(position.line) ||
            !Number.isInteger(position.character) ||
            position.line < 0 ||
            position.line >= lines.length ||
            position.character < 0
          )
            return undefined;
          const line = lines[position.line].replace(/\r$/, "");
          if (position.character > line.length) return undefined;
          let start = 0;
          for (let i = 0; i < position.line; i++) start += lines[i].length + 1;
          return start + position.character;
        };
        const spans: Array<{ start: number; end: number }> = [];
        for (const edit of edits) {
          if (typeof edit.newText !== "string") return null;
          const start = offset(edit.range.start);
          const end = offset(edit.range.end);
          if (start === undefined || end === undefined || start > end)
            return null;
          spans.push({ start, end });
        }
        spans.sort((a, b) => a.start - b.start || a.end - b.end);
        if (
          spans.some(
            (span, index) => index > 0 && span.start < spans[index - 1].end,
          )
        )
          return null;
      }
      const targetUris = new Set([
        options.target.uri,
        ...(options.additionalTargets ?? []).map((target) => target.uri),
      ]);
      if (options.expectedChanges) {
        const actualUris = Object.keys(changes)
          .filter((uri) => !targetUris.has(uri))
          .sort();
        const expectedUris = Object.keys(options.expectedChanges).sort();
        if (JSON.stringify(actualUris) !== JSON.stringify(expectedUris))
          return null;
        const key = (edit: TextEdit) =>
          JSON.stringify([
            edit.range.start.line,
            edit.range.start.character,
            edit.range.end.line,
            edit.range.end.character,
            edit.newText,
          ]);
        for (const uri of expectedUris) {
          const actual = changes[uri].map(key).sort();
          const expected = options.expectedChanges[uri].map(key).sort();
          if (JSON.stringify(actual) !== JSON.stringify(expected)) return null;
        }
      }
      // Match the existing interop rename's conservative capture check. Stub
      // declarations do not represent user bindings and are excluded.
      if (options.oldName !== options.newName) {
        for (const uri of Object.keys(changes)) {
          if (targetUris.has(uri)) continue;
          const document = options.documents.find((item) => item.uri === uri);
          if (!document) return null;
          const scanner = createScanner(
            true,
            LanguageVariant.Standard,
            document.text,
          );
          for (
            let token = scanner.scan();
            token !== SyntaxKind.EndOfFile;
            token = scanner.scan()
          ) {
            if (
              token === SyntaxKind.Identifier &&
              scanner.getTokenValue() === options.newName
            )
              return null;
          }
        }
      }
      return { changes };
    })();
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), options.timeoutMs ?? 15000);
    });
    return await Promise.race([work, timeout]);
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
    options.signal?.removeEventListener("abort", abort);
    fail(new Error("TypeScript 7 rename stopped"));
    child.kill();
  }
}
