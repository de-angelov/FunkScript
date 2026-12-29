import {
  type DidChangeTextDocumentParams,
  type TextDocumentItem,
} from "vscode-languageserver/node";
import { ParsedDocumentCache } from "./parsed-documents.js";

export type InteropDocumentNotification =
  | { kind: "upsert"; textDocument: TextDocumentItem }
  | { kind: "close"; uri: string };

export class DocumentStore {
  public readonly documents: Map<string, TextDocumentItem> = new Map();
  public readonly interopDocuments: Map<string, TextDocumentItem> = new Map();
  public readonly parsedDocuments = new ParsedDocumentCache();
  public readonly pipelineCompletionInputs = new Map<
    string,
    { source: string; version: number; inputs: Array<[number, string]> }
  >();
  private advanceDocumentRevision(): void {
    this.documentRevision++;
  }
  public documentRevision = 0;
  public readonly syntaxErrors = new Set<string>();

  public resolveDocument(
    params: { textDocument?: { uri?: string } } | undefined,
  ): { uri: string; doc: TextDocumentItem } | undefined {
    const uri = params?.textDocument?.uri;
    const doc = uri ? this.documents.get(uri) : undefined;
    return uri && doc ? { uri, doc } : undefined;
  }

  public onInteropDocument(params: InteropDocumentNotification): void {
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

  public update(document: TextDocumentItem): void {
    this.advanceDocumentRevision();
    this.documents.set(document.uri, document);
  }

  public replaceSnapshot(documents: readonly TextDocumentItem[]): void {
    this.dispose();
    for (const doc of documents) this.documents.set(doc.uri, doc);
  }

  public changedDocument(params: DidChangeTextDocumentParams) {
    const doc = this.documents.get(params.textDocument.uri);
    const lastChange = params.contentChanges[params.contentChanges.length - 1];
    const newText = lastChange ? lastChange.text : (doc?.text ?? "");
    const updatedVersion =
      params.textDocument.version ?? (doc ? doc.version + 1 : 1);
    const updatedDoc: TextDocumentItem = {
      uri: params.textDocument.uri,
      languageId: doc?.languageId ?? "funkscript",
      version: updatedVersion,
      text: newText,
    };

    return updatedDoc;
  }
  public close(uri: string) {
    this.advanceDocumentRevision();
    this.documents.delete(uri);
    this.parsedDocuments.delete(uri);
    this.pipelineCompletionInputs.delete(uri);
    this.syntaxErrors.delete(uri);
  }
  public reset() {
    this.advanceDocumentRevision();
    this.interopDocuments.clear();
    this.parsedDocuments.clear();
    this.pipelineCompletionInputs.clear();
  }
  public dispose() {
    this.reset();
    this.documents.clear();
    this.syntaxErrors.clear();
  }
}
