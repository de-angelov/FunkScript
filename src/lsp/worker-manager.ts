import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { toErrorMessage } from "../errors.js";
import {
  type CodeAction,
  type CodeActionParams,
  type PrepareRenameParams,
  type RenameParams,
} from "vscode-languageserver/node";
import { type prepareRename, type rename } from "./navigation.js";
import type { DocumentStore } from "./documents.js";
import { resolveWorkerUrl } from "./worker-url.js";

export class RequestWorkers {
  constructor(
    private readonly store: DocumentStore,
    private readonly roots: () => string[],
    private readonly versionedEdits: () => boolean,
    private readonly warn: (message: string) => void,
  ) {}
  public stop() {
    this.stopCodeActionWorker();
    this.stopRenameWorker();
  }
  private codeActionWorker?: Worker | undefined;
  private codeActionWorkerId = 0;
  private readonly pendingCodeActions = new Map<
    number,
    {
      version: number;
      text: string;
      uri: string;
      resolve: (result: CodeAction[]) => void;
    }
  >();
  private renameWorker?: Worker | undefined;
  private renameWorkerId = 0;

  private readonly pendingRenames = new Map<
    number,
    {
      revision: number;
      resolve: (
        result: ReturnType<typeof prepareRename> | ReturnType<typeof rename>,
      ) => void;
    }
  >();
  public codeActionInWorker(params: CodeActionParams): Promise<CodeAction[]> {
    const doc = this.store.documents.get(params.textDocument.uri);
    if (!doc) return Promise.resolve([]);
    if (!this.codeActionWorker) {
      try {
        const worker = new Worker(resolveWorkerUrl("./code-action-worker.js"), {
          execArgv: [],
        });
        worker.unref();
        this.codeActionWorker = worker;
        worker.on(
          "message",
          (message: { id: number; result: CodeAction[] }) => {
            const pending = this.pendingCodeActions.get(message.id);
            if (!pending) return;
            this.pendingCodeActions.delete(message.id);
            const current = this.store.documents.get(pending.uri);
            const supportsVersionedEdits = this.versionedEdits();
            pending.resolve(
              current?.version === pending.version &&
                current.text === pending.text
                ? supportsVersionedEdits
                  ? message.result
                  : message.result.filter(
                      (action) => !action.edit?.documentChanges,
                    )
                : [],
            );
          },
        );
        const failed = () => {
          if (this.codeActionWorker !== worker) return;
          this.codeActionWorker = undefined;
          for (const pending of this.pendingCodeActions.values())
            pending.resolve([]);
          this.pendingCodeActions.clear();
        };
        worker.on("error", failed);
        worker.on("exit", failed);
      } catch (error) {
        this.warn(`Failed to start codeActionWorker: ${toErrorMessage(error)}`);
        return Promise.resolve([]);
      }
    }
    const id = ++this.codeActionWorkerId;
    return new Promise((resolve) => {
      this.pendingCodeActions.set(id, {
        version: doc.version,
        text: doc.text,
        uri: doc.uri,
        resolve,
      });
      try {
        this.codeActionWorker!.postMessage({ id, doc, params });
      } catch (error) {
        this.warn(
          `Failed to post to codeActionWorker: ${toErrorMessage(error)}`,
        );
        this.pendingCodeActions.delete(id);
        resolve([]);
      }
    });
  }

  public cancelCodeActionsFor(uri: string): void {
    for (const [id, pending] of this.pendingCodeActions.entries()) {
      if (pending.uri === uri) {
        this.pendingCodeActions.delete(id);
        pending.resolve([]);
      }
    }
  }

  private stopCodeActionWorker(): void {
    const worker = this.codeActionWorker;
    this.codeActionWorker = undefined;
    for (const pending of this.pendingCodeActions.values()) pending.resolve([]);
    this.pendingCodeActions.clear();
    if (worker) void worker.terminate();
  }

  public renameInWorker(
    method: "prepare",
    params: PrepareRenameParams,
  ): Promise<ReturnType<typeof prepareRename>>;
  public renameInWorker(
    method: "rename",
    params: RenameParams,
  ): Promise<ReturnType<typeof rename>>;
  public renameInWorker(
    method: "prepare" | "rename",
    params: PrepareRenameParams | RenameParams,
  ): Promise<ReturnType<typeof prepareRename> | ReturnType<typeof rename>> {
    if (!this.renameWorker) {
      try {
        const worker = new Worker(resolveWorkerUrl("./rename-worker.js"), {
          execArgv: [],
        });
        worker.unref();
        this.renameWorker = worker;
        worker.on("message", (message: { id: number; result: unknown }) => {
          const pending = this.pendingRenames.get(message.id);
          if (!pending) return;
          this.pendingRenames.delete(message.id);
          pending.resolve(
            pending.revision === this.store.documentRevision
              ? (message.result as
                  ReturnType<typeof prepareRename> | ReturnType<typeof rename>)
              : null,
          );
        });
        const failed = () => {
          if (this.renameWorker !== worker) return;
          this.renameWorker = undefined;
          for (const pending of this.pendingRenames.values())
            pending.resolve(null);
          this.pendingRenames.clear();
        };
        worker.on("error", failed);
        worker.on("exit", failed);
      } catch (error) {
        this.warn(`Failed to start renameWorker: ${toErrorMessage(error)}`);
        return Promise.resolve(null);
      }
    }
    const id = ++this.renameWorkerId;
    return new Promise((resolve) => {
      this.pendingRenames.set(id, {
        revision: this.store.documentRevision,
        resolve,
      });
      try {
        this.renameWorker!.postMessage({
          id,
          method,
          params,
          roots: this.roots().map((root) => pathToFileURL(root).href),
          documents: [
            ...this.store.documents.values(),
            ...this.store.interopDocuments.values(),
          ],
        });
      } catch (error) {
        this.warn(`Failed to post to renameWorker: ${toErrorMessage(error)}`);
        this.pendingRenames.delete(id);
        resolve(null);
      }
    });
  }

  private stopRenameWorker(): void {
    const worker = this.renameWorker;
    this.renameWorker = undefined;
    for (const pending of this.pendingRenames.values()) pending.resolve(null);
    this.pendingRenames.clear();
    if (worker) void worker.terminate();
  }
}
