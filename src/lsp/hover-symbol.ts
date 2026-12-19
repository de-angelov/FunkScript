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
import { resolveImportedSchemas } from "../compiler/schemas/imported-schemas.js";
import { TypeScriptCompilationContext } from "../compiler/typescript-context.js";
import { Emitter } from "../emitter/emitter.js";
import { renderImport } from "../emitter/imports.js";
import { TokenType, type Token } from "../lexer/tokens.js";
import { DefinitionFinder, findDefinition, spanToRange } from "./definition.js";
import {
  extractLeadingDocComment,
  formatFunctionSignature,
  formatMarkdownHover,
  formatSchemaHover,
  formatServiceMemberSignature,
  formatTsTypeForFun,
  inferQuickExprType,
  isCoarseInferredType,
} from "./hover-format.js";
import {
  collapseNativeOverloads,
  nativeArrayMemberHover,
  memberAccessOwnerBefore,
  nativePropertyHover,
} from "./hover-native.js";
import { findPropInTypeNode, tryParseProgram } from "./hover-resolve.js";
import { findRecordEntryAtPosition } from "./hover-ast.js";
import { formatBindingTarget } from "./format-type.js";
import type { AstDeclNode, HoverDocument } from "./hover-types.js";
import {
  hoverSymbolTypeScript7,
  importedSchemaTypeTypeScript7,
  schemaDeclarationShapeTypeScript7,
} from "./hover-ts7.js";
import { isExpectedHoverError } from "./hover-utils.js";
import {
  collectImportSources,
  sourcesFromDocuments,
} from "./import-sources.js";
import { compilationSignature, getParsedDocument } from "./parsed-documents.js";
import type { ParsedDocumentCache } from "./parsed-documents.js";

export function findMemberHover(
  source: string,
  uri: string,
  tokens: Token[],
  matchedIndex: number,
  documents?: HoverDocument[],
  cache?: ParsedDocumentCache,
): Hover | null {
  if (
    matchedIndex < 2 ||
    tokens[matchedIndex - 1].type !== TokenType.DOT ||
    (tokens[matchedIndex - 2].type !== TokenType.IDENTIFIER &&
      tokens[matchedIndex - 2].type !== TokenType.UPPER_IDENTIFIER)
  )
    return null;
  const objectToken = tokens[matchedIndex - 2];
  const memberToken = tokens[matchedIndex];
  const program = tryParseProgram(source, uri, tokens, cache);
  if (!program) return null;
  const definition = new DefinitionFinder(
    objectToken.span.start.line,
    objectToken.span.start.column,
  ).find(program);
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

function findTopLevelBindingAtToken(
  source: string,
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
  if (direct.length === 1) return direct[0];

  const location = findDefinition(
    source,
    "file:///hover.fun",
    {
      line: token.span.start.line - 1,
      character: token.span.start.column - 1,
    },
    true,
  );
  const target = Array.isArray(location)
    ? location[0]?.targetSelectionRange.start
    : undefined;
  if (!target) return null;
  const resolved = result.ast.body.flatMap((entry) => {
    const decl = entry.kind === "ExportDeclaration" ? entry.declaration : entry;
    return decl.kind === "BindingDeclaration" &&
      decl.id.span.start.line - 1 === target.line &&
      decl.id.span.start.column - 1 === target.character
      ? [{ decl, outer: entry }]
      : [];
  });
  return resolved.length === 1 ? resolved[0] : null;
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
        decl.body.kind !== "RecordSchema" &&
        decl.body.kind !== "ImportedTsSchema" &&
        decl.id.span.start.offset === token.span.start.offset
        ? [decl]
        : [];
    });
    if (schemaDeclaration.length === 1) {
      const decl = schemaDeclaration[0];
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
    const schema = result.ast.body.flatMap((entry) => {
      const decl =
        entry.kind === "ExportDeclaration" ? entry.declaration : entry;
      return decl.kind === "SchemaDeclaration" &&
        decl.body.kind === "RecordSchema" &&
        decl.id.span.start.offset === token.span.start.offset
        ? [decl]
        : [];
    });
    if (schema.length === 1) {
      const decl = schema[0];
      const { hasType } = schemaDeclarationShapeTypeScript7(
        result.typescript,
        decl.id.name,
      );
      if (hasType) {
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
      const location = findDefinition(
        source,
        "file:///hover.fun",
        {
          line: token.span.start.line - 1,
          character: token.span.start.column - 1,
        },
        true,
      );
      const target = Array.isArray(location)
        ? location[0]?.targetSelectionRange.start
        : undefined;
      const declaration = result.ast.body.flatMap((entry) => {
        const decl =
          entry.kind === "ExportDeclaration" ? entry.declaration : entry;
        return decl.kind === "SchemaDeclaration" &&
          target &&
          decl.id.span.start.line - 1 === target.line &&
          decl.id.span.start.column - 1 === target.character
          ? [decl]
          : [];
      });
      if (declaration.length === 1) {
        const decl = declaration[0];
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
    const binding = findTopLevelBindingAtToken(source, result, token);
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
    if (declarations.length === 1) {
      const before = source.slice(0, declarations[0].span.start.offset);
      const comment = before.match(
        /(?:^|\n)((?:[ \t]*\/\/\/[^\n]*\n)+)[ \t]*$/,
      );
      if (comment)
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
