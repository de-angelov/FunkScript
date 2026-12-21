import { workspaceSnapshot, isExpectedFsAccessError } from "./workspace.js";
import { EventEmitter } from "node:events";
import { existsSync, watch as watchDirectory, type FSWatcher } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import type { Readable, Writable } from "node:stream";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { FunkScriptError, toErrorMessage } from "../errors.js";
import type { DiagnosticTiming } from "./diagnostics-worker.js";

function isExpectedUriError(error: unknown): boolean {
  return error instanceof URIError || error instanceof TypeError;
}

function isExpectedSyntaxError(error: unknown): boolean {
  return error instanceof FunkScriptError || isExpectedUriError(error);
}

import {
  createConnection,
  CodeActionKind,
  ErrorCodes,
  StreamMessageReader,
  StreamMessageWriter,
  TextDocumentSyncKind,
  type CodeAction,
  type CodeActionParams,
  type CompletionItem,
  type CompletionParams,
  type Connection,
  type DefinitionParams,
  type Diagnostic,
  type DidChangeTextDocumentParams,
  type DidCloseTextDocumentParams,
  type DidOpenTextDocumentParams,
  type DidSaveTextDocumentParams,
  type DocumentFormattingParams,
  type DocumentHighlight,
  type DocumentHighlightParams,
  type DocumentRangeFormattingParams,
  type DocumentSymbol,
  type DocumentSymbolParams,
  type FoldingRange,
  type FoldingRangeParams,
  type Hover,
  type HoverParams,
  type InitializeParams,
  type InitializeResult,
  type InlayHint,
  type InlayHintParams,
  type Location,
  type LocationLink,
  type Message,
  type NotificationMessage,
  type PrepareRenameParams,
  type PrepareRenameResult,
  type PublishDiagnosticsParams,
  type ReferenceParams,
  type RenameParams,
  type SelectionRange,
  type SelectionRangeParams,
  type SignatureHelp,
  type SignatureHelpParams,
  type RequestMessage,
  type ResponseMessage,
  type SymbolInformation,
  type TextDocumentItem,
  type TextEdit,
  type WorkspaceEdit,
  type WorkspaceSymbolParams,
} from "vscode-languageserver/node";
import {
  loadFormatConfigForFile,
  loadProjectConfigForFile,
} from "../compiler/project-config.js";
import { format, formatWithDetails } from "../formatter/index.js";
import {
  cachePipelineStyleCompilation,
  convertPipelineStyle,
} from "../tooling/pipeline-style.js";
import { sourcesFromDocuments } from "./import-sources.js";
import { FUNKSCRIPT_VERSION } from "../version.js";
import { complete } from "./completion.js";
import { findFoldingRanges } from "./folding.js";
import { findDocumentHighlights } from "./highlights.js";
import { findHoverAsync } from "./hover.js";
import { formatSelection } from "./range-format.js";
import {
  hasRelativeImportedName,
  importedFunSchemaHover,
} from "./schema-import-hover.js";
import { findImportCodeActions } from "./imports.js";
import { findInlayHints } from "./inlay-hints.js";
import { findSignatureHelp } from "./signature-help.js";
import { InteropRenameSession, renameInterop } from "./interop-rename.js";
import { findFillMatchArmsCodeActions } from "./match-arms.js";
import { findThunkPipelineCodeActions } from "./thunk-pipeline.js";
import { findErrorChannelCodeActions } from "./error-channel.js";
import { findDiagnosticRepairActions } from "./repair-actions.js";
import {
  documentSymbols,
  findWorkspaceDefinition,
  prepareRename,
  references,
  rename,
  workspaceSymbols,
} from "./navigation.js";
import { ParsedDocumentCache } from "./parsed-documents.js";
import { findSelectionRanges } from "./selection.js";
import {
  fullDocumentRange,
  lineTextAt,
  toTextDocument,
} from "./text-document.js";
import { validateFunkScript, validateSyntax } from "./validation.js";
export { toDiagnostic, validateFunkScript } from "./validation.js";

const DIAGNOSTIC_EDIT_DELAY_MS = 75;
const DIAGNOSTIC_EDIT_BURST_WINDOW_MS = 200;
const DIAGNOSTIC_SETTLE_DELAY_MS = 250;

type InteropDocumentNotification =
  | { kind: "upsert"; textDocument: TextDocumentItem }
  | { kind: "close"; uri: string };

class NormalizingMessageReader extends StreamMessageReader {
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

export class FunkScriptLspServer extends EventEmitter {
  private documents: Map<string, TextDocumentItem> = new Map();
  private interopDocuments: Map<string, TextDocumentItem> = new Map();
  private isInitialized = false;
  private isShutdown = false;
  private clientCapabilities: InitializeParams["capabilities"] | undefined =
    undefined;
  private workspaceRoots: string[] = [];
  private readonly projectConfigWatchers = new Map<string, FSWatcher>();
  private readonly interopRenameSession = new InteropRenameSession();
  private readonly parsedDocuments = new ParsedDocumentCache();
  private readonly pipelineCompletionInputs = new Map<
    string,
    { source: string; version: number; inputs: Array<[number, string]> }
  >();
  private codeActionWorker?: Worker;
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
  private renameWorker?: Worker;
  private renameWorkerId = 0;

  private advanceDocumentRevision(): void {
    this.documentRevision++;
  }
  private documentRevision = 0;
  private readonly pendingRenames = new Map<
    number,
    {
      revision: number;
      resolve: (
        result: ReturnType<typeof prepareRename> | ReturnType<typeof rename>,
      ) => void;
    }
  >();
  private connection: Connection | null = null;
  private diagnosticTimer?: ReturnType<typeof setTimeout>;
  private lastDiagnosticEditAt = Number.NEGATIVE_INFINITY;
  private diagnosticRevision = 0;
  private diagnosticWorker?: Worker;
  private diagnosticBusy = false;
  private queuedDiagnostics?: {
    revision: number;
    documents: TextDocumentItem[];
  };
  private readonly syntaxErrors = new Set<string>();

  constructor(
    private readonly options: {
      profileDiagnostics?: boolean;
      profileSignatureHelp?: boolean;
    } = {},
  ) {
    super();
  }

  public listen(readerStream?: Readable, writerStream?: Writable): Connection {
    const reader = readerStream
      ? new NormalizingMessageReader(readerStream)
      : undefined;
    const writer = writerStream
      ? new StreamMessageWriter(writerStream)
      : undefined;

    const connection =
      reader && writer
        ? createConnection(reader, writer)
        : createConnection(process.stdin, process.stdout);

    this.connection = connection;
    this.setupConnection(connection);
    connection.listen();
    return connection;
  }

  private setupConnection(connection: Connection): void {
    connection.onInitialize((params) => this.onInitializeHandler(params));
    connection.onInitialized(() => {
      this.emit("initialized");
    });
    connection.onShutdown(() => {
      this.onShutdownHandler();
    });
    connection.onExit(() => {
      this.onExitHandler();
    });

    connection.onDidOpenTextDocument((params) => {
      this.onDidOpenHandler(params);
    });
    connection.onDidChangeTextDocument((params) => {
      this.onDidChangeHandler(params);
    });
    connection.onDidSaveTextDocument((params) => {
      this.onDidSaveHandler(params);
    });
    connection.onDidCloseTextDocument((params) => {
      this.onDidCloseHandler(params);
    });
    connection.onNotification("funkscript/interopDocument", (params) =>
      this.onInteropDocument(params as InteropDocumentNotification),
    );

    connection.onCodeAction((params) => this.codeActionInWorker(params));
    connection.onDocumentFormatting((params) =>
      this.onFormattingHandler(params),
    );
    connection.onDocumentRangeFormatting((params) =>
      this.onRangeFormattingHandler(params),
    );
    connection.onDefinition((params) => this.onDefinitionHandler(params));
    connection.onHover((params) => this.onHoverHandler(params));
    connection.onSignatureHelp((params) => this.onSignatureHelpHandler(params));
    connection.onCompletion((params) => this.onCompletionHandler(params));
    connection.onDocumentSymbol((params) =>
      this.onDocumentSymbolHandler(params),
    );
    connection.onDocumentHighlight((params) =>
      this.onDocumentHighlightHandler(params),
    );
    connection.onFoldingRanges((params) => this.onFoldingRangeHandler(params));
    connection.onSelectionRanges((params) =>
      this.onSelectionRangeHandler(params),
    );
    connection.onWorkspaceSymbol((params) =>
      this.onWorkspaceSymbolHandler(params),
    );
    connection.onReferences((params) => this.onReferencesHandler(params));
    connection.onPrepareRename((params) =>
      this.renameInWorker("prepare", params),
    );
    connection.onRenameRequest((params) =>
      this.renameInWorker("rename", params),
    );
    connection.onRequest("textDocument/inlayHint", (params) =>
      this.onInlayHintHandler(params as InlayHintParams),
    );
  }

  public onInitializeHandler(params: InitializeParams): InitializeResult {
    this.isInitialized = true;
    this.clientCapabilities = params?.capabilities;
    this.stopRenameWorker();
    this.stopCodeActionWorker();
    this.stopDiagnosticWorker();
    this.advanceDocumentRevision();
    this.interopDocuments.clear();
    this.interopRenameSession.dispose();
    this.parsedDocuments.clear();
    this.pipelineCompletionInputs.clear();
    const roots =
      params?.workspaceFolders?.map((folder) => folder.uri) ??
      (params?.rootUri ? [params.rootUri] : []);
    this.workspaceRoots = roots.flatMap((uri) => {
      if (!uri.startsWith("file:")) return [];
      try {
        return [resolve(fileURLToPath(uri))];
      } catch (error) {
        if (!isExpectedUriError(error)) throw error;
        return [];
      }
    });
    this.syncProjectConfigWatchers();
    return {
      capabilities: {
        textDocumentSync: {
          openClose: true,
          change: TextDocumentSyncKind.Full,
          save: true,
        },
        documentFormattingProvider: true,
        documentRangeFormattingProvider: true,
        definitionProvider: true,
        documentSymbolProvider: true,
        workspaceSymbolProvider: true,
        referencesProvider: true,
        documentHighlightProvider: true,
        foldingRangeProvider: true,
        selectionRangeProvider: true,
        renameProvider: { prepareProvider: true },
        hoverProvider: true,
        signatureHelpProvider: {
          triggerCharacters: ["(", ","],
          retriggerCharacters: [","],
        },
        completionProvider: {
          resolveProvider: false,
          triggerCharacters: [".", "<", ">"],
        },
        codeActionProvider: true,
        inlayHintProvider: { resolveProvider: false },
      },
      serverInfo: {
        name: "funkscript-lsp",
        version: FUNKSCRIPT_VERSION,
      },
    };
  }

  public onShutdownHandler(): null {
    this.isShutdown = true;
    this.stopRenameWorker();
    this.stopCodeActionWorker();
    this.stopDiagnosticWorker();
    this.stopProjectConfigWatchers();
    return null;
  }

  public onExitHandler(): void {
    const exitCode = this.isShutdown ? 0 : 1;
    this.emit("exit", exitCode);
  }

  public onDidOpenHandler(params: DidOpenTextDocumentParams): void {
    if (params?.textDocument) {
      this.advanceDocumentRevision();
      this.cancelCodeActionsFor(params.textDocument.uri);
      this.updateDocument(params.textDocument, "immediate");
    }
  }

  public onDidChangeHandler(params: DidChangeTextDocumentParams): void {
    if (params?.textDocument && Array.isArray(params.contentChanges)) {
      this.advanceDocumentRevision();
      this.cancelCodeActionsFor(params.textDocument.uri);
      const doc = this.documents.get(params.textDocument.uri);
      const lastChange =
        params.contentChanges[params.contentChanges.length - 1];
      const newText = lastChange ? lastChange.text : (doc?.text ?? "");
      const updatedVersion =
        params.textDocument.version ?? (doc ? doc.version + 1 : 1);
      const updatedDoc: TextDocumentItem = {
        uri: params.textDocument.uri,
        languageId: doc?.languageId ?? "funkscript",
        version: updatedVersion,
        text: newText,
      };
      this.updateDocument(updatedDoc, "edit");
    }
  }

  public onDidSaveHandler(params: DidSaveTextDocumentParams): void {
    if (this.resolveDocument(params)) this.scheduleTypeDiagnostics();
  }

  private updateDocument(
    document: TextDocumentItem,
    reason: "edit" | "immediate",
  ): void {
    this.documents.set(document.uri, document);
    this.syncProjectConfigWatchers();
    const diagnostics = validateSyntax(
      document.text,
      document.uri,
      document.version,
    ).diagnostics;
    if (diagnostics.length) this.syntaxErrors.add(document.uri);
    else this.syntaxErrors.delete(document.uri);
    this.publishDiagnostics(document.uri, document.version, diagnostics);
    this.scheduleTypeDiagnostics(reason);
  }

  public onDidCloseHandler(params: DidCloseTextDocumentParams): void {
    if (params?.textDocument) {
      this.advanceDocumentRevision();
      this.cancelCodeActionsFor(params.textDocument.uri);
      this.documents.delete(params.textDocument.uri);
      this.parsedDocuments.delete(params.textDocument.uri);
      this.pipelineCompletionInputs.delete(params.textDocument.uri);
      this.syncProjectConfigWatchers();
      this.syntaxErrors.delete(params.textDocument.uri);
      this.scheduleTypeDiagnostics();
      this.publishDiagnostics(params.textDocument.uri, undefined, []);
    }
  }

  private resolveDocument(
    params: { textDocument?: { uri?: string } } | undefined,
  ): { uri: string; doc: TextDocumentItem } | undefined {
    const uri = params?.textDocument?.uri;
    const doc = uri ? this.documents.get(uri) : undefined;
    return uri && doc ? { uri, doc } : undefined;
  }

  private fullDocumentRange(text: string): {
    start: { line: number; character: number };
    end: { line: number; character: number };
  } {
    return fullDocumentRange(text);
  }

  private collectSyntaxSafe<T>(fn: () => T[]): T[] {
    try {
      return fn();
    } catch (error) {
      if (!isExpectedSyntaxError(error)) throw error;
      return [];
    }
  }

  public onFormattingHandler(
    params: DocumentFormattingParams,
  ): TextEdit[] | null {
    const entry = this.resolveDocument(params);
    if (!entry) {
      return null;
    }
    const { uri, doc } = entry;

    if (doc.text.trim().length === 0) {
      return [];
    }

    try {
      const indentSize =
        typeof params?.options?.tabSize === "number" &&
        params.options.tabSize > 0
          ? params.options.tabSize
          : undefined;
      const filename = uri.startsWith("file:") ? fileURLToPath(uri) : undefined;
      const projectFormat = filename
        ? loadFormatConfigForFile(filename)
        : undefined;
      const formatted = format(doc.text, {
        ...(indentSize !== undefined ? { indentSize } : {}),
        ...projectFormat,
        ...(filename ? { filename } : {}),
        onPipelineSkip: ({ stage, reason }) =>
          this.connection?.console.info(
            `Kept pipeline stage '${stage}' in ${uri}. ${reason}`,
          ),
      });

      const edit: TextEdit = {
        range: this.fullDocumentRange(doc.text),
        newText: formatted,
      };

      return [edit];
    } catch (error) {
      if (!isExpectedSyntaxError(error)) throw error;
      return null;
    }
  }

  private codeActionInWorker(params: CodeActionParams): Promise<CodeAction[]> {
    const doc = this.documents.get(params.textDocument.uri);
    if (!doc) return Promise.resolve([]);
    if (!this.codeActionWorker) {
      try {
        const worker = new Worker(
          new URL("./code-action-worker.js", import.meta.url),
          { execArgv: [] },
        );
        worker.unref();
        this.codeActionWorker = worker;
        worker.on(
          "message",
          (message: { id: number; result: CodeAction[] }) => {
            const pending = this.pendingCodeActions.get(message.id);
            if (!pending) return;
            this.pendingCodeActions.delete(message.id);
            const current = this.documents.get(pending.uri);
            const supportsVersionedEdits =
              this.clientCapabilities?.workspace?.workspaceEdit
                ?.documentChanges === true;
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
        this.connection?.console.warn(
          `Failed to start codeActionWorker: ${toErrorMessage(error)}`,
        );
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
        this.connection?.console.warn(
          `Failed to post to codeActionWorker: ${toErrorMessage(error)}`,
        );
        this.pendingCodeActions.delete(id);
        resolve([]);
      }
    });
  }

  private cancelCodeActionsFor(uri: string): void {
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

  public onCodeActionHandler(params: CodeActionParams): CodeAction[] {
    const entry = this.resolveDocument(params);
    if (!entry || !entry.doc.text.trim()) return [];
    const { uri, doc } = entry;
    const actions: CodeAction[] = findDiagnosticRepairActions(
      doc,
      params.context?.diagnostics ?? [],
    );
    const textDoc = toTextDocument(doc);
    const wholeRange = fullDocumentRange(textDoc);
    const compile = cachePipelineStyleCompilation();

    actions.push(
      ...this.collectSyntaxSafe(() => {
        const filename = fileURLToPath(uri);
        const { text: formatted, skippedStages } = formatWithDetails(
          doc.text,
          {
            ...loadFormatConfigForFile(filename),
            filename,
          },
          compile,
        );
        return formatted !== doc.text
          ? [
              {
                title: "Format document",
                kind: "source",
                ...(skippedStages.length ? { data: { skippedStages } } : {}),
                edit: {
                  changes: {
                    [uri]: [{ range: wholeRange, newText: formatted }],
                  },
                },
              },
            ]
          : [];
      }),
    );

    actions.push(
      ...this.collectSyntaxSafe(() =>
        findFillMatchArmsCodeActions(
          doc.text,
          uri,
          params.range,
          this.parsedDocuments,
        ),
      ),
    );

    actions.push(
      ...this.collectSyntaxSafe(() =>
        findImportCodeActions(
          doc.text,
          uri,
          params.range,
          this.parsedDocuments,
        ),
      ),
    );

    actions.push(
      ...findThunkPipelineCodeActions(
        doc.text,
        uri,
        params.range,
        this.parsedDocuments,
      ),
    );

    actions.push(
      ...this.collectSyntaxSafe(() =>
        findErrorChannelCodeActions(
          doc.text,
          uri,
          params.range,
          params.context?.diagnostics,
        ),
      ),
    );

    if (!doc.text.includes("|>")) return actions;
    const filename = uri.startsWith("file:") ? fileURLToPath(uri) : uri;
    const range = {
      start: textDoc.offsetAt(params.range.start),
      end: textDoc.offsetAt(params.range.end),
    };
    const redundantDiag = params.context?.diagnostics?.find((d) =>
      typeof d.message === "string"
        ? d.message.includes("Redundant pipeline prefix")
        : d.message?.value?.includes("Redundant pipeline prefix"),
    );
    if (redundantDiag) {
      actions.push(
        ...this.collectSyntaxSafe(() => {
          const result = convertPipelineStyle(doc.text, filename, "bare", {
            range,
            compile,
          });
          return result.changed
            ? [
                {
                  title: "Remove redundant pipeline prefix",
                  kind: CodeActionKind.QuickFix,
                  diagnostics: [redundantDiag],
                  isPreferred: true,
                  ...(result.skippedStages.length
                    ? { data: { skippedStages: result.skippedStages } }
                    : {}),
                  edit: {
                    changes: {
                      [uri]: [{ range: wholeRange, newText: result.text }],
                    },
                  },
                },
              ]
            : [];
        }),
      );
    }
    for (const style of ["bare", "qualified"] as const) {
      actions.push(
        ...this.collectSyntaxSafe(() => {
          const result = convertPipelineStyle(doc.text, filename, style, {
            range,
            compile,
          });
          return result.changed
            ? [
                {
                  title:
                    style === "bare"
                      ? "Use bare pipeline stages"
                      : "Qualify pipeline stages",
                  kind: "refactor.rewrite",
                  ...(result.skippedStages.length
                    ? { data: { skippedStages: result.skippedStages } }
                    : {}),
                  edit: {
                    changes: {
                      [uri]: [{ range: wholeRange, newText: result.text }],
                    },
                  },
                },
              ]
            : [];
        }),
      );
    }
    return actions;
  }

  public onRangeFormattingHandler(
    params: DocumentRangeFormattingParams,
  ): TextEdit[] | null {
    const entry = this.resolveDocument(params);
    if (!entry) return null;
    const { uri, doc } = entry;

    const wholeRange = this.fullDocumentRange(doc.text);
    const end = params.range?.end;
    const start = params.range?.start;
    if (!start || !end) return null;
    const formatting = this.onFormattingHandler({
      textDocument: params.textDocument,
      options: params.options,
    });
    if (!formatting) return null;
    if (!formatting.length) return [];
    if (
      start.line === 0 &&
      start.character === 0 &&
      (end.line > wholeRange.end.line ||
        (end.line === wholeRange.end.line &&
          end.character >= wholeRange.end.character))
    )
      return formatting;
    return formatSelection(doc.text, formatting[0].newText, uri, params.range);
  }

  public onDefinitionHandler(
    params: DefinitionParams,
  ): Location | Location[] | LocationLink[] | null {
    const entry = this.resolveDocument(params);
    if (!entry || !params?.position) {
      return null;
    }
    const { uri, doc } = entry;

    const clientSupportsLink = Boolean(
      this.clientCapabilities?.textDocument?.definition?.linkSupport,
    );

    return findWorkspaceDefinition(
      doc.text,
      uri,
      params.position,
      this.workspaceSnapshot(true)?.fun ?? this.getDocuments(),
      clientSupportsLink,
      this.parsedDocuments,
    );
  }

  public async onHoverHandler(params: HoverParams): Promise<Hover | null> {
    const entry = this.resolveDocument(params);
    if (!entry || !params?.position) {
      return null;
    }
    const { uri, doc } = entry;

    const line = lineTextAt(toTextDocument(doc), params.position.line) ?? "";
    const before = line.slice(0, params.position.character);
    const after = line.slice(params.position.character);
    const word =
      (before.match(/[\p{ID_Continue}$]*$/u)?.[0] ?? "") +
      (after.match(/^[\p{ID_Continue}$]*/u)?.[0] ?? "");
    if (
      /^\p{Lu}/u.test(word) &&
      /\bimport\b/.test(doc.text) &&
      hasRelativeImportedName(doc.text, uri, word, this.parsedDocuments)
    ) {
      let imported = await importedFunSchemaHover(
        doc.text,
        uri,
        params.position,
        this.getDocuments(),
        this.parsedDocuments,
      );
      if (!imported) {
        const snapshot = this.workspaceSnapshot(true);
        if (snapshot)
          imported = await importedFunSchemaHover(
            doc.text,
            uri,
            params.position,
            snapshot.fun,
            this.parsedDocuments,
          );
      }
      if (imported) return imported;
    }
    return findHoverAsync(
      doc.text,
      uri,
      params.position,
      this.parsedDocuments,
      this.getDocuments(),
    );
  }

  public onInlayHintHandler(params: InlayHintParams): InlayHint[] {
    const entry = this.resolveDocument(params);
    if (!entry) return [];
    return findInlayHints(
      entry.doc.text,
      entry.uri,
      params?.range,
      this.parsedDocuments,
      this.getDocuments(),
    );
  }

  public onSignatureHelpHandler(
    params: SignatureHelpParams,
  ): SignatureHelp | null {
    const entry = this.resolveDocument(params);
    if (!entry || !params?.position) return null;
    return findSignatureHelp(
      entry.doc.text,
      entry.uri,
      params.position,
      this.getDocuments(),
      this.parsedDocuments,
      this.options.profileSignatureHelp
        ? (timing) => this.emit("signatureHelpTiming", timing)
        : undefined,
    );
  }

  public onCompletionHandler(params: CompletionParams): CompletionItem[] {
    const entry = this.resolveDocument(params);
    if (!entry || !params?.position) return [];
    return complete(
      entry.doc.text,
      entry.uri,
      params.position,
      this.getDocuments(),
      this.pipelineCompletionInputs.get(entry.uri),
      this.parsedDocuments,
    );
  }

  public onDocumentSymbolHandler(
    params: DocumentSymbolParams,
  ): DocumentSymbol[] {
    const entry = this.resolveDocument(params);
    return entry
      ? documentSymbols(entry.doc.text, entry.uri, this.parsedDocuments)
      : [];
  }

  public onFoldingRangeHandler(params: FoldingRangeParams): FoldingRange[] {
    const entry = this.resolveDocument(params);
    return entry
      ? findFoldingRanges(entry.doc.text, entry.uri, this.parsedDocuments)
      : [];
  }

  public onSelectionRangeHandler(
    params: SelectionRangeParams,
  ): SelectionRange[] {
    const entry = this.resolveDocument(params);
    if (!entry || !params?.positions?.length) return [];
    return findSelectionRanges(
      entry.doc.text,
      entry.uri,
      params.positions,
      this.parsedDocuments,
    );
  }

  public onDocumentHighlightHandler(
    params: DocumentHighlightParams,
  ): DocumentHighlight[] {
    const entry = this.resolveDocument(params);
    if (!entry || !params?.position) return [];
    return findDocumentHighlights(
      entry.doc.text,
      entry.uri,
      params.position,
      this.workspaceSnapshot(true)?.fun ?? this.getDocuments(),
      this.parsedDocuments,
    );
  }

  public onWorkspaceSymbolHandler(
    params: WorkspaceSymbolParams,
  ): SymbolInformation[] {
    return workspaceSymbols(
      this.workspaceSnapshot(true)?.fun ?? this.getDocuments(),
      params?.query ?? "",
      this.parsedDocuments,
    );
  }

  public onReferencesHandler(params: ReferenceParams): Location[] {
    const entry = this.resolveDocument(params);
    return entry
      ? references(
          entry.doc.text,
          entry.uri,
          params.position,
          this.workspaceSnapshot(true)?.fun ?? this.getDocuments(),
          params.context.includeDeclaration,
          this.parsedDocuments,
        )
      : [];
  }

  public onPrepareRenameHandler(
    params: PrepareRenameParams,
  ): PrepareRenameResult | null {
    const entry = this.resolveDocument(params);
    const snapshot = this.workspaceSnapshot();
    if (this.isInitialized && (!this.workspaceRoots.length || !snapshot))
      return null;
    if (!entry) return null;
    const { uri, doc } = entry;
    const selected = prepareRename(
      doc.text,
      uri,
      params.position,
      snapshot?.fun ?? this.getDocuments(),
      this.parsedDocuments,
    );
    if (!selected || !("placeholder" in selected)) return null;
    return this.onRenameHandler({
      textDocument: params.textDocument,
      position: params.position,
      newName: selected.placeholder,
    })
      ? selected
      : null;
  }

  /** Synchronize an immutable editor snapshot inside the dedicated rename worker. */
  public setRenameWorkerDocuments(docs: TextDocumentItem[]): void {
    this.documents = new Map(docs.map((doc) => [doc.uri, doc]));
  }

  private onInteropDocument(params: InteropDocumentNotification): void {
    if (
      params?.kind === "upsert" &&
      params.textDocument &&
      /\.[cm]?[jt]sx?$/.test(params.textDocument.uri)
    ) {
      const current = this.interopDocuments.get(params.textDocument.uri);
      if (
        current &&
        current.version === params.textDocument.version &&
        current.text === params.textDocument.text &&
        current.languageId === params.textDocument.languageId
      )
        return;
      this.advanceDocumentRevision();
      this.interopDocuments.set(params.textDocument.uri, params.textDocument);
    } else if (
      params?.kind === "close" &&
      this.interopDocuments.delete(params.uri)
    ) {
      this.advanceDocumentRevision();
    }
  }

  private renameInWorker(
    method: "prepare",
    params: PrepareRenameParams,
  ): Promise<ReturnType<typeof prepareRename>>;
  private renameInWorker(
    method: "rename",
    params: RenameParams,
  ): Promise<ReturnType<typeof rename>>;
  private renameInWorker(
    method: "prepare" | "rename",
    params: PrepareRenameParams | RenameParams,
  ): Promise<ReturnType<typeof prepareRename> | ReturnType<typeof rename>> {
    if (!this.renameWorker) {
      try {
        const worker = new Worker(
          new URL("./rename-worker.js", import.meta.url),
          { execArgv: [] },
        );
        worker.unref();
        this.renameWorker = worker;
        worker.on("message", (message: { id: number; result: unknown }) => {
          const pending = this.pendingRenames.get(message.id);
          if (!pending) return;
          this.pendingRenames.delete(message.id);
          pending.resolve(
            pending.revision === this.documentRevision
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
        this.connection?.console.warn(
          `Failed to start renameWorker: ${toErrorMessage(error)}`,
        );
        return Promise.resolve(null);
      }
    }
    const id = ++this.renameWorkerId;
    return new Promise((resolve) => {
      this.pendingRenames.set(id, { revision: this.documentRevision, resolve });
      try {
        this.renameWorker!.postMessage({
          id,
          method,
          params,
          roots: this.workspaceRoots.map((root) => pathToFileURL(root).href),
          documents: [
            ...this.documents.values(),
            ...this.interopDocuments.values(),
          ],
        });
      } catch (error) {
        this.connection?.console.warn(
          `Failed to post to renameWorker: ${toErrorMessage(error)}`,
        );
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

  public onRenameHandler(params: RenameParams): WorkspaceEdit | null {
    const entry = this.resolveDocument(params);
    if (!entry) return null;
    const { uri, doc } = entry;
    if (this.isInitialized && !this.inWorkspace(uri)) return null;
    const snapshot = this.workspaceSnapshot();
    if (this.isInitialized && (!this.workspaceRoots.length || !snapshot))
      return null;
    const docs = snapshot?.fun ?? this.getDocuments();
    this.parsedDocuments.retain(docs);
    const selected = prepareRename(
      doc.text,
      uri,
      params.position,
      docs,
      this.parsedDocuments,
    );
    if (!selected || !("placeholder" in selected)) return null;
    const name = selected.placeholder;
    const identifier = new RegExp(
      `(^|[^\\w$])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\w$]|$)`,
    );
    for (const file of docs) {
      if (!identifier.test(file.text)) continue;
      if (!this.parsedDocuments.get(file).ast) return null;
    }
    let edit = rename(
      doc.text,
      uri,
      params.position,
      params.newName,
      docs,
      this.parsedDocuments,
    );
    if (
      this.isInitialized &&
      edit?.changes &&
      Object.keys(edit.changes).some((target) => !this.inWorkspace(target))
    )
      return null;
    if (edit?.changes)
      for (const file of docs) {
        if (!edit.changes[file.uri]) continue;
        const ast = this.parsedDocuments.get(file).ast;
        if (!ast) return null;
        for (const item of ast.body) {
          if (
            item.kind !== "ExportDeclaration" ||
            item.declaration.kind !== "SchemaDeclaration"
          )
            continue;
          const id = item.declaration.id;
          if (
            !edit.changes[file.uri].some(
              (change) =>
                change.range.start.line === id.span.start.line - 1 &&
                change.range.start.character === id.span.start.column - 1,
            )
          )
            continue;
          const companion = new RegExp(
            `\\b${id.name}(?:FromUnknown|DecodeChecked|Checked)\\b`,
          );
          if (
            [...docs, ...(snapshot?.interop ?? [])].some((candidate) =>
              companion.test(candidate.text),
            )
          )
            return null;
        }
      }
    if (edit && snapshot) {
      try {
        edit = renameInterop(
          docs,
          snapshot.interop,
          edit,
          name,
          params.newName,
          this.workspaceRoots,
          this.interopRenameSession,
          this.parsedDocuments,
        );
      } catch (error) {
        if (!isExpectedSyntaxError(error)) throw error;
        return null;
      }
    }
    if (
      this.isInitialized &&
      edit?.changes &&
      Object.keys(edit.changes).some((target) => !this.inWorkspace(target))
    )
      return null;
    return edit;
  }

  private inWorkspace(uri: string): boolean {
    if (!uri.startsWith("file:")) return false;
    let path: string;
    try {
      path = fileURLToPath(uri);
    } catch (error) {
      if (!isExpectedUriError(error)) throw error;
      return false;
    }
    return this.workspaceRoots.some((root) => {
      const child = relative(root, path);
      return (
        child !== ".." &&
        !child.startsWith(`..${process.platform === "win32" ? "\\" : "/"}`) &&
        !isAbsolute(child)
      );
    });
  }

  private workspaceSnapshot(allowIncomplete = false) {
    return workspaceSnapshot(
      this.workspaceRoots,
      this.documents.values(),
      this.interopDocuments.values(),
      { allowIncomplete },
    );
  }

  public async handleMessage(msg: Message): Promise<ResponseMessage | void> {
    if ("id" in msg && msg.id !== undefined && msg.id !== null) {
      return this.handleRequest(msg as RequestMessage);
    } else if ("method" in msg) {
      this.handleNotification(msg as NotificationMessage);
      return undefined;
    }
    return undefined;
  }

  private async handleRequest(req: RequestMessage): Promise<ResponseMessage> {
    if (req.method === "initialize") {
      const result = this.onInitializeHandler(req.params as InitializeParams);
      return {
        jsonrpc: "2.0",
        id: req.id,
        result,
      };
    }

    if (!this.isInitialized) {
      return {
        jsonrpc: "2.0",
        id: req.id,
        error: {
          code: ErrorCodes.ServerNotInitialized,
          message: "Server has not been initialized",
        },
      };
    }

    if (this.isShutdown) {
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
      const result = this.onShutdownHandler();
      return {
        jsonrpc: "2.0",
        id: req.id,
        result,
      };
    }

    if (req.method === "textDocument/formatting") {
      const result = this.onFormattingHandler(
        req.params as DocumentFormattingParams,
      );
      return {
        jsonrpc: "2.0",
        id: req.id,
        result,
      };
    }

    if (req.method === "textDocument/codeAction") {
      return {
        jsonrpc: "2.0",
        id: req.id,
        result: await this.codeActionInWorker(req.params as CodeActionParams),
      };
    }

    if (req.method === "textDocument/definition") {
      const result = this.onDefinitionHandler(req.params as DefinitionParams);
      return {
        jsonrpc: "2.0",
        id: req.id,
        result,
      };
    }

    if (req.method === "textDocument/hover") {
      const result = await this.onHoverHandler(req.params as HoverParams);
      return {
        jsonrpc: "2.0",
        id: req.id,
        result,
      };
    }

    if (req.method === "textDocument/signatureHelp") {
      return {
        jsonrpc: "2.0",
        id: req.id,
        result: this.onSignatureHelpHandler(req.params as SignatureHelpParams),
      };
    }

    if (req.method === "textDocument/inlayHint") {
      const result = this.onInlayHintHandler(req.params as InlayHintParams);
      return {
        jsonrpc: "2.0",
        id: req.id,
        result,
      };
    }

    if (req.method === "textDocument/completion") {
      return {
        jsonrpc: "2.0",
        id: req.id,
        result: this.onCompletionHandler(req.params as CompletionParams),
      };
    }

    if (req.method === "textDocument/documentSymbol")
      return {
        jsonrpc: "2.0",
        id: req.id,
        result: this.onDocumentSymbolHandler(
          req.params as DocumentSymbolParams,
        ),
      };
    if (req.method === "textDocument/documentHighlight")
      return {
        jsonrpc: "2.0",
        id: req.id,
        result: this.onDocumentHighlightHandler(
          req.params as DocumentHighlightParams,
        ),
      };
    if (req.method === "textDocument/foldingRange")
      return {
        jsonrpc: "2.0",
        id: req.id,
        result: this.onFoldingRangeHandler(req.params as FoldingRangeParams),
      };
    if (req.method === "textDocument/selectionRange")
      return {
        jsonrpc: "2.0",
        id: req.id,
        result: this.onSelectionRangeHandler(
          req.params as SelectionRangeParams,
        ),
      };
    if (req.method === "workspace/symbol")
      return {
        jsonrpc: "2.0",
        id: req.id,
        result: this.onWorkspaceSymbolHandler(
          req.params as WorkspaceSymbolParams,
        ),
      };
    if (req.method === "textDocument/references")
      return {
        jsonrpc: "2.0",
        id: req.id,
        result: this.onReferencesHandler(req.params as ReferenceParams),
      };
    if (req.method === "textDocument/prepareRename")
      return {
        jsonrpc: "2.0",
        id: req.id,
        result: await this.renameInWorker(
          "prepare",
          req.params as PrepareRenameParams,
        ),
      };
    if (req.method === "textDocument/rename")
      return {
        jsonrpc: "2.0",
        id: req.id,
        result: await this.renameInWorker("rename", req.params as RenameParams),
      };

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
      this.onInteropDocument(notif.params as InteropDocumentNotification);
      return;
    }
    if (notif.method === "initialized") {
      this.emit("initialized");
      return;
    }

    if (notif.method === "exit") {
      this.onExitHandler();
      return;
    }

    if (notif.method === "textDocument/didOpen") {
      this.onDidOpenHandler(notif.params as DidOpenTextDocumentParams);
      return;
    }

    if (notif.method === "textDocument/didChange") {
      this.onDidChangeHandler(notif.params as DidChangeTextDocumentParams);
      return;
    }

    if (notif.method === "textDocument/didSave") {
      this.onDidSaveHandler(notif.params as DidSaveTextDocumentParams);
      return;
    }

    if (notif.method === "textDocument/didClose") {
      this.onDidCloseHandler(notif.params as DidCloseTextDocumentParams);
      return;
    }
  }

  public validateSource(source: string, uri: string): Diagnostic[] {
    return validateFunkScript(
      source,
      uri,
      undefined,
      this.parsedDocuments,
      sourcesFromDocuments([...this.documents.values()]),
    );
  }

  private resolveWorkerUrl(filename: string): URL {
    const localUrl = new URL(`./${filename}`, import.meta.url);
    // Source-level tests and development load the compiled worker from dist.
    return existsSync(fileURLToPath(localUrl))
      ? localUrl
      : new URL(`../../dist/lsp/${filename}`, import.meta.url);
  }

  private scheduleTypeDiagnostics(
    reason: "edit" | "config" | "immediate" = "immediate",
  ): void {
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
      const request = { revision, documents: this.getDocuments() };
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
        const worker = new Worker(
          this.resolveWorkerUrl("diagnostics-worker.js"),
          {
            execArgv: [],
            workerData: this.options.profileDiagnostics === true,
          },
        );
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
                if (!this.syntaxErrors.has(result.uri))
                  this.publishDiagnostics(
                    result.uri,
                    result.version,
                    result.diagnostics,
                  );
              for (const result of response.pipelineInputs ?? [])
                this.pipelineCompletionInputs.set(result.uri, {
                  source: result.source,
                  version: result.version,
                  inputs: result.inputs,
                });
              if (response.timing)
                this.emit(
                  "diagnosticTiming",
                  response.timing,
                  response.diagnostics,
                );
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

  private stopDiagnosticWorker(): void {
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

  private syncProjectConfigWatchers(): void {
    const directories = new Set(this.workspaceRoots);
    for (const document of this.documents.values()) {
      try {
        const filename = fileURLToPath(document.uri);
        const workspaceRoot = this.workspaceRoots
          .filter((root) => {
            const rel = relative(root, filename);
            return (
              rel === "" ||
              (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel))
            );
          })
          .sort((a, b) => b.length - a.length)[0];
        const cwd = resolve(process.cwd());
        const cwdRelative = relative(cwd, filename);
        const watchRoot =
          workspaceRoot ??
          (cwdRelative === "" ||
          (cwdRelative !== ".." &&
            !cwdRelative.startsWith(`..${sep}`) &&
            !isAbsolute(cwdRelative))
            ? cwd
            : dirname(filename));
        let directory = dirname(filename);
        for (;;) {
          directories.add(directory);
          if (directory === watchRoot || dirname(directory) === directory)
            break;
          directory = dirname(directory);
        }
        const policyRoot = loadProjectConfigForFile(filename).root;
        if (existsSync(join(policyRoot, "funkscript.config.fun")))
          directories.add(policyRoot);
      } catch (error) {
        /* Non-file documents do not have project config files. */
        if (!isExpectedUriError(error)) throw error;
      }
    }

    for (const [directory, watcher] of this.projectConfigWatchers) {
      if (directories.has(directory)) continue;
      watcher.close();
      this.projectConfigWatchers.delete(directory);
    }
    for (const directory of directories) {
      if (this.projectConfigWatchers.has(directory) || !existsSync(directory))
        continue;
      try {
        const watcher = watchDirectory(directory, (_event, filename) => {
          if (filename?.toString() === "funkscript.config.fun")
            this.scheduleTypeDiagnostics("config");
        });
        watcher.on("error", () => {
          watcher.close();
          this.projectConfigWatchers.delete(directory);
        });
        this.projectConfigWatchers.set(directory, watcher);
      } catch (error) {
        /* Some virtual or restricted workspaces cannot be watched. */
        if (!isExpectedFsAccessError(error)) {
          this.connection?.console.warn(
            `Failed to watch ${directory}: ${toErrorMessage(error)}`,
          );
        }
      }
    }
  }

  private stopProjectConfigWatchers(): void {
    for (const watcher of this.projectConfigWatchers.values()) watcher.close();
    this.projectConfigWatchers.clear();
  }

  public publishDiagnostics(
    uri: string,
    version: number | undefined,
    diagnostics: Diagnostic[],
  ): void {
    const params: PublishDiagnosticsParams = {
      uri,
      ...(version !== undefined ? { version } : {}),
      diagnostics,
    };

    this.emit("diagnostics", params);

    if (this.connection) {
      void this.connection.sendDiagnostics(params);
    }
  }

  public onExit(callback: (code: number) => void): this {
    this.on("exit", callback);
    return this;
  }

  public getDocument(uri: string): TextDocumentItem | undefined {
    return this.documents.get(uri);
  }

  public getDocuments(): TextDocumentItem[] {
    return Array.from(this.documents.values());
  }

  public getConnection(): Connection | null {
    return this.connection;
  }

  public dispose(): void {
    this.stopDiagnosticWorker();
    this.stopProjectConfigWatchers();
    this.stopCodeActionWorker();
    this.interopRenameSession.dispose();
    this.parsedDocuments.clear();
    this.stopRenameWorker();
    if (this.connection) {
      this.connection.dispose();
      this.connection = null;
    }
    this.documents.clear();
    this.pipelineCompletionInputs.clear();
    this.syntaxErrors.clear();
    this.interopDocuments.clear();
    this.removeAllListeners();
  }
}
