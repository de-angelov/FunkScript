import * as Effect from "effect/Effect";
import { statSync } from "node:fs";
import { performance } from "node:perf_hooks";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { type Position, type SignatureHelp } from "vscode-languageserver/node";
import { compileString } from "../compiler.js";
import { TypeScriptCompilationContext } from "../compiler/typescript-context.js";
import { FunkScriptError } from "../errors.js";
import { Lexer } from "../lexer/lexer.js";
import { TokenType, type Token } from "../lexer/tokens.js";
import {
  collectImportSources,
  sourcesFromDocuments,
} from "./import-sources.js";
import {
  compilationSignature,
  getParsedDocument,
  type ParsedDocumentCache,
} from "./parsed-documents.js";
import { createTextDocument, strictOffsetAt } from "./text-document.js";
import { signatureHelpTypeScript7 } from "./signature-help-ts7.js";

const marker = "__funkscript_signature_help_argument__";

function importSourceDiskInputs(
  filename: string,
  virtualSources: ReadonlyMap<string, string>,
  openSources: ReadonlyMap<string, string>,
): Map<string, string> {
  const inputs = new Map<string, string>();
  const paths = new Set([filename, ...virtualSources.keys()]);
  for (const sourcePath of paths) {
    const file = path.resolve(sourcePath);
    if (file !== path.resolve(filename) && !openSources.has(file)) {
      const stamp = importSourceDiskStamp(file);
      if (stamp !== undefined) inputs.set(file, stamp);
    }
    const directory = path.dirname(file);
    const directoryStamp = importSourceDiskStamp(directory);
    if (directoryStamp !== undefined) inputs.set(directory, directoryStamp);
  }
  return inputs;
}

function importSourceDiskStamp(file: string): string | undefined {
  try {
    const stat = statSync(file, { bigint: true });
    return `${stat.dev}:${stat.ino}:${stat.mode}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`;
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      (error.code === "ENOENT" || error.code === "ENOTDIR")
    )
      return "missing";
    return undefined;
  }
}

export interface SignatureHelpTiming {
  importsMs: number;
  importCacheHit: boolean;
  compileMs: number;
  compileCacheHit: boolean;
  compilerPasses: {
    schemaFactsMs: number;
    pipelineInferenceMs: number;
    optionalArgumentsMs: number;
  };
  typeScriptLookupMs: number;
  totalMs: number;
}
const opening = new Set([
  TokenType.LPAREN,
  TokenType.LBRACKET,
  TokenType.LBRACE,
]);
const closing = new Map([
  [TokenType.RPAREN, TokenType.LPAREN],
  [TokenType.RBRACKET, TokenType.LBRACKET],
  [TokenType.RBRACE, TokenType.LBRACE],
]);

function cursorOffset(source: string, position: Position): number | undefined {
  return strictOffsetAt(createTextDocument(source), position) ?? undefined;
}

function activeArgument(
  tokens: Token[],
  offset: number,
  sourceLength: number,
): { start: number; end: number; index: number; closed: boolean } | undefined {
  const stack: number[] = [];
  for (
    let i = 0;
    i < tokens.length && tokens[i].span.start.offset < offset;
    i++
  ) {
    const token = tokens[i];
    if (opening.has(token.type)) stack.push(i);
    else if (
      closing.has(token.type) &&
      tokens[stack[stack.length - 1]]?.type === closing.get(token.type)
    )
      stack.pop();
  }
  const openIndex = [...stack]
    .reverse()
    .find((i) => tokens[i].type === TokenType.LPAREN);
  if (openIndex === undefined) return undefined;
  const previous = tokens[openIndex - 1];
  if (
    !previous ||
    ![
      TokenType.IDENTIFIER,
      TokenType.UPPER_IDENTIFIER,
      TokenType.RPAREN,
      TokenType.RBRACKET,
    ].includes(previous.type)
  )
    return undefined;
  let depth = 0;
  let start = tokens[openIndex].span.end.offset;
  let index = 0;
  for (let i = openIndex + 1; i < tokens.length; i++) {
    const token = tokens[i];
    if (
      depth === 0 &&
      (token.type === TokenType.COMMA || token.type === TokenType.RPAREN)
    ) {
      if (token.span.start.offset >= offset)
        return { start, end: token.span.start.offset, index, closed: true };
      if (token.type === TokenType.RPAREN) return undefined;
      start = token.span.end.offset;
      index++;
    } else if (opening.has(token.type)) depth++;
    else if (closing.has(token.type)) depth = Math.max(0, depth - 1);
  }
  return { start, end: sourceLength, index, closed: false };
}

export function findSignatureHelp(
  source: string,
  uri: string,
  position: Position,
  documents: ReadonlyArray<{ uri: string; text: string }> = [],
  cache?: ParsedDocumentCache,
  onTiming?: (timing: SignatureHelpTiming) => void,
): SignatureHelp | null {
  const startedAt = performance.now();
  let importsMs = 0;
  let importCacheHit = false;
  let compileMs = 0;
  let compileCacheHit = false;
  let typeScriptLookupMs = 0;
  const compilerPasses = {
    schemaFactsMs: 0,
    pipelineInferenceMs: 0,
    optionalArgumentsMs: 0,
  };
  const offset = cursorOffset(source, position);
  if (offset === undefined || source.includes(marker)) return null;
  try {
    const parsed = cache ? getParsedDocument(source, uri, cache) : undefined;
    let tokens: Token[] | null = parsed?.tokens ?? null;
    if (!tokens) {
      try {
        tokens = new Lexer(source, uri).tokenize();
      } catch (error) {
        if (!(error instanceof FunkScriptError)) throw error;
        // The cursor is often inside a string that has not been closed yet.
        tokens = new Lexer(
          source.slice(0, offset) + '"' + source.slice(offset),
          uri,
        ).tokenize();
      }
    }
    const active = activeArgument(tokens, offset, source.length);
    if (!active) return null;
    const repaired =
      `ts { declare const ${marker}: any; }\n` +
      source.slice(0, active.start) +
      marker +
      (active.closed ? "" : ")") +
      source.slice(active.end);
    const filename = uri.startsWith("file:") ? fileURLToPath(uri) : uri;
    let stageStart = performance.now();
    const openSources = sourcesFromDocuments(documents);
    openSources.delete(path.resolve(filename));
    const importDeclarations = parsed?.ast?.body
      .filter(
        (item) =>
          item.kind === "ImportDeclaration" ||
          item.kind === "ExportFromDeclaration",
      )
      .map((item) => source.slice(item.span.start.offset, item.span.end.offset))
      .join("\n");
    const importsSignature = compilationSignature(
      `${filename}\0${importDeclarations ?? repaired}`,
      openSources,
    );
    let imports = cache?.getImportSources(
      uri,
      importsSignature,
      importSourceDiskStamp,
    );
    importCacheHit = imports !== undefined;
    if (imports) {
      const virtualSources = new Map(imports.virtualSources);
      virtualSources.set(path.resolve(filename), repaired);
      imports = { virtualSources, auxiliary: imports.auxiliary };
    } else {
      imports = collectImportSources(filename, repaired, openSources);
      cache?.setImportSources(
        uri,
        importsSignature,
        imports,
        importSourceDiskInputs(filename, imports.virtualSources, openSources),
      );
    }
    const { virtualSources, auxiliary } = imports;
    importsMs = performance.now() - stageStart;
    const context = new TypeScriptCompilationContext(filename);
    stageStart = performance.now();
    const signature = compilationSignature(repaired, virtualSources);
    let result = cache?.getCompiled(uri, signature);
    compileCacheHit = result !== undefined;
    if (!result) {
      result = Effect.runSync(
        compileString(repaired, filename, {
          context,
          sourcemap: false,
          virtualSources,
          probeSources: { virtualSources, auxiliary },
          passTiming: compilerPasses,
        }),
      );
      cache?.setCompiled(uri, signature, result);
    }
    compileMs = performance.now() - stageStart;
    const virtualFilename = filename.replace(
      /\.funx?$/,
      filename.endsWith(".funx") ? ".tsx" : ".ts",
    );
    stageStart = performance.now();
    const help = signatureHelpTypeScript7(
      virtualFilename,
      result.typescript,
      marker,
      active.index,
      auxiliary,
    );
    typeScriptLookupMs = performance.now() - stageStart;
    return help;
  } catch (error) {
    if (
      error instanceof FunkScriptError ||
      error instanceof URIError ||
      error instanceof TypeError
    )
      return null;
    throw error;
  } finally {
    onTiming?.({
      importsMs,
      importCacheHit,
      compileMs,
      compileCacheHit,
      compilerPasses,
      typeScriptLookupMs,
      totalMs: performance.now() - startedAt,
    });
  }
}
