import {
  ErrorCodes,
  StreamMessageReader,
  type CodeActionParams,
  type CompletionParams,
  type Connection,
  type DefinitionParams,
  type DidChangeTextDocumentParams,
  type DidCloseTextDocumentParams,
  type DidOpenTextDocumentParams,
  type DidSaveTextDocumentParams,
  type DocumentFormattingParams,
  type DocumentHighlightParams,
  type DocumentRangeFormattingParams,
  type DocumentSymbolParams,
  type FoldingRangeParams,
  type HoverParams,
  type InitializeParams,
  type InlayHintParams,
  type Message,
  type NotificationMessage,
  type PrepareRenameParams,
  type ReferenceParams,
  type RenameParams,
  type SelectionRangeParams,
  type SignatureHelpParams,
  type RequestMessage,
  type ResponseMessage,
  type WorkspaceSymbolParams,
} from "vscode-languageserver/node";
import type { FunkScriptLspServer } from "./server.js";
import type {
  DocumentStore,
  InteropDocumentNotification,
} from "./documents.js";
import type { RequestWorkers } from "./worker-manager.js";

export class NormalizingMessageReader extends StreamMessageReader {
  public override listen(
    callback: Parameters<StreamMessageReader["listen"]>[0],
  ) {
    return super.listen((msg) => {
      if ("method" in msg && msg.method === "initialize") {
        const params =
          "params" in msg &&
          msg.params &&
          typeof msg.params === "object" &&
          !Array.isArray(msg.params)
            ? (msg.params as { capabilities?: Record<string, unknown> })
            : {};
        if (!params.capabilities) params.capabilities = {};
        if ("params" in msg) {
          msg.params = params;
        }
      }
      callback(msg);
    });
  }
}

export class LspProtocol {
  constructor(
    private readonly server: FunkScriptLspServer,
    private readonly store: DocumentStore,
    private readonly workers: RequestWorkers,
    private readonly initialized: () => boolean,
    private readonly shutdown: () => boolean,
  ) {}
  private readonly requests = {
    "textDocument/formatting": (params: unknown) =>
      this.server.onFormattingHandler(params as DocumentFormattingParams),
    "textDocument/rangeFormatting": (params: unknown) =>
      this.server.onRangeFormattingHandler(
        params as DocumentRangeFormattingParams,
      ),
    "textDocument/definition": (params: unknown) =>
      this.server.onDefinitionHandler(params as DefinitionParams),
    "textDocument/hover": (params: unknown) =>
      this.server.onHoverHandler(params as HoverParams),
    "textDocument/signatureHelp": (params: unknown) =>
      this.server.onSignatureHelpHandler(params as SignatureHelpParams),
    "textDocument/inlayHint": (params: unknown) =>
      this.server.onInlayHintHandler(params as InlayHintParams),
    "textDocument/completion": (params: unknown) =>
      this.server.onCompletionHandler(params as CompletionParams),
    "textDocument/documentSymbol": (params: unknown) =>
      this.server.onDocumentSymbolHandler(params as DocumentSymbolParams),
    "textDocument/documentHighlight": (params: unknown) =>
      this.server.onDocumentHighlightHandler(params as DocumentHighlightParams),
    "textDocument/foldingRange": (params: unknown) =>
      this.server.onFoldingRangeHandler(params as FoldingRangeParams),
    "textDocument/selectionRange": (params: unknown) =>
      this.server.onSelectionRangeHandler(params as SelectionRangeParams),
    "textDocument/references": (params: unknown) =>
      this.server.onReferencesHandler(params as ReferenceParams),
    "workspace/symbol": (params: unknown) =>
      this.server.onWorkspaceSymbolHandler(params as WorkspaceSymbolParams),
    "textDocument/codeAction": (params: unknown) =>
      this.workers.codeActionInWorker(params as CodeActionParams),
    "textDocument/prepareRename": (params: unknown) =>
      this.workers.renameInWorker("prepare", params as PrepareRenameParams),
    "textDocument/rename": (params: unknown) =>
      this.workers.renameInWorker("rename", params as RenameParams),
  } satisfies Record<string, (params: unknown) => unknown>;
  public setupConnection(connection: Connection): void {
    connection.onInitialize((params) =>
      this.server.onInitializeHandler(params),
    );
    connection.onInitialized(() => {
      this.server.emit("initialized");
    });
    connection.onShutdown(() => {
      this.server.onShutdownHandler();
    });
    connection.onExit(() => {
      this.server.onExitHandler();
    });

    connection.onDidOpenTextDocument((params) => {
      this.server.onDidOpenHandler(params);
    });
    connection.onDidChangeTextDocument((params) => {
      this.server.onDidChangeHandler(params);
    });
    connection.onDidSaveTextDocument((params) => {
      this.server.onDidSaveHandler(params);
    });
    connection.onDidCloseTextDocument((params) => {
      this.server.onDidCloseHandler(params);
    });
    connection.onNotification("funkscript/interopDocument", (params) =>
      this.store.onInteropDocument(params as InteropDocumentNotification),
    );

    for (const [method, handler] of Object.entries(this.requests)) {
      connection.onRequest<unknown, unknown>(method, handler);
    }
  }

  public async handleMessage(
    msg: Message | RequestMessage | NotificationMessage | ResponseMessage,
  ): Promise<ResponseMessage | void> {
    if ("id" in msg && msg.id !== undefined && msg.id !== null) {
      return this.handleRequest(msg as RequestMessage);
    } else if ("method" in msg) {
      this.handleNotification(msg);
      return undefined;
    }
    return undefined;
  }

  private async handleRequest(req: RequestMessage): Promise<ResponseMessage> {
    if (req.method === "initialize") {
      const result = this.server.onInitializeHandler(
        req.params as InitializeParams,
      );
      return {
        jsonrpc: "2.0",
        id: req.id,
        result,
      };
    }

    if (!this.initialized()) {
      return {
        jsonrpc: "2.0",
        id: req.id,
        error: {
          code: ErrorCodes.ServerNotInitialized,
          message: "Server has not been initialized",
        },
      };
    }

    if (this.shutdown()) {
      return {
        jsonrpc: "2.0",
        id: req.id,
        error: {
          code: ErrorCodes.InvalidRequest,
          message: "Server is shut down",
        },
      };
    }

    if (req.method === "shutdown") {
      const result = this.server.onShutdownHandler();
      return {
        jsonrpc: "2.0",
        id: req.id,
        result,
      };
    }

    if (Object.hasOwn(this.requests, req.method)) {
      const handler = this.requests[req.method as keyof typeof this.requests];
      return { jsonrpc: "2.0", id: req.id, result: await handler(req.params) };
    }
    return {
      jsonrpc: "2.0",
      id: req.id,
      error: {
        code: ErrorCodes.MethodNotFound,
        message: `Method not found: ${req.method}`,
      },
    };
  }

  private handleNotification(notif: NotificationMessage): void {
    if (notif.method === "funkscript/interopDocument") {
      this.store.onInteropDocument(notif.params as InteropDocumentNotification);
      return;
    }
    if (notif.method === "initialized") {
      this.server.emit("initialized");
      return;
    }

    if (notif.method === "exit") {
      this.server.onExitHandler();
      return;
    }

    if (notif.method === "textDocument/didOpen") {
      this.server.onDidOpenHandler(notif.params as DidOpenTextDocumentParams);
      return;
    }

    if (notif.method === "textDocument/didChange") {
      this.server.onDidChangeHandler(
        notif.params as DidChangeTextDocumentParams,
      );
      return;
    }

    if (notif.method === "textDocument/didSave") {
      this.server.onDidSaveHandler(notif.params as DidSaveTextDocumentParams);
      return;
    }

    if (notif.method === "textDocument/didClose") {
      this.server.onDidCloseHandler(notif.params as DidCloseTextDocumentParams);
      return;
    }
  }
}
