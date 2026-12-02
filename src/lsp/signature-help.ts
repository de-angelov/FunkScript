import * as Effect from "effect/Effect";
import { fileURLToPath } from "node:url";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";
import {
  MarkupKind,
  type Position,
  type SignatureHelp,
} from "vscode-languageserver/node";
import { compileString } from "../compiler.js";
import { TypeScriptCompilationContext } from "../compiler/typescript-context.js";
import { resolveFunModule } from "../compiler/modules/resolution.js";
import { FunScriptError } from "../errors.js";
import { Lexer } from "../lexer/lexer.js";
import { TokenType, type Token } from "../lexer/tokens.js";
import {
  getParsedDocument,
  type ParsedDocumentCache,
} from "./parsed-documents.js";
import { createTextDocument, strictOffsetAt } from "./text-document.js";

const marker = "__funkscript_signature_help_argument__";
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
  return { start, end: offset, index, closed: false };
}

export function findSignatureHelp(
  source: string,
  uri: string,
  position: Position,
  documents: ReadonlyArray<{ uri: string; text: string }> = [],
  cache?: ParsedDocumentCache,
): SignatureHelp | null {
  const offset = cursorOffset(source, position);
  if (offset === undefined || source.includes(marker)) return null;
  try {
    let tokens: Token[] | null = cache
      ? getParsedDocument(source, uri, cache).tokens
      : null;
    if (!tokens) {
      try {
        tokens = new Lexer(source, uri).tokenize();
      } catch (error) {
        if (!(error instanceof FunScriptError)) throw error;
        // The cursor is often inside a string that has not been closed yet.
        tokens = new Lexer(
          source.slice(0, offset) + '"' + source.slice(offset),
          uri,
        ).tokenize();
      }
    }
    const active = activeArgument(tokens, offset);
    if (!active) return null;
    const repaired =
      `ts { declare const ${marker}: any; }\n` +
      source.slice(0, active.start) +
      marker +
      (active.closed ? "" : ")") +
      source.slice(active.end);
    const filename = uri.startsWith("file:") ? fileURLToPath(uri) : uri;
    const context = new TypeScriptCompilationContext(filename);
    const result = Effect.runSync(
      compileString(repaired, filename, { context, sourcemap: false }),
    );
    const openFiles = new Map<string, string>();
    for (const document of documents) {
      if (document.uri.startsWith("file:")) {
        openFiles.set(resolve(fileURLToPath(document.uri)), document.text);
      }
    }
    const auxiliary = new Map<string, string>();
    for (const declaration of result.ast.body) {
      if (declaration.kind !== "ImportDeclaration") continue;
      const specifier = declaration.source.parts
        .map((part) => (part.kind === "StringRawPart" ? part.value : ""))
        .join("");
      const target = resolveFunModule(
        filename,
        specifier,
        (file) => openFiles.has(file) || existsSync(file),
      );
      if (!target) continue;
      const virtualFile = target.replace(
        /\.funx?$/,
        target.endsWith(".funx") ? ".tsx" : ".ts",
      );
      // A real TypeScript sibling must never masquerade as an explicit FunkScript import.
      if (existsSync(virtualFile)) return null;
      const importedSource =
        openFiles.get(target) ?? readFileSync(target, "utf8");
      const imported = Effect.runSync(
        compileString(importedSource, target, { sourcemap: false }),
      );
      auxiliary.set(virtualFile, imported.typescript);
    }
    if (auxiliary.size) context.setAuxiliarySources(auxiliary);
    const checked = context.check(result.typescript);
    if (!checked) return null;
    let call: ts.CallExpression | undefined;
    const visit = (node: ts.Node): void => {
      if (
        ts.isIdentifier(node) &&
        node.text === marker &&
        ts.isCallExpression(node.parent) &&
        node.parent.arguments.includes(node)
      )
        call = node.parent;
      else ts.forEachChild(node, visit);
    };
    visit(checked.sourceFile);
    if (!call) return null;
    const signatures = checked.checker
      .getTypeAtLocation(call.expression)
      .getCallSignatures();
    if (!signatures.length) return null;
    const resolved = checked.checker.getResolvedSignature(call);
    const selected = Math.max(
      0,
      signatures.findIndex(
        (signature) =>
          signature === resolved ||
          (resolved &&
            signature.getDeclaration() === resolved.getDeclaration()),
      ),
    );
    return {
      signatures: signatures.map((signature) => ({
        label: checked.checker.signatureToString(
          signature,
          call,
          ts.TypeFormatFlags.NoTruncation,
        ),
        documentation: {
          kind: MarkupKind.Markdown,
          value: ts.displayPartsToString(
            signature.getDocumentationComment(checked.checker),
          ),
        },
        parameters: signature.getParameters().map((parameter) => ({
          label: parameter.getName(),
          documentation: {
            kind: MarkupKind.Markdown,
            value: ts.displayPartsToString(
              parameter.getDocumentationComment(checked.checker),
            ),
          },
        })),
      })),
      activeSignature: selected,
      activeParameter: active.index,
    };
  } catch (error) {
    if (
      error instanceof FunScriptError ||
      error instanceof URIError ||
      error instanceof TypeError
    )
      return null;
    throw error;
  }
}
