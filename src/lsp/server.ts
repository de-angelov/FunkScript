import { DocumentStore } from "./documents.js";
import { ConfigWatcher } from "./config-watcher.js";
import { RequestWorkers } from "./worker-manager.js";
import { DiagnosticScheduler } from "./diagnostic-scheduler.js";
import { LspProtocol, NormalizingMessageReader } from "./protocol.js";
import { workspaceSnapshot } from "./workspace.js";
import { EventEmitter } from "node:events";
import { isAbsolute, relative, resolve } from "node:path";
import type { Readable, Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import { isExpectedSyntaxError, isExpectedUriError } from "../errors.js";

import {
  createConnection,
  CodeActionKind,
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
  type PrepareRenameParams,
  type PrepareRenameResult,
  type PublishDiagnosticsParams,
  type ReferenceParams,
  type RenameParams,
  type SelectionRange,
  type SelectionRangeParams,
  type SignatureHelp,
  type SignatureHelpParams,
  type ResponseMessage,
  type SymbolInformation,
  type TextDocumentItem,
  type TextEdit,
  type WorkspaceEdit,
  type WorkspaceSymbolParams,
} from "vscode-languageserver/node";
import { loadFormatConfigForFile } from "../compiler/project-config.js";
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
import { findSelectionRanges } from "./selection.js";
import {
  fullDocumentRange,
  lineTextAt,
  toTextDocument,
} from "./text-document.js";
import { validateFunkScript, validateSyntax } from "./validation.js";
export { toDiagnostic, validateFunkScript } from "./validation.js";

export class FunkScriptLspServer extends EventEmitter {
  private readonly store = new DocumentStore();
  private readonly warn = (message: string) =>
    this.connection?.console.warn(message);
  private readonly workers = new RequestWorkers(
    this.store,
    () => this.workspaceRoots,
    () =>
      this.clientCapabilities?.workspace?.workspaceEdit?.documentChanges ===
      true,
    this.warn,
  );
  private readonly scheduler = new DiagnosticScheduler(
    this.store,
    () => this.options.profileDiagnostics === true,
    (uri, version, diagnostics) =>
      this.publishDiagnostics(uri, version, diagnostics),
    (timing, diagnostics) => this.emit("diagnosticTiming", timing, diagnostics),
  );
  private readonly configWatcher = new ConfigWatcher(
    () => this.scheduler.schedule("config"),
    this.warn,
  );
  private readonly protocol = new LspProtocol(
    this,
    this.store,
    this.workers,
    () => this.isInitialized,
    () => this.isShutdown,
  );
  private isInitialized = false;
  private isShutdown = false;
  private clientCapabilities: InitializeParams["capabilities"] | undefined =
    undefined;
  private workspaceRoots: string[] = [];
  private readonly interopRenameSession = new InteropRenameSession();
  private connection: Connection | null = null;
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
    this.protocol.setupConnection(connection);
    connection.listen();
    return connection;
  }

  public onInitializeHandler(params: InitializeParams): InitializeResult {
    this.isInitialized = true;
    this.clientCapabilities = params?.capabilities;
    this.workers.stop();
    this.scheduler.stop();
    this.store.reset();
    this.interopRenameSession.dispose();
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
    this.configWatcher.sync(this.workspaceRoots, this.store.documents.values());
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
    this.workers.stop();
    this.scheduler.stop();
    this.configWatcher.stop();
    return null;
  }

  public onExitHandler(): void {
    const exitCode = this.isShutdown ? 0 : 1;
    this.emit("exit", exitCode);
  }

  public onDidOpenHandler(params: DidOpenTextDocumentParams): void {
    if (params?.textDocument) {
      this.updateDocument(params.textDocument, "immediate");
    }
  }

  public onDidChangeHandler(params: DidChangeTextDocumentParams): void {
    if (params?.textDocument && Array.isArray(params.contentChanges)) {
      this.updateDocument(this.store.changedDocument(params), "edit");
    }
  }

  public onDidSaveHandler(params: DidSaveTextDocumentParams): void {
    if (this.store.resolveDocument(params)) this.scheduler.schedule();
  }

  private updateDocument(
    document: TextDocumentItem,
    reason: "edit" | "immediate",
  ): void {
    this.store.update(document);
    this.workers.cancelCodeActionsFor(document.uri);
    this.configWatcher.sync(this.workspaceRoots, this.store.documents.values());
    const diagnostics = validateSyntax(
      document.text,
      document.uri,
      document.version,
    ).diagnostics;
    if (diagnostics.length) this.store.syntaxErrors.add(document.uri);
    else this.store.syntaxErrors.delete(document.uri);
    this.publishDiagnostics(document.uri, document.version, diagnostics);
    this.scheduler.schedule(reason);
  }

  public onDidCloseHandler(params: DidCloseTextDocumentParams): void {
    if (params?.textDocument) {
      this.workers.cancelCodeActionsFor(params.textDocument.uri);
      this.store.close(params.textDocument.uri);
      this.configWatcher.sync(
        this.workspaceRoots,
        this.store.documents.values(),
      );
      this.scheduler.schedule();
      this.publishDiagnostics(params.textDocument.uri, undefined, []);
    }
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
    const entry = this.store.resolveDocument(params);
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

  public onCodeActionHandler(params: CodeActionParams): CodeAction[] {
    const entry = this.store.resolveDocument(params);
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
          this.store.parsedDocuments,
        ),
      ),
    );

    actions.push(
      ...this.collectSyntaxSafe(() =>
        findImportCodeActions(
          doc.text,
          uri,
          params.range,
          this.store.parsedDocuments,
        ),
      ),
    );

    actions.push(
      ...findThunkPipelineCodeActions(
        doc.text,
        uri,
        params.range,
        this.store.parsedDocuments,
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
    const entry = this.store.resolveDocument(params);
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
    const entry = this.store.resolveDocument(params);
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
      this.store.parsedDocuments,
    );
  }

  public async onHoverHandler(params: HoverParams): Promise<Hover | null> {
    const entry = this.store.resolveDocument(params);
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
      hasRelativeImportedName(doc.text, uri, word, this.store.parsedDocuments)
    ) {
      let imported = await importedFunSchemaHover(
        doc.text,
        uri,
        params.position,
        this.getDocuments(),
        this.store.parsedDocuments,
      );
      if (!imported) {
        const snapshot = this.workspaceSnapshot(true);
        if (snapshot)
          imported = await importedFunSchemaHover(
            doc.text,
            uri,
            params.position,
            snapshot.fun,
            this.store.parsedDocuments,
          );
      }
      if (imported) return imported;
    }
    return findHoverAsync(
      doc.text,
      uri,
      params.position,
      this.store.parsedDocuments,
      this.getDocuments(),
    );
  }

  public onInlayHintHandler(params: InlayHintParams): InlayHint[] {
    const entry = this.store.resolveDocument(params);
    if (!entry) return [];
    return findInlayHints(
      entry.doc.text,
      entry.uri,
      params?.range,
      this.store.parsedDocuments,
      this.getDocuments(),
    );
  }

  public onSignatureHelpHandler(
    params: SignatureHelpParams,
  ): SignatureHelp | null {
    const entry = this.store.resolveDocument(params);
    if (!entry || !params?.position) return null;
    return findSignatureHelp(
      entry.doc.text,
      entry.uri,
      params.position,
      this.getDocuments(),
      this.store.parsedDocuments,
      this.options.profileSignatureHelp
        ? (timing) => this.emit("signatureHelpTiming", timing)
        : undefined,
    );
  }

  public onCompletionHandler(params: CompletionParams): CompletionItem[] {
    const entry = this.store.resolveDocument(params);
    if (!entry || !params?.position) return [];
    return complete(
      entry.doc.text,
      entry.uri,
      params.position,
      this.getDocuments(),
      this.store.pipelineCompletionInputs.get(entry.uri),
      this.store.parsedDocuments,
    );
  }

  public onDocumentSymbolHandler(
    params: DocumentSymbolParams,
  ): DocumentSymbol[] {
    const entry = this.store.resolveDocument(params);
    return entry
      ? documentSymbols(entry.doc.text, entry.uri, this.store.parsedDocuments)
      : [];
  }

  public onFoldingRangeHandler(params: FoldingRangeParams): FoldingRange[] {
    const entry = this.store.resolveDocument(params);
    return entry
      ? findFoldingRanges(entry.doc.text, entry.uri, this.store.parsedDocuments)
      : [];
  }

  public onSelectionRangeHandler(
    params: SelectionRangeParams,
  ): SelectionRange[] {
    const entry = this.store.resolveDocument(params);
    if (!entry || !params?.positions?.length) return [];
    return findSelectionRanges(
      entry.doc.text,
      entry.uri,
      params.positions,
      this.store.parsedDocuments,
    );
  }

  public onDocumentHighlightHandler(
    params: DocumentHighlightParams,
  ): DocumentHighlight[] {
    const entry = this.store.resolveDocument(params);
    if (!entry || !params?.position) return [];
    return findDocumentHighlights(
      entry.doc.text,
      entry.uri,
      params.position,
      this.workspaceSnapshot(true)?.fun ?? this.getDocuments(),
      this.store.parsedDocuments,
    );
  }

  public onWorkspaceSymbolHandler(
    params: WorkspaceSymbolParams,
  ): SymbolInformation[] {
    return workspaceSymbols(
      this.workspaceSnapshot(true)?.fun ?? this.getDocuments(),
      params?.query ?? "",
      this.store.parsedDocuments,
    );
  }

  public onReferencesHandler(params: ReferenceParams): Location[] {
    const entry = this.store.resolveDocument(params);
    return entry
      ? references(
          entry.doc.text,
          entry.uri,
          params.position,
          this.workspaceSnapshot(true)?.fun ?? this.getDocuments(),
          params.context.includeDeclaration,
          this.store.parsedDocuments,
        )
      : [];
  }

  public onPrepareRenameHandler(
    params: PrepareRenameParams,
  ): PrepareRenameResult | null {
    const entry = this.store.resolveDocument(params);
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
      this.store.parsedDocuments,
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
    this.store.replaceSnapshot(docs);
  }

  public onRenameHandler(params: RenameParams): WorkspaceEdit | null {
    const entry = this.store.resolveDocument(params);
    if (!entry) return null;
    const { uri, doc } = entry;
    if (this.isInitialized && !this.inWorkspace(uri)) return null;
    const snapshot = this.workspaceSnapshot();
    if (this.isInitialized && (!this.workspaceRoots.length || !snapshot))
      return null;
    const docs = snapshot?.fun ?? this.getDocuments();
    this.store.parsedDocuments.retain(docs);
    const selected = prepareRename(
      doc.text,
      uri,
      params.position,
      docs,
      this.store.parsedDocuments,
    );
    if (!selected || !("placeholder" in selected)) return null;
    const name = selected.placeholder;
    const identifier = new RegExp(
      `(^|[^\\w$])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\w$]|$)`,
    );
    for (const file of docs) {
      if (!identifier.test(file.text)) continue;
      if (!this.store.parsedDocuments.get(file).ast) return null;
    }
    let edit = rename(
      doc.text,
      uri,
      params.position,
      params.newName,
      docs,
      this.store.parsedDocuments,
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
        const ast = this.store.parsedDocuments.get(file).ast;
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
            `\\b${id.name}(?:DecodeChecked|Checked)\\b`,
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
          this.store.parsedDocuments,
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
      this.store.documents.values(),
      this.store.interopDocuments.values(),
      { allowIncomplete },
    );
  }

  public handleMessage(msg: Message): Promise<ResponseMessage | void> {
    return this.protocol.handleMessage(msg);
  }

  public validateSource(source: string, uri: string): Diagnostic[] {
    return validateFunkScript(
      source,
      uri,
      undefined,
      this.store.parsedDocuments,
      sourcesFromDocuments([...this.store.documents.values()]),
    );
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
    return this.store.documents.get(uri);
  }

  public getDocuments(): TextDocumentItem[] {
    return Array.from(this.store.documents.values());
  }

  public getConnection(): Connection | null {
    return this.connection;
  }

  public dispose(): void {
    this.scheduler.stop();
    this.configWatcher.stop();
    this.workers.stop();
    this.interopRenameSession.dispose();
    if (this.connection) {
      this.connection.dispose();
      this.connection = null;
    }
    this.store.dispose();
    this.removeAllListeners();
  }
}
