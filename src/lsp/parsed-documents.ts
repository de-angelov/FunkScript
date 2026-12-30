import type { Program } from "../ast/types.js";
import type { CompileResult } from "../compiler.js";
import type { PipelineCompanionMap } from "../compiler/pipelines/companions.js";
import type { ImportSources } from "./import-sources.js";
import type { Diagnostic } from "vscode-languageserver/node";
import { isExpectedSyntaxError } from "../errors.js";
import { Lexer } from "../lexer/lexer.js";
import { TokenType, type Token } from "../lexer/tokens.js";
import { Parser } from "../parser/parser.js";
import { createTextDocument, lineRangeAt } from "./text-document.js";

export type NavigationDocument = { uri: string; text: string };
export type Occurrence = {
  name: string;
  start: number;
  end: number;
  line: number;
  character: number;
};
export type ParsedDocument = {
  doc: NavigationDocument;
  /** Complete token stream, or null when the lexer rejected the buffer. */
  tokens: Token[] | null;
  /** Tokens emitted before a lexer error, for tolerant tooling. */
  partialTokens: Token[] | null;
  /** Full program AST, or null when parsing reported diagnostics. */
  ast: Program | null;
  /** Program recovered by the parser after diagnostics, for tolerant tooling. */
  partialAst: Program | null;
  /** Lazily computed longest line prefix that parses after a lexer error. */
  cleanPrefixAst?: Program | null;
  occurrences: Occurrence[];
};

function parseStrictProgram(doc: NavigationDocument): Program | null {
  try {
    const tokens = new Lexer(doc.text, doc.uri).tokenize();
    const parser = new Parser(tokens, doc.uri, doc.text);
    const program = parser.parse({ throwOnError: false });
    return parser.getDiagnostics().length === 0 ? program : null;
  } catch (error) {
    if (!isExpectedSyntaxError(error)) throw error;
    return null;
  }
}

function parseCleanPrefixAst(
  doc: NavigationDocument,
  partialTokens: readonly Token[],
): Program | null {
  const textDocument = createTextDocument(doc.text, doc.uri);
  const lastTokenLine = partialTokens.at(-1)?.span.start.line ?? 1;
  const start = Math.min(textDocument.lineCount - 1, lastTokenLine);
  for (let end = start; end >= 1; end--) {
    const endRange = lineRangeAt(textDocument, end - 1);
    if (!endRange) continue;
    const candidate = textDocument.getText({
      start: { line: 0, character: 0 },
      end: endRange.end,
    });
    const ast = parseStrictProgram({ uri: doc.uri, text: candidate });
    if (ast) return ast;
  }
  return null;
}

/** Parse the longest line prefix before a lexer error, caching it per document. */
export function getCleanPrefixAst(parsed: ParsedDocument): Program | null {
  if (parsed.tokens !== null) return null;
  if (parsed.cleanPrefixAst !== undefined) return parsed.cleanPrefixAst;
  parsed.cleanPrefixAst = parseCleanPrefixAst(
    parsed.doc,
    parsed.partialTokens ?? [],
  );
  return parsed.cleanPrefixAst;
}

function parseNavigationDocument(doc: NavigationDocument): ParsedDocument {
  let tokens: Token[] | null = null;
  let partialTokens: Token[] | null = null;
  let ast: Program | null = null;
  let partialAst: Program | null = null;
  let occurrences: Occurrence[] = [];
  try {
    const lexed = new Lexer(doc.text, doc.uri).tokenizeRecovering();
    partialTokens = lexed.error ? lexed.tokens : null;
    tokens = lexed.error ? null : lexed.tokens;
    if (tokens) {
      occurrences = tokens
        .filter(
          (token) =>
            token.type === TokenType.IDENTIFIER ||
            token.type === TokenType.UPPER_IDENTIFIER,
        )
        .map((token) => ({
          name: token.value,
          start: token.span.start.offset,
          end: token.span.end.offset,
          line: token.span.start.line - 1,
          character: token.span.start.column - 1,
        }));
      const parser = new Parser(tokens, doc.uri, doc.text);
      const program = parser.parse({ throwOnError: false });
      if (parser.getDiagnostics().length === 0) ast = program;
      else partialAst = program;
    }
  } catch (error) {
    /* Invalid documents are cached as invalid until their contents change. */
    if (!isExpectedSyntaxError(error)) throw error;
  }
  return {
    doc: { uri: doc.uri, text: doc.text },
    tokens,
    partialTokens,
    ast,
    partialAst,
    occurrences,
  };
}

function hashText(text: string): number {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Content signature for a compilation unit: the source plus every virtual
 * dependency. Cached compile results are only reused while this matches.
 */
export function compilationSignature(
  source: string,
  virtualSources: ReadonlyMap<string, string>,
): string {
  const dependencies = [...virtualSources]
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([file, text]) => `${file}#${text.length}#${hashText(text)}`)
    .join("|");
  return `${source.length}#${hashText(source)}|${dependencies}`;
}

/** Reuse lexing and parsing only when the full source text is identical. */
export class ParsedDocumentCache {
  private readonly entries = new Map<string, ParsedDocument>();
  private readonly compiled = new Map<
    string,
    { signature: string; result: CompileResult }
  >();
  private readonly pipelines = new Map<
    string,
    { sources: ReadonlyMap<string, string>; facts: PipelineCompanionMap }
  >();
  private readonly validations = new Map<
    string,
    {
      sources: ReadonlyMap<string, string>;
      version: number | undefined;
      diagnostics: Diagnostic[];
    }
  >();
  private readonly imports = new Map<
    string,
    {
      signature: string;
      result: ImportSources;
      diskInputs: ReadonlyMap<string, string>;
    }
  >();

  get(doc: NavigationDocument): ParsedDocument {
    const existing = this.entries.get(doc.uri);
    if (existing?.doc.text === doc.text) return existing;
    const parsed = parseNavigationDocument(doc);
    this.entries.set(doc.uri, parsed);
    return parsed;
  }

  /** Reuse a compile result while the source and its dependencies are unchanged. */
  getCompiled(uri: string, signature: string): CompileResult | undefined {
    const entry = this.compiled.get(uri);
    return entry?.signature === signature ? entry.result : undefined;
  }

  setCompiled(uri: string, signature: string, result: CompileResult): void {
    this.compiled.set(uri, { signature, result });
  }

  pipelineFacts(
    uri: string,
    sources: ReadonlyMap<string, string>,
    infer: () => PipelineCompanionMap,
  ): PipelineCompanionMap {
    const cached = this.pipelines.get(uri);
    if (
      cached?.sources.size === sources.size &&
      [...sources].every(([file, text]) => cached.sources.get(file) === text)
    )
      return cached.facts;
    const facts = infer();
    this.pipelines.set(uri, { sources, facts });
    return facts;
  }

  validate(
    uri: string,
    sources: ReadonlyMap<string, string>,
    version: number | undefined,
    run: () => Diagnostic[],
  ): Diagnostic[] {
    const entry = this.validations.get(uri);
    if (
      entry?.version === version &&
      entry?.sources.size === sources.size &&
      [...sources].every(([file, text]) => entry.sources.get(file) === text)
    )
      return [...entry.diagnostics];
    const diagnostics = run();
    this.validations.set(uri, {
      sources,
      version,
      diagnostics: [...diagnostics],
    });
    return diagnostics;
  }

  getImportSources(
    uri: string,
    signature: string,
    diskInputStamp: (file: string) => string | undefined,
  ): ImportSources | undefined {
    const entry = this.imports.get(uri);
    if (!entry || entry.signature !== signature) return undefined;
    for (const [file, stamp] of entry.diskInputs)
      if (diskInputStamp(file) !== stamp) {
        this.imports.delete(uri);
        return undefined;
      }
    return entry.result;
  }

  setImportSources(
    uri: string,
    signature: string,
    result: ImportSources,
    diskInputs: ReadonlyMap<string, string>,
  ): void {
    this.imports.set(uri, { signature, result, diskInputs });
  }

  retain(docs: NavigationDocument[]): void {
    const keep = new Set(docs.map((doc) => doc.uri));
    for (const uri of this.entries.keys())
      if (!keep.has(uri)) this.entries.delete(uri);
    for (const uri of this.compiled.keys())
      if (!keep.has(uri)) this.compiled.delete(uri);
    for (const uri of this.pipelines.keys())
      if (!keep.has(uri)) this.pipelines.delete(uri);
    for (const uri of this.validations.keys())
      if (!keep.has(uri)) this.validations.delete(uri);
    for (const uri of this.imports.keys())
      if (!keep.has(uri)) this.imports.delete(uri);
  }

  delete(uri: string): void {
    this.entries.delete(uri);
    this.compiled.delete(uri);
    this.pipelines.delete(uri);
    this.validations.delete(uri);
    this.imports.delete(uri);
  }

  clear(): void {
    this.entries.clear();
    this.compiled.clear();
    this.pipelines.clear();
    this.validations.clear();
    this.imports.clear();
  }
}

export function getParsedDocument(
  source: string,
  uri: string,
  cache?: ParsedDocumentCache,
): ParsedDocument {
  if (cache) return cache.get({ uri, text: source });
  return parseNavigationDocument({ uri, text: source });
}
