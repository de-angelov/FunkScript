import { Worker } from "node:worker_threads";
import type { DiagnosticTiming } from "./diagnostics-worker.js";
import {
  type Diagnostic,
  type PublishDiagnosticsParams,
  type TextDocumentItem,
} from "vscode-languageserver/node";
import type { DocumentStore } from "./documents.js";
import { resolveWorkerUrl } from "./worker-url.js";

const DIAGNOSTIC_EDIT_DELAY_MS = 75;
const DIAGNOSTIC_EDIT_BURST_WINDOW_MS = 200;
const DIAGNOSTIC_SETTLE_DELAY_MS = 250;

export class DiagnosticScheduler {
  constructor(
    private readonly store: DocumentStore,
    private readonly profile: () => boolean,
    private readonly publish: (
      uri: string,
      version: number | undefined,
      diagnostics: Diagnostic[],
    ) => void,
    private readonly timing: (
      timing: DiagnosticTiming,
      diagnostics?: PublishDiagnosticsParams[],
    ) => void,
  ) {}
  private diagnosticTimer?: ReturnType<typeof setTimeout> | undefined;
  private lastDiagnosticEditAt = Number.NEGATIVE_INFINITY;
  private diagnosticRevision = 0;
  private diagnosticWorker?: Worker | undefined;
  private diagnosticBusy = false;
  private queuedDiagnostics?:
    | {
        revision: number;
        documents: TextDocumentItem[];
      }
    | undefined;
  public schedule(reason: "edit" | "config" | "immediate" = "immediate"): void {
    let delay = reason === "config" ? DIAGNOSTIC_SETTLE_DELAY_MS : 0;
    if (reason === "edit") {
      const now = performance.now();
      const editInFlight =
        this.diagnosticTimer !== undefined || this.diagnosticBusy;
      const isBurst =
        editInFlight &&
        now - this.lastDiagnosticEditAt < DIAGNOSTIC_EDIT_BURST_WINDOW_MS;
      delay = isBurst ? DIAGNOSTIC_SETTLE_DELAY_MS : DIAGNOSTIC_EDIT_DELAY_MS;
      this.lastDiagnosticEditAt = now;
    }

    const revision = ++this.diagnosticRevision;
    clearTimeout(this.diagnosticTimer);
    this.queuedDiagnostics = undefined;
    // Even immediate checks run on the next turn so documents opened together
    // are sent to the worker in one request.
    this.diagnosticTimer = setTimeout(() => {
      this.diagnosticTimer = undefined;
      const request = {
        revision,
        documents: Array.from(this.store.documents.values()),
      };
      if (!request.documents.length && !this.diagnosticWorker) return;
      if (this.diagnosticBusy) this.queuedDiagnostics = request;
      else this.dispatchDiagnostics(request);
    }, delay);
  }

  private dispatchDiagnostics(request: {
    revision: number;
    documents: TextDocumentItem[];
  }): void {
    if (!this.diagnosticWorker) {
      try {
        const worker = new Worker(resolveWorkerUrl("diagnostics-worker.js"), {
          execArgv: [],
          workerData: this.profile(),
        });
        worker.unref();
        this.diagnosticWorker = worker;
        worker.on(
          "message",
          (response: {
            revision: number;
            complete?: boolean;
            diagnostics?: PublishDiagnosticsParams[];
            timing?: DiagnosticTiming;
            pipelineInputs?: Array<{
              uri: string;
              version: number;
              source: string;
              inputs: Array<[number, string]>;
            }>;
            error?: string;
          }) => {
            if (this.diagnosticWorker !== worker) return;
            if (response.error)
              console.error("FunkScript type checking failed:", response.error);
            if (
              !response.error &&
              response.revision === this.diagnosticRevision
            ) {
              for (const result of response.diagnostics ?? [])
                if (!this.store.syntaxErrors.has(result.uri))
                  this.publish(result.uri, result.version, result.diagnostics);
              for (const result of response.pipelineInputs ?? [])
                this.store.pipelineCompletionInputs.set(result.uri, {
                  source: result.source,
                  version: result.version,
                  inputs: result.inputs,
                });
              if (response.timing)
                this.timing(response.timing, response.diagnostics);
            }
            if (response.complete === false) return;
            this.diagnosticBusy = false;
            const queued = this.queuedDiagnostics;
            this.queuedDiagnostics = undefined;
            if (queued && queued.revision === this.diagnosticRevision)
              this.dispatchDiagnostics(queued);
          },
        );
        const failed = (error?: Error) => {
          if (this.diagnosticWorker !== worker) return;
          this.diagnosticWorker = undefined;
          this.diagnosticBusy = false;
          this.queuedDiagnostics = undefined;
          if (error)
            console.error(
              "FunkScript diagnostic worker failed:",
              error.message,
            );
        };
        worker.on("error", failed);
        worker.on("exit", () => failed());
      } catch (error) {
        console.error("FunkScript diagnostic worker failed:", error);
        return;
      }
    }
    this.diagnosticBusy = true;
    try {
      this.diagnosticWorker.postMessage(request);
    } catch (error) {
      this.diagnosticBusy = false;
      console.error("FunkScript diagnostic worker failed:", error);
    }
  }

  public stop(): void {
    clearTimeout(this.diagnosticTimer);
    this.diagnosticTimer = undefined;
    this.lastDiagnosticEditAt = Number.NEGATIVE_INFINITY;
    this.diagnosticRevision++;
    this.diagnosticBusy = false;
    this.queuedDiagnostics = undefined;
    const worker = this.diagnosticWorker;
    this.diagnosticWorker = undefined;
    if (worker) void worker.terminate();
  }
}
