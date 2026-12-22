import { fileURLToPath } from "node:url";
import * as Effect from "effect/Effect";
import {
  MarkupKind,
  type Hover,
  type Position,
} from "vscode-languageserver/node";
import { compileString } from "../compiler.js";
import { pipelineCompanionCandidates } from "../compiler/pipelines/catalog.js";
import { Lexer, LexerError } from "../lexer/lexer.js";
import { inferLspPipelineFacts } from "./pipeline-facts.js";
import { TypeScriptCompilationContext } from "../compiler/typescript-context.js";
import {
  BANNED_KEYWORDS,
  BANNED_SYMBOLS,
  TokenType,
  type Token,
} from "../lexer/tokens.js";
import { detectJsxContext } from "./completion.js";
import { spanToRange } from "./definition.js";
import { getHoverDocumentation } from "./docs.js";
import {
  findMemberHover,
  importedSchemaHover,
  symbolHover,
  symbolHoverFromResult,
} from "./hover-symbol.js";
import { isExpectedHoverError } from "./hover-utils.js";
import { findHoverInAst } from "./hover-ast.js";
import {
  findJsxAttributeHover,
  findJsxTagHover,
  findTokenAtPosition,
  isJsxPunctuationOrTextToken,
  isJsxTagNameToken,
} from "./hover-jsx.js";

export { collapseNativeOverloads } from "./hover-native.js";
import { tryParseProgram } from "./hover-resolve.js";
import type { HoverDocument } from "./hover-types.js";

export type { HoverDocument } from "./hover-types.js";
export { formatTsTypeForFun } from "./hover-format.js";
import {
  collectImportSources,
  sourcesFromDocuments,
} from "./import-sources.js";
import {
  compilationSignature,
  getParsedDocument,
  ParsedDocumentCache,
} from "./parsed-documents.js";
import {
  createTextDocument,
  lineTextAt,
  type TextDocument,
} from "./text-document.js";
function isWordChar(ch: string): boolean {
  return /[\p{ID_Continue}$]/u.test(ch);
}

function findHoverInTokens(
  tokens: Token[],
  posLine: number,
  posCol: number,
  currentLine: string,
  source: string,
  uri: string,
  skipSymbol = false,
  documents?: HoverDocument[],
  cache?: ParsedDocumentCache,
): Hover | null {
  const matched = findTokenAtPosition(tokens, posLine, posCol);
  if (!matched) {
    return null;
  }

  const { token, index: matchedIndex } = matched;
  const isMemberAccess =
    matchedIndex >= 2 && tokens[matchedIndex - 1].type === TokenType.DOT;
  const isOnToken =
    posCol >= token.span.start.column && posCol < token.span.end.column;

  if (token.type === TokenType.REGEX) {
    return {
      contents: {
        kind: MarkupKind.Markdown,
        value: getHoverDocumentation("RegExp")!,
      },
      range: spanToRange(token.span),
    };
  }
  if (token.type === TokenType.JSX_ATTRIBUTE_NAME) {
    return findJsxAttributeHover(
      source,
      uri,
      posLine,
      posCol,
      tokens,
      documents,
      cache,
    );
  }

  if (isJsxPunctuationOrTextToken(token.type)) {
    return null;
  }

  if (isJsxTagNameToken(tokens, matchedIndex)) {
    return findJsxTagHover(
      tokens,
      matchedIndex,
      posLine,
      posCol,
      source,
      uri,
      skipSymbol,
      documents,
      cache,
    );
  }

  // Case A: token is a member after a dot (e.g. `succeed` in `Effect.succeed` or `scoped` in `Layer.scoped`)
  if (
    matchedIndex >= 2 &&
    tokens[matchedIndex - 1].type === TokenType.DOT &&
    (tokens[matchedIndex - 2].type === TokenType.UPPER_IDENTIFIER ||
      tokens[matchedIndex - 2].type === TokenType.IDENTIFIER)
  ) {
    const prefix = tokens[matchedIndex - 2].value;
    // A locally bound value's member must win over a same-named catalog entry
    // such as `Layer.scoped` or `Effect.map`.
    if (isOnToken) {
      const memberHover = findMemberHover(
        source,
        uri,
        tokens,
        matchedIndex,
        documents,
        cache,
      );
      if (memberHover) return memberHover;
    }
    const qualified = `${prefix}.${token.value}`;
    const doc = getHoverDocumentation(qualified);
    if (doc) {
      return {
        contents: {
          kind: MarkupKind.Markdown,
          value: doc,
        },
        range: spanToRange({
          start: tokens[matchedIndex - 2].span.start,
          end: token.span.end,
        }),
      };
    }
  }

  // Case B: cursor is directly on the DOT between prefix and member (e.g. `.` in `Effect.succeed`)
  if (
    token.type === TokenType.DOT &&
    matchedIndex >= 1 &&
    matchedIndex + 1 < tokens.length &&
    (tokens[matchedIndex - 1].type === TokenType.UPPER_IDENTIFIER ||
      tokens[matchedIndex - 1].type === TokenType.IDENTIFIER) &&
    (tokens[matchedIndex + 1].type === TokenType.UPPER_IDENTIFIER ||
      tokens[matchedIndex + 1].type === TokenType.IDENTIFIER)
  ) {
    const qualified = `${tokens[matchedIndex - 1].value}.${tokens[matchedIndex + 1].value}`;
    const doc = getHoverDocumentation(qualified);
    if (doc) {
      return {
        contents: {
          kind: MarkupKind.Markdown,
          value: doc,
        },
        range: spanToRange({
          start: tokens[matchedIndex - 1].span.start,
          end: tokens[matchedIndex + 1].span.end,
        }),
      };
    }
  }

  // Case C: cursor is on prefix followed by DOT and member (e.g. `Effect` in `Effect.succeed`)
  if (
    matchedIndex + 2 < tokens.length &&
    tokens[matchedIndex + 1].type === TokenType.DOT &&
    (tokens[matchedIndex + 2].type === TokenType.UPPER_IDENTIFIER ||
      tokens[matchedIndex + 2].type === TokenType.IDENTIFIER)
  ) {
    const qualified = `${token.value}.${tokens[matchedIndex + 2].value}`;
    const doc = getHoverDocumentation(qualified);

    // If the token itself has documentation (like `Effect` or `Layer`), prioritize the token's own doc
    // when the qualified access is also a known catalog entry; otherwise prefer user symbol hover.
    const ownDoc = getHoverDocumentation(token.value);
    if (ownDoc && doc) {
      return {
        contents: {
          kind: MarkupKind.Markdown,
          value: ownDoc,
        },
        range: spanToRange(token.span),
      };
    }

    if (doc) {
      return {
        contents: {
          kind: MarkupKind.Markdown,
          value: doc,
        },
        range: spanToRange({
          start: token.span.start,
          end: tokens[matchedIndex + 2].span.end,
        }),
      };
    }

    if (!skipSymbol && posCol < token.span.end.column) {
      const tsHover = symbolHover(
        source,
        uri,
        token,
        undefined,
        documents,
        cache,
      );
      if (tsHover) return tsHover;
    }

    if (ownDoc) {
      return {
        contents: {
          kind: MarkupKind.Markdown,
          value: ownDoc,
        },
        range: spanToRange(token.span),
      };
    }
  }

  // A bare stage can be legal only when the source proves its companion. Give
  // the user the exact explicit alternatives before they invoke the compiler.
  if (currentLine.slice(0, token.span.start.column - 1).includes("|>")) {
    const candidates = pipelineCompanionCandidates(token.value);
    if (candidates.length > 1) {
      try {
        const filename = uri.startsWith("file:") ? fileURLToPath(uri) : uri;
        const ast = tryParseProgram(source, uri, tokens, cache);
        if (ast) {
          const resolution = inferLspPipelineFacts(
            uri,
            filename,
            source,
            ast,
            undefined,
            cache,
            sourcesFromDocuments(documents),
          ).stageResolutions.get(token.span.start.offset);
          if (resolution) {
            const resolved = `${resolution.module}.${resolution.method}`;
            const typedHover = skipSymbol
              ? null
              : symbolHover(
                  source,
                  uri,
                  token,
                  resolution.module,
                  documents,
                  cache,
                );
            const typedDetails = typedHover?.contents;
            return {
              contents: {
                kind: MarkupKind.Markdown,
                value: `Resolves to \`${resolved}\`.${typeof typedDetails === "object" && "value" in typedDetails ? `\n\n${typedDetails.value}` : ""}`,
              },
              range: spanToRange(token.span),
            };
          }
        }
      } catch (error) {
        // Incomplete or ambiguous documents still get the candidate guidance.
        if (!isExpectedHoverError(error)) throw error;
      }
      return {
        contents: {
          kind: MarkupKind.Markdown,
          value: `**Potentially ambiguous pipeline stage** \`${token.value}\` is provided by ${candidates.map((module) => `\`${module}.${token.value}\``).join(", ")}. If the pipeline source cannot prove one module, write an explicit namespace.`,
        },
        range: spanToRange(token.span),
      };
    }
  }

  if (isMemberAccess && isOnToken) {
    const memberHover = findMemberHover(
      source,
      uri,
      tokens,
      matchedIndex,
      documents,
      cache,
    );
    if (memberHover) return memberHover;
  }

  // Prefer the parsed declaration for local identifiers. This keeps hover
  // available when unrelated code fails type-checking and gives declarations
  // one consistent FunkScript signature instead of a raw TS type.
  if (
    isOnToken &&
    !isMemberAccess &&
    (token.type === TokenType.IDENTIFIER ||
      token.type === TokenType.UPPER_IDENTIFIER)
  ) {
    const astHover = findHoverInAst(
      source,
      uri,
      posLine,
      posCol,
      tokens,
      documents,
      cache,
    );
    if (astHover) return astHover;
  }

  // Try TypeScript symbol hover before static DOC_CATALOG fallback so user
  // identifiers/member accesses named `map`, `filter`, `fail`, `record`, `error`,
  // etc. show their inferred TS type instead of static Effect docs.
  if (!skipSymbol && posCol < token.span.end.column) {
    const tsHover = symbolHover(
      source,
      uri,
      token,
      undefined,
      documents,
      cache,
    );
    if (tsHover) return tsHover;
  }

  // A known local declaration must not lose to the static docs catalog just
  // because its type could not be inferred. Fall back to the AST formatter with
  // an inferred signature (e.g. `result: Unknown`) before showing language docs.
  if (
    isOnToken &&
    !isMemberAccess &&
    (token.type === TokenType.IDENTIFIER ||
      token.type === TokenType.UPPER_IDENTIFIER)
  ) {
    const inferredHover = findHoverInAst(
      source,
      uri,
      posLine,
      posCol,
      tokens,
      documents,
      cache,
      true,
    );
    if (inferredHover) return inferredHover;
  }

  // Case D: Individual keyword, operator, primitive, or Effect function.
  // A member name without its prefix (e.g. `map` in `values.map`) must not
  // inherit unrelated catalog docs.
  if (!isMemberAccess) {
    const doc = getHoverDocumentation(token.value);
    if (doc) {
      return {
        contents: {
          kind: MarkupKind.Markdown,
          value: doc,
        },
        range: spanToRange(token.span),
      };
    }
  }

  return null;
}

function isSuppressedInFunxLineFallback(
  doc: TextDocument,
  lineIndex: number,
  charIndex: number,
  uri: string,
): boolean {
  if (!uri.endsWith(".funx")) return false;
  const currentLine = lineTextAt(doc, lineIndex) ?? "";
  const upToCursor = doc.getText({
    start: { line: 0, character: 0 },
    end: { line: lineIndex, character: charIndex },
  });
  const ctx = detectJsxContext(upToCursor);
  if (ctx.kind !== "normal") return true;
  if (charIndex < currentLine.length) {
    const throughChar = doc.getText({
      start: { line: 0, character: 0 },
      end: { line: lineIndex, character: charIndex + 1 },
    });
    if (detectJsxContext(throughChar).kind !== "normal") {
      return true;
    }
  }
  return false;
}

const BANNED_MESSAGES = new Set([
  ...Object.values(BANNED_KEYWORDS),
  ...Object.values(BANNED_SYMBOLS),
]);

/**
 * Return whether the prefix through the hovered line lexes cleanly once
 * unrelated lexical errors are masked. An error that covers the cursor is
 * ignored only when it is not a banned-syntax error, e.g. unterminated
 * multiline templates or `ts { ... }` blocks in a partial prefix.
 */
function lineLexesCleanly(
  doc: TextDocument,
  lineIndex: number,
  charIndex: number,
  uri: string,
): boolean {
  const cursorOffset = doc.offsetAt({ line: lineIndex, character: charIndex });
  let prefix = doc.getText({
    start: { line: 0, character: 0 },
    end: doc.getLineRange(lineIndex).end,
  });

  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      new Lexer(prefix, uri).tokenize();
      return true;
    } catch (error) {
      if (!(error instanceof LexerError) || !error.span) return false;
      const start = error.span.start.offset;
      const end = error.span.end.offset;
      if (cursorOffset >= start && cursorOffset <= end) {
        return !BANNED_MESSAGES.has(error.rawMessage);
      }
      if (end <= start || start >= prefix.length) return false;
      const clampedEnd = Math.min(end, prefix.length);
      const masked = prefix.slice(start, clampedEnd).replace(/[^\n]/g, " ");
      const next = prefix.slice(0, start) + masked + prefix.slice(clampedEnd);
      if (next === prefix) return false;
      prefix = next;
    }
  }
  return false;
}

function isInCommentOrStringAt(line: string, index: number): boolean {
  let quote: '"' | "'" | "`" | null = null;
  let escaped = false;
  for (let i = 0; i < index && i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "/" && line[i + 1] === "/") return true;
    if (ch === '"' || ch === "'" || ch === "`") quote = ch;
  }
  return quote !== null;
}

function isPropertyKeyAt(line: string, end: number): boolean {
  let index = end;
  while (index < line.length && (line[index] === " " || line[index] === "\t")) {
    index++;
  }
  if (line[index] === "?") {
    index++;
    while (
      index < line.length &&
      (line[index] === " " || line[index] === "\t")
    ) {
      index++;
    }
  }
  return line[index] === ":";
}

function findHoverInLineText(
  currentLine: string,
  lineIndex: number,
  charIndex: number,
  doc?: TextDocument,
  uri?: string,
  suppressBanned = false,
): Hover | null {
  if (
    doc &&
    uri &&
    isSuppressedInFunxLineFallback(doc, lineIndex, charIndex, uri)
  ) {
    return null;
  }
  const suppressBannedHere =
    suppressBanned || isInCommentOrStringAt(currentLine, charIndex);

  // 1. Check multi-character operators first (e.g. `???`, `|>`, `<-`, `=>`, and banned symbols)
  const bannedOps = Object.keys(BANNED_SYMBOLS);
  const operators = [
    "???",
    "|>>",
    "|>",
    "<-",
    "=>",
    "#=",
    "#!",
    "@=",
    "@!",
    "<=",
    ">=",
    "<",
    ">",
    ...bannedOps,
  ].sort((a, b) => b.length - a.length);
  for (const op of operators) {
    let searchIdx = 0;
    while (searchIdx < currentLine.length) {
      const idx = currentLine.indexOf(op, searchIdx);
      if (idx === -1) break;
      const opEnd = idx + op.length;
      if (charIndex >= idx && charIndex < opEnd) {
        if (!suppressBannedHere && BANNED_SYMBOLS[op]) {
          return {
            contents: {
              kind: MarkupKind.Markdown,
              value: `**Disallowed in FunkScript**: ${BANNED_SYMBOLS[op]}`,
            },
            range: {
              start: { line: lineIndex, character: idx },
              end: { line: lineIndex, character: opEnd },
            },
          };
        }
        const doc = getHoverDocumentation(op);
        if (doc) {
          return {
            contents: {
              kind: MarkupKind.Markdown,
              value: doc,
            },
            range: {
              start: { line: lineIndex, character: idx },
              end: { line: lineIndex, character: opEnd },
            },
          };
        }
      }
      searchIdx = idx + 1;
    }
  }

  // 2. Check if cursor is on a dot between two words (e.g. `Effect.succeed`)
  if (charIndex < currentLine.length && currentLine[charIndex] === ".") {
    let prefixStart = charIndex;
    while (prefixStart > 0 && isWordChar(currentLine[prefixStart - 1])) {
      prefixStart--;
    }
    let suffixEnd = charIndex + 1;
    while (
      suffixEnd < currentLine.length &&
      isWordChar(currentLine[suffixEnd])
    ) {
      suffixEnd++;
    }
    const prefix = currentLine.slice(prefixStart, charIndex);
    const suffix = currentLine.slice(charIndex + 1, suffixEnd);
    if (prefix.length > 0 && suffix.length > 0) {
      const qualified = `${prefix}.${suffix}`;
      const doc = getHoverDocumentation(qualified);
      if (doc) {
        return {
          contents: {
            kind: MarkupKind.Markdown,
            value: doc,
          },
          range: {
            start: { line: lineIndex, character: prefixStart },
            end: { line: lineIndex, character: suffixEnd },
          },
        };
      }
    }
  }

  // 3. Find word boundaries at cursor
  let start = charIndex;
  while (start > 0 && isWordChar(currentLine[start - 1])) {
    start--;
  }
  let end = charIndex;
  while (end < currentLine.length && isWordChar(currentLine[end])) {
    end++;
  }

  // If charIndex was right after a word boundary
  if (
    start === end &&
    charIndex > 0 &&
    isWordChar(currentLine[charIndex - 1])
  ) {
    end = charIndex;
    start = charIndex - 1;
    while (start > 0 && isWordChar(currentLine[start - 1])) {
      start--;
    }
  }

  if (start < end) {
    const word = currentLine.slice(start, end);
    const isMemberWord = start > 1 && currentLine[start - 1] === ".";

    // Check banned keywords. Dotted member names such as `.class` and record
    // property keys such as `type:` are normal identifiers, not banned keywords.
    if (
      !suppressBannedHere &&
      !isMemberWord &&
      !isPropertyKeyAt(currentLine, end) &&
      BANNED_KEYWORDS[word]
    ) {
      return {
        contents: {
          kind: MarkupKind.Markdown,
          value: `**Disallowed in FunkScript**: ${BANNED_KEYWORDS[word]}`,
        },
        range: {
          start: { line: lineIndex, character: start },
          end: { line: lineIndex, character: end },
        },
      };
    }

    // Check if preceded by a dot: `Prefix.Word`
    if (isMemberWord) {
      let prefixStart = start - 1;
      while (prefixStart > 0 && isWordChar(currentLine[prefixStart - 1])) {
        prefixStart--;
      }
      const prefix = currentLine.slice(prefixStart, start - 1);
      if (prefix.length > 0) {
        const qualified = `${prefix}.${word}`;
        const doc = getHoverDocumentation(qualified);
        if (doc) {
          return {
            contents: {
              kind: MarkupKind.Markdown,
              value: doc,
            },
            range: {
              start: { line: lineIndex, character: prefixStart },
              end: { line: lineIndex, character: end },
            },
          };
        }
      }
    }

    // Check if the word itself has hover docs. A member name without its
    // prefix (e.g. `map` in `values.map`) must not inherit unrelated docs.
    if (!isMemberWord) {
      const ownDoc = getHoverDocumentation(word);
      if (ownDoc) {
        return {
          contents: {
            kind: MarkupKind.Markdown,
            value: ownDoc,
          },
          range: {
            start: { line: lineIndex, character: start },
            end: { line: lineIndex, character: end },
          },
        };
      }
    }

    // Check if followed by a dot: `Word.Suffix`
    if (end < currentLine.length && currentLine[end] === ".") {
      let suffixEnd = end + 1;
      while (
        suffixEnd < currentLine.length &&
        isWordChar(currentLine[suffixEnd])
      ) {
        suffixEnd++;
      }
      const suffix = currentLine.slice(end + 1, suffixEnd);
      if (suffix.length > 0) {
        const qualified = `${word}.${suffix}`;
        const doc = getHoverDocumentation(qualified);
        if (doc) {
          return {
            contents: {
              kind: MarkupKind.Markdown,
              value: doc,
            },
            range: {
              start: { line: lineIndex, character: start },
              end: { line: lineIndex, character: suffixEnd },
            },
          };
        }
      }
    }
  }

  return null;
}

export function findHover(
  source: string,
  uri: string,
  position: Position,
  skipSymbolOrDocuments: boolean | HoverDocument[] = false,
  documents?: HoverDocument[],
  cache?: ParsedDocumentCache,
): Hover | null {
  if (!source || source.trim().length === 0) {
    return null;
  }

  const skipSymbol =
    typeof skipSymbolOrDocuments === "boolean" ? skipSymbolOrDocuments : false;
  const resolvedDocuments = Array.isArray(skipSymbolOrDocuments)
    ? skipSymbolOrDocuments
    : documents;
  const resolvedCache = cache ?? new ParsedDocumentCache();

  const doc = createTextDocument(source, uri);
  const lineIndex = position.line;
  const charIndex = position.character;

  const currentLine = lineTextAt(doc, lineIndex);
  if (currentLine === undefined) {
    return null;
  }

  if (charIndex < 0 || charIndex > currentLine.length) {
    return null;
  }

  const posLine = lineIndex + 1;
  const posCol = charIndex + 1;

  // 1. Try cached tokens first if the file lexes cleanly
  const tokens = getParsedDocument(source, uri, resolvedCache).tokens;

  if (tokens && tokens.length > 0) {
    const importedHover = importedSchemaHover(
      source,
      uri,
      position,
      resolvedCache,
    );
    if (importedHover) return importedHover;
    const hoverFromTokens = findHoverInTokens(
      tokens,
      posLine,
      posCol,
      currentLine,
      source,
      uri,
      skipSymbol,
      resolvedDocuments,
      resolvedCache,
    );
    if (hoverFromTokens) {
      return hoverFromTokens;
    }

    const matched = findTokenAtPosition(tokens, posLine, posCol);
    if (
      matched &&
      (isJsxPunctuationOrTextToken(matched.token.type) ||
        isJsxTagNameToken(tokens, matched.index) ||
        matched.token.type === TokenType.STRING ||
        matched.token.type === TokenType.STRING_PART)
    ) {
      return null;
    }
  }

  // 2. Fallback to line text-based inspection (e.g. if lexer threw or comments/unparsed code)
  const suppressBanned =
    Boolean(tokens && tokens.length > 0) ||
    lineLexesCleanly(doc, lineIndex, charIndex, uri);
  return findHoverInLineText(
    currentLine,
    lineIndex,
    charIndex,
    doc,
    uri,
    suppressBanned,
  );
}

/** Async hover retains synchronous behavior for ordinary sources and compiles Wasm blocks when needed. */
export async function findHoverAsync(
  source: string,
  uri: string,
  position: Position,
  cache?: ParsedDocumentCache,
  documents?: HoverDocument[],
): Promise<Hover | null> {
  const resolvedCache = cache ?? new ParsedDocumentCache();
  if (!/\bas[ \t]*\{/.test(source))
    return findHover(source, uri, position, false, documents, cache);
  const immediate = findHover(
    source,
    uri,
    position,
    true,
    documents,
    resolvedCache,
  );
  if (immediate) return immediate;
  try {
    const tokens = getParsedDocument(source, uri, resolvedCache).tokens ?? [];
    const token = tokens.find(
      (t) =>
        t.span.start.line === position.line + 1 &&
        t.span.start.column <= position.character + 1 &&
        t.span.end.column > position.character + 1,
    );
    if (
      !token ||
      (token.type !== TokenType.IDENTIFIER &&
        token.type !== TokenType.UPPER_IDENTIFIER)
    )
      return null;
    const filename = uri.startsWith("file:") ? fileURLToPath(uri) : uri;
    const { virtualSources, auxiliary } = collectImportSources(
      filename,
      source,
      sourcesFromDocuments(documents),
    );
    const context = new TypeScriptCompilationContext(filename);
    const signature = compilationSignature(source, virtualSources);
    const cached = resolvedCache.getCompiled(uri, signature);
    const result =
      cached ??
      (await Effect.runPromise(
        compileString(source, filename, {
          maxMatchDepth: 0,
          context,
          sourcemap: false,
          virtualSources,
        }),
      ));
    if (!cached) resolvedCache.setCompiled(uri, signature, result);
    context.setAuxiliarySources(auxiliary);
    return symbolHoverFromResult(source, token, context, result);
  } catch (error) {
    if (!isExpectedHoverError(error)) throw error;
    return null;
  }
}
