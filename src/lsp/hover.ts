import { fileURLToPath } from "node:url";
import * as Effect from "effect/Effect";
import {
  MarkupKind,
  type Hover,
  type Position,
} from "vscode-languageserver/node";
import type {
  BindingDeclaration,
  FieldEntry,
  Parameter,
  Program,
  TopLevelDeclaration,
} from "../ast/types.js";
import { walkAst } from "../ast/walk.js";
import { compileString, type CompileResult } from "../compiler.js";
import { pipelineCompanionCandidates } from "../compiler/pipelines/catalog.js";
import { resolveImportedSchemas } from "../compiler/schemas/imported-schemas.js";
import { TypeScriptCompilationContext } from "../compiler/typescript-context.js";
import { Emitter } from "../emitter/emitter.js";
import { renderImport } from "../emitter/imports.js";
import { Lexer, LexerError } from "../lexer/lexer.js";
import {
  BANNED_KEYWORDS,
  BANNED_SYMBOLS,
  TokenType,
  type Token,
} from "../lexer/tokens.js";
import { detectJsxContext } from "./completion.js";
import { DefinitionFinder, spanToRange } from "./definition.js";
import { getHoverDocumentation } from "./docs.js";
import { formatBindingTarget } from "./format-type.js";
import {
  findHoverInAst,
  findJsxAttributeHover,
  findJsxTagHover,
  findPropInTypeNode,
  findRecordEntryAtPosition,
  findTokenAtPosition,
  isJsxPunctuationOrTextToken,
  isJsxTagNameToken,
  tryParseProgram,
} from "./hover-ast.js";
import {
  extractLeadingDocComment,
  formatFunctionSignature,
  formatMarkdownHover,
  formatSchemaHover,
  formatServiceMemberSignature,
  formatTsTypeForFun,
  inferQuickExprType,
  isCoarseInferredType,
  isExpectedHoverError,
  type AstDeclNode,
  type HoverDocument,
} from "./hover-format.js";
import {
  collapseNativeOverloads,
  memberAccessOwnerBefore,
  nativeArrayMemberHover,
  nativePropertyHover,
  hoverSymbolTypeScript7,
  importedSchemaTypeTypeScript7,
  schemaDeclarationShapeTypeScript7,
} from "./hover-ts7.js";
import {
  collectImportSources,
  sourcesFromDocuments,
} from "./import-sources.js";
import {
  compilationSignature,
  getParsedDocument,
  ParsedDocumentCache,
} from "./parsed-documents.js";
import { inferLspPipelineFacts } from "./pipeline-facts.js";
import {
  createTextDocument,
  lineTextAt,
  type TextDocument,
} from "./text-document.js";

export { collapseNativeOverloads } from "./hover-ts7.js";
export { formatTsTypeForFun, type HoverDocument } from "./hover-format.js";

export function findMemberHover(
  source: string,
  uri: string,
  tokens: Token[],
  matchedIndex: number,
  documents?: HoverDocument[],
  cache?: ParsedDocumentCache,
): Hover | null {
  const objectToken = tokens[matchedIndex - 2];
  const memberToken = tokens[matchedIndex];
  const dotToken = tokens[matchedIndex - 1];
  if (
    matchedIndex < 2 ||
    !objectToken ||
    !memberToken ||
    dotToken?.type !== TokenType.DOT ||
    (objectToken.type !== TokenType.IDENTIFIER &&
      objectToken.type !== TokenType.UPPER_IDENTIFIER)
  )
    return null;
  const program = tryParseProgram(source, uri, cache);
  if (!program) return null;
  const definition = definitionAtToken(program, objectToken);
  const declNode = definition?.declarationNode as AstDeclNode | undefined;
  if (!declNode) return null;
  const raw =
    declNode.kind === "ExportDeclaration" ? declNode.declaration : declNode;
  const fullName = `${objectToken.value}.${memberToken.value}`;

  if (raw.kind === "ServiceDeclaration") {
    const member = raw.members.find((m) => m.name.name === memberToken.value);
    if (!member) return null;
    return {
      contents: {
        kind: MarkupKind.Markdown,
        value: formatMarkdownHover(
          formatServiceMemberSignature(member),
          "service member",
          fullName,
          extractLeadingDocComment(source, member.span.start.line),
        ),
      },
      range: spanToRange(memberToken.span),
    };
  }

  if (raw.kind === "BindingDeclaration" || raw.kind === "Parameter") {
    const typeNode = raw.typeAnnotation;
    if (typeNode) {
      const prop = findPropInTypeNode(
        typeNode,
        memberToken.value,
        program,
        source,
        uri,
        documents,
        cache,
      );
      if (prop) {
        return {
          contents: {
            kind: MarkupKind.Markdown,
            value: formatMarkdownHover(
              `${fullName}: ${prop.typeText}`,
              "property",
              fullName,
              prop.docComment,
            ),
          },
          range: spanToRange(memberToken.span),
        };
      }
    }
    if (
      raw.kind === "BindingDeclaration" &&
      raw.init.kind === "RecordExpression"
    ) {
      const entry = raw.init.entries.find(
        (item): item is FieldEntry =>
          item.kind === "FieldEntry" && item.key.name === memberToken.value,
      );
      if (entry) {
        const inferred = inferQuickExprType(entry.value);
        if (
          entry.value.kind !== "FunctionExpression" &&
          isCoarseInferredType(inferred)
        )
          return null;
        const signature =
          entry.value.kind === "FunctionExpression"
            ? formatFunctionSignature(fullName, entry.value)
            : `${fullName}: ${formatTsTypeForFun(inferred)}`;
        return {
          contents: {
            kind: MarkupKind.Markdown,
            value: formatMarkdownHover(
              signature,
              entry.value.kind === "FunctionExpression"
                ? "function"
                : "property",
              fullName,
              extractLeadingDocComment(source, entry.value.span.start.line),
            ),
          },
          range: spanToRange(memberToken.span),
        };
      }
    }
    if (raw.kind === "BindingDeclaration" || raw.kind === "Parameter") {
      const arrayMember = nativeArrayMemberHover(
        uri,
        objectToken,
        memberToken,
        raw,
      );
      if (arrayMember) return arrayMember;
    }
  }

  return null;
}

export function symbolHover(
  source: string,
  uri: string,
  token: Token,
  companion?: string,
  documents?: HoverDocument[],
  cache?: ParsedDocumentCache,
): Hover | null {
  if (
    token.type !== TokenType.IDENTIFIER &&
    token.type !== TokenType.UPPER_IDENTIFIER
  )
    return null;
  try {
    const filename = uri.startsWith("file:") ? fileURLToPath(uri) : uri;
    const { virtualSources, auxiliary } = collectImportSources(
      filename,
      source,
      sourcesFromDocuments(documents),
    );
    const context = new TypeScriptCompilationContext(filename);
    const signature = compilationSignature(source, virtualSources);
    const cached = cache?.getCompiled(uri, signature);
    const result =
      cached ??
      Effect.runSync(
        compileString(source, filename, {
          maxMatchDepth: 0,
          context,
          sourcemap: false,
          virtualSources,
        }),
      );
    if (!cached) cache?.setCompiled(uri, signature, result);
    context.setAuxiliarySources(auxiliary);
    return symbolHoverFromResult(source, token, context, result, companion);
  } catch (error) {
    if (!isExpectedHoverError(error)) throw error;
    return null;
  }
}

function definitionAtToken(program: Program, token: Token) {
  const { line, column } = token.span.start;
  return new DefinitionFinder(line, column).find(program);
}

function findTopLevelBindingAtToken(
  result: CompileResult,
  token: Token,
): { decl: BindingDeclaration; outer: TopLevelDeclaration } | null {
  const direct = result.ast.body.flatMap((entry) => {
    const decl = entry.kind === "ExportDeclaration" ? entry.declaration : entry;
    return decl.kind === "BindingDeclaration" &&
      decl.id.span.start.offset === token.span.start.offset
      ? [{ decl, outer: entry }]
      : [];
  });
  if (direct.length === 1) return direct[0] ?? null;

  const target = definitionAtToken(result.ast, token)?.targetIdentifierNode.span
    .start;
  if (!target) return null;
  const resolved = result.ast.body.flatMap((entry) => {
    const decl = entry.kind === "ExportDeclaration" ? entry.declaration : entry;
    return decl.kind === "BindingDeclaration" &&
      decl.id.span.start.line === target.line &&
      decl.id.span.start.column === target.column
      ? [{ decl, outer: entry }]
      : [];
  });
  return resolved.length === 1 ? (resolved[0] ?? null) : null;
}

function findParameterAtToken(
  program: Program,
  token: Token,
): Parameter | null {
  let found: Parameter | null = null;
  walkAst(program, (node) => {
    if (found) return false;
    if (
      node.kind === "Parameter" &&
      node.name.span.start.offset === token.span.start.offset
    ) {
      found = node;
      return false;
    }
    return true;
  });
  return found;
}

/** Whether a name belongs to a local binding or parameter (rather than an import). */
function isLocalValueName(program: Program, name: string): boolean {
  let found = false;
  walkAst(program, (node) => {
    if (found) return false;
    if (
      (node.kind === "BindingDeclaration" &&
        "name" in node.id &&
        node.id.name === name) ||
      (node.kind === "Parameter" &&
        "name" in node.name &&
        node.name.name === name)
    ) {
      found = true;
      return false;
    }
    return true;
  });
  return found;
}

export function symbolHoverFromResult(
  source: string,
  token: Token,
  context: TypeScriptCompilationContext,
  result: CompileResult,
  companion?: string,
): Hover | null {
  try {
    const schemaDeclaration = result.ast.body.flatMap((entry) => {
      const decl =
        entry.kind === "ExportDeclaration" ? entry.declaration : entry;
      return decl.kind === "SchemaDeclaration" &&
        decl.body.kind !== "ImportedTsSchema" &&
        decl.id.span.start.offset === token.span.start.offset
        ? [decl]
        : [];
    });
    const decl = schemaDeclaration[0];
    if (decl) {
      if (
        decl.body.kind !== "RecordSchema" ||
        schemaDeclarationShapeTypeScript7(result.typescript, decl.id.name)
          .hasType
      ) {
        const signature = source.slice(
          decl.id.span.start.offset,
          decl.body.span.end.offset,
        );
        return {
          contents: {
            kind: MarkupKind.Markdown,
            value: formatSchemaHover(
              `schema ${signature}`,
              decl,
              result.ast,
              null,
            ),
          },
          range: spanToRange(token.span),
        };
      }
    }
    const native = hoverSymbolTypeScript7(
      context.getNormalizedFilename(),
      result.typescript,
      token.value,
      {
        line: token.span.start.line - 1,
        character: token.span.start.column - 1,
      },
      companion,
      context.getAuxiliarySources(),
    );
    if (!native) return null;
    if (native.needsSchemaFallback) {
      const target = definitionAtToken(result.ast, token)?.targetIdentifierNode
        .span.start;
      const declaration = result.ast.body.flatMap((entry) => {
        const decl =
          entry.kind === "ExportDeclaration" ? entry.declaration : entry;
        return decl.kind === "SchemaDeclaration" &&
          target &&
          decl.id.span.start.line === target.line &&
          decl.id.span.start.column === target.column
          ? [decl]
          : [];
      });
      const decl = declaration[0];
      if (decl) {
        const signature = source.slice(
          decl.id.span.start.offset,
          decl.body.span.end.offset,
        );
        return {
          contents: {
            kind: MarkupKind.Markdown,
            value: `\`\`\`funkscript\nschema ${signature}\n\`\`\``,
          },
          range: spanToRange(token.span),
        };
      }
    }
    // A failed native module/type lookup is not a user-visible `any` type.
    if (native.unresolved) return null;
    // Unannotated parameters are deliberately left to the native checker so
    // hover can show an inferred type. Render that type in FunkScript spelling
    // instead of falling through to the raw TypeScript hover below.
    const parameter = findParameterAtToken(result.ast, token);
    if (parameter) {
      const name = formatBindingTarget(parameter.name);
      const implicitAny =
        native.type === "any"
          ? "Implicit `any` — annotate this parameter to give it a concrete type."
          : null;
      return {
        contents: {
          kind: MarkupKind.Markdown,
          value: formatMarkdownHover(
            `${name}: ${formatTsTypeForFun(native.type)}`,
            "parameter",
            name,
            implicitAny,
          ),
        },
        range: spanToRange(token.span),
      };
    }
    // Coarse record property values (nested records, arrays, Effect blocks)
    // deliberately fall through to the native checker. Render that result as a
    // FunkScript property instead of falling through to the raw TS hover.
    const recordEntry = findRecordEntryAtPosition(
      result.ast,
      token.span.start.line,
      token.span.start.column,
    );
    if (recordEntry) {
      return nativePropertyHover(
        recordEntry.key.name,
        native.type,
        token,
        extractLeadingDocComment(source, recordEntry.key.span.start.line),
      );
    }
    const owner = memberAccessOwnerBefore(source, token);
    if (owner && isLocalValueName(result.ast, owner)) {
      return nativePropertyHover(`${owner}.${token.value}`, native.type, token);
    }
    const binding = findTopLevelBindingAtToken(result, token);
    if (binding) {
      const prefix = `${
        binding.outer.kind === "ExportDeclaration" ? "export " : ""
      }${binding.decl.isMut ? "mut " : ""}`;
      const name = formatBindingTarget(binding.decl.id);
      const docComment = extractLeadingDocComment(
        source,
        binding.outer.span.start.line,
      );
      if (binding.decl.init.kind === "FunctionExpression") {
        const signature = formatFunctionSignature(
          name,
          binding.decl.init,
          binding.decl.typeAnnotation,
          native.signature,
        );
        return {
          contents: {
            kind: MarkupKind.Markdown,
            value: formatMarkdownHover(
              `${prefix}${signature}`,
              "function",
              name,
              docComment,
              undefined,
              native.type,
            ),
          },
          range: spanToRange(token.span),
        };
      }
      const funType = formatTsTypeForFun(native.type);
      return {
        contents: {
          kind: MarkupKind.Markdown,
          value: formatMarkdownHover(
            `${prefix}${name}: ${funType}`,
            "binding",
            name,
            docComment,
            undefined,
            funType === native.type.trim() ? undefined : native.type,
          ),
        },
        range: spanToRange(token.span),
      };
    }
    const type = native.type;
    let docs = native.docs;
    // FunkScript comments are not emitted into TypeScript; recover a doc block
    // only when this name has one unambiguous top-level declaration.
    const declarations = result.ast.body.flatMap((entry) => {
      const decl =
        entry.kind === "ExportDeclaration" ? entry.declaration : entry;
      return decl.kind === "BindingDeclaration" &&
        "name" in decl.id &&
        decl.id.name === token.value
        ? [entry]
        : [];
    });
    const firstDecl = declarations[0];
    if (declarations.length === 1 && firstDecl) {
      const before = source.slice(0, firstDecl.span.start.offset);
      const comment = before.match(
        /(?:^|\n)((?:[ \t]*\/\/\/[^\n]*\n)+)[ \t]*$/,
      );
      if (comment?.[1])
        docs = comment[1]
          .split("\n")
          .map((line) => line.replace(/^\s*\/\/\/ ?/, ""))
          .join("\n")
          .trim();
    }
    const tags = native.tags;
    const details = [docs, tags].filter(Boolean).join("\n\n");
    const summary = collapseNativeOverloads(type);
    const note = summary.note ? `**${summary.note}**` : "**Native TypeScript**";
    return {
      contents: {
        kind: MarkupKind.Markdown,
        value: `\`\`\`ts\n${token.value}: ${summary.display}\n\`\`\`${
          [note, details].filter(Boolean).length
            ? `\n\n${[note, details].filter(Boolean).join("\n\n")}`
            : ""
        }`,
      },
      range: spanToRange(token.span),
    };
  } catch (error) {
    if (!isExpectedHoverError(error)) throw error;
    return null;
  }
}

export function importedSchemaHover(
  source: string,
  uri: string,
  position: Position,
  cache?: ParsedDocumentCache,
): Hover | null {
  try {
    const program = getParsedDocument(source, uri, cache).ast;
    if (!program) return null;
    const decls = program.body.flatMap((item) => {
      const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
      return decl.kind === "SchemaDeclaration" &&
        decl.body.kind === "ImportedTsSchema"
        ? [decl]
        : [];
    });
    const target = decls.find((decl) => {
      const p = decl.id.span.start;
      const e = decl.id.span.end;
      return (
        position.line === p.line - 1 &&
        position.character >= p.column - 1 &&
        position.character <= e.column - 1
      );
    });
    if (!target) return null;

    const filename = uri.startsWith("file:") ? fileURLToPath(uri) : uri;
    const context = new TypeScriptCompilationContext(filename);
    const schemas = resolveImportedSchemas(program, context);
    const emitter = new Emitter(program, undefined, {
      importedSchemas: schemas,
    });
    emitter.emit();
    // Schema derivation normalizes extensionless relative TypeScript imports
    // to their emitted .js form; use the same probe imports for hover.
    const probe = program.body
      .flatMap((item) => {
        if (item.kind === "ImportDeclaration") {
          let specifier = item.source.raw.slice(1, -1);
          if (specifier.startsWith(".") && !/\.[a-zA-Z0-9]+$/.test(specifier))
            specifier += ".js";
          return [renderImport(item, JSON.stringify(specifier))];
        }
        return item.kind === "TsEscapeDeclaration" ? [item.code] : [];
      })
      .join("\n");
    const typeName =
      target.body.kind === "ImportedTsSchema"
        ? emitter.emitTypeNode(target.body.typeNode)
        : target.id.name;
    const structure = importedSchemaTypeTypeScript7(
      context.getNormalizedFilename(),
      probe,
      typeName,
    );
    const schema = schemas.get(target.id.name);
    return {
      contents: {
        kind: MarkupKind.Markdown,
        value: `**${target.id.name}**\n\nTypeScript type:\n\n\`\`\`ts\n${structure}\n\`\`\`\n\nEffect Schema:\n\n\`\`\`ts\n${schema ?? "Schema.Unknown"}\n\`\`\``,
      },
      range: spanToRange(target.id.span),
    };
  } catch (error) {
    if (!isExpectedHoverError(error)) throw error;
    return null;
  }
}

function isWordChar(ch: string | undefined): boolean {
  return ch !== undefined && /[\p{ID_Continue}$]/u.test(ch);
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
    matchedIndex >= 2 && tokens[matchedIndex - 1]?.type === TokenType.DOT;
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

  // Prefix and identifier fallbacks can both request this lookup, including a miss.
  let symbol: Hover | null | undefined;
  function lookupSymbol() {
    if (skipSymbol || posCol >= token.span.end.column) return null;
    if (symbol === undefined)
      symbol = symbolHover(source, uri, token, undefined, documents, cache);
    return symbol;
  }

  // Case A: token is a member after a dot (e.g. `succeed` in `Effect.succeed` or `scoped` in `Layer.scoped`)
  const prefixTokenA = matchedIndex >= 2 ? tokens[matchedIndex - 2] : undefined;
  const dotTokenA = matchedIndex >= 1 ? tokens[matchedIndex - 1] : undefined;
  if (
    prefixTokenA &&
    dotTokenA?.type === TokenType.DOT &&
    (prefixTokenA.type === TokenType.UPPER_IDENTIFIER ||
      prefixTokenA.type === TokenType.IDENTIFIER)
  ) {
    const prefix = prefixTokenA.value;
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
          start: prefixTokenA.span.start,
          end: token.span.end,
        }),
      };
    }
  }

  // Case B: cursor is directly on the DOT between prefix and member (e.g. `.` in `Effect.succeed`)
  const prevTokenB = matchedIndex >= 1 ? tokens[matchedIndex - 1] : undefined;
  const nextTokenB = tokens[matchedIndex + 1];
  if (
    token.type === TokenType.DOT &&
    prevTokenB &&
    nextTokenB &&
    (prevTokenB.type === TokenType.UPPER_IDENTIFIER ||
      prevTokenB.type === TokenType.IDENTIFIER) &&
    (nextTokenB.type === TokenType.UPPER_IDENTIFIER ||
      nextTokenB.type === TokenType.IDENTIFIER)
  ) {
    const qualified = `${prevTokenB.value}.${nextTokenB.value}`;
    const doc = getHoverDocumentation(qualified);
    if (doc) {
      return {
        contents: {
          kind: MarkupKind.Markdown,
          value: doc,
        },
        range: spanToRange({
          start: prevTokenB.span.start,
          end: nextTokenB.span.end,
        }),
      };
    }
  }

  // Case C: cursor is on prefix followed by DOT and member (e.g. `Effect` in `Effect.succeed`)
  const dotTokenC = tokens[matchedIndex + 1];
  const memberTokenC = tokens[matchedIndex + 2];
  if (
    dotTokenC?.type === TokenType.DOT &&
    memberTokenC &&
    (memberTokenC.type === TokenType.UPPER_IDENTIFIER ||
      memberTokenC.type === TokenType.IDENTIFIER)
  ) {
    const qualified = `${token.value}.${memberTokenC.value}`;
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
          end: memberTokenC.span.end,
        }),
      };
    }

    const typed = lookupSymbol();
    if (typed) return typed;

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
        const ast = tryParseProgram(source, uri, cache);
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

  const localIdentifier =
    isOnToken &&
    !isMemberAccess &&
    (token.type === TokenType.IDENTIFIER ||
      token.type === TokenType.UPPER_IDENTIFIER);
  const declaration = (infer: boolean) =>
    localIdentifier
      ? findHoverInAst(source, uri, posLine, posCol, documents, cache, infer)
      : null;
  // Preserve explicit signatures first, then checked types, then inferred declarations.
  const resolved = declaration(false) ?? lookupSymbol() ?? declaration(true);
  if (resolved) return resolved;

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
      Object.hasOwn(BANNED_KEYWORDS, word)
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
