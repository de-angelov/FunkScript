import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CompletionItemKind } from "vscode-languageserver/node";
import type {
  Expression,
  Program,
  RecordExpression,
  TypeNode,
} from "../ast/types.js";
import { isExpectedUriError, isFileNotFoundError } from "../errors.js";
import type { IndexedDocument } from "./completion-types.js";
import {
  formatBindingTarget,
  formatTypeNode,
  type FormatTypeOptions,
} from "./format-type.js";
import { getParsedDocument } from "./parsed-documents.js";
import type { ParsedDocumentCache } from "./parsed-documents.js";

const COMPLETION_TYPE_FORMAT: FormatTypeOptions = {
  includeFunctionTypeParameters: false,
  compactEffectChannels: true,
  emptyRecordType: "{  }",
};

export const formatCompletionType = (typeNode: TypeNode): string =>
  formatTypeNode(typeNode, COMPLETION_TYPE_FORMAT);

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function tryParse(
  source: string,
  uri: string,
  cache?: ParsedDocumentCache,
): Program | null {
  return getParsedDocument(source, uri, cache).ast;
}

function resolveModuleDoc(
  fromUri: string,
  modulePath: string,
  documents: IndexedDocument[],
): IndexedDocument | null {
  if (!modulePath.startsWith(".")) return null;

  let base: string;
  try {
    base = resolve(dirname(fileURLToPath(fromUri)), modulePath);
  } catch (error) {
    if (!isExpectedUriError(error)) throw error;
    return null;
  }

  const candidates = [
    base,
    `${base}.fun`,
    `${base}.funs`,
    `${base}.funx`,
    `${base}.ts`,
    `${base}.tsx`,
    resolve(base, "index.fun"),
    resolve(base, "index.funs"),
    resolve(base, "index.funx"),
  ];

  for (const doc of documents) {
    try {
      if (candidates.includes(fileURLToPath(doc.uri))) return doc;
    } catch (error) {
      if (!isExpectedUriError(error)) throw error;
    }
  }

  for (const candidate of candidates) {
    try {
      if (existsSync(candidate)) {
        return {
          uri: pathToFileURL(candidate).href,
          text: readFileSync(candidate, "utf8"),
        };
      }
    } catch (error) {
      if (!isFileNotFoundError(error) && !isExpectedUriError(error))
        throw error;
    }
  }

  return null;
}

export function collectServiceMembersFromText(
  text: string,
  uri: string,
  serviceName: string,
  cache?: ParsedDocumentCache,
): Array<{ name: string; detail: string }> {
  const ast = tryParse(text, uri, cache);
  if (ast) {
    for (const top of ast.body) {
      const inner = top.kind === "ExportDeclaration" ? top.declaration : top;
      if (
        inner.kind === "ServiceDeclaration" &&
        inner.id.name === serviceName
      ) {
        return inner.members.map((m) => ({
          name: m.name.name,
          detail: formatCompletionType(m.typeAnnotation),
        }));
      }
    }
  }

  const escaped = escapeRegExp(serviceName);
  const blockMatch = new RegExp(
    `(?:^|\\n)\\s*(?:export\\s+)?service\\s+${escaped}\\b[^\\n]*\\n([\\s\\S]*?)(?=\\n\\S|$)`,
  ).exec(text);
  if (!blockMatch) return [];

  const members: Array<{ name: string; detail: string }> = [];
  for (const line of blockMatch[1].split(/\r?\n/)) {
    const m = /^\s+([\p{ID_Start}_$][\p{ID_Continue}$]*)\s*:\s*(.+)$/u.exec(
      line,
    );
    if (m) {
      members.push({ name: m[1], detail: m[2].trim() });
    }
  }
  return members;
}

export function collectSchemaMembersFromText(
  text: string,
  uri: string,
  schemaName: string,
  cache?: ParsedDocumentCache,
): Array<{ name: string; kind: CompletionItemKind; detail: string }> {
  const results: Array<{
    name: string;
    kind: CompletionItemKind;
    detail: string;
  }> = [];
  const ast = tryParse(text, uri, cache);
  if (ast) {
    for (const top of ast.body) {
      const inner = top.kind === "ExportDeclaration" ? top.declaration : top;
      if (inner.kind === "SchemaDeclaration" && inner.id.name === schemaName) {
        if (inner.body.kind === "RecordSchema") {
          for (const f of inner.body.fields) {
            results.push({
              name: f.name.name,
              kind: CompletionItemKind.Field,
              detail: formatCompletionType(f.typeAnnotation),
            });
          }
        } else if (inner.body.kind === "TaggedUnionSchema") {
          for (const v of inner.body.variants) {
            results.push({
              name: v.name.name,
              kind: CompletionItemKind.EnumMember,
              detail: `${schemaName} variant`,
            });
          }
        }
        return results;
      }
    }
  }

  const escaped = escapeRegExp(schemaName);
  const schema = new RegExp(
    `(?:schema\\s+)?${escaped}\\s*=\\s*\\{([\\s\\S]*?)\\n\\}`,
    "m",
  ).exec(text);
  if (schema) {
    for (const field of schema[1].matchAll(
      /^\s*([\p{ID_Start}_$][\p{ID_Continue}$]*)\s*:\s*([^,\n}]+)/gmu,
    )) {
      results.push({
        name: field[1],
        kind: CompletionItemKind.Field,
        detail: field[2].trim(),
      });
    }
  }
  const variants = new RegExp(
    `schema\\s+${escaped}\\s*=([\\s\\S]*?)(?:\\n\\S|$)`,
    "m",
  ).exec(text);
  if (variants) {
    for (const variant of variants[1].matchAll(
      /\|\s*([\p{Lu}][\p{ID_Continue}$]*)/gu,
    )) {
      results.push({
        name: variant[1],
        kind: CompletionItemKind.EnumMember,
        detail: `${schemaName} variant`,
      });
    }
  }
  return results;
}

function inferExprDetail(expr: Expression): string {
  switch (expr.kind) {
    case "FunctionExpression": {
      const params = expr.params
        .map((p) =>
          p.typeAnnotation
            ? `${formatBindingTarget(p.name)}: ${formatCompletionType(p.typeAnnotation)}`
            : formatBindingTarget(p.name),
        )
        .join(", ");
      const ret = expr.returnType
        ? formatCompletionType(expr.returnType)
        : "JSX.Element";
      return `(${params}) => ${ret}`;
    }
    case "RecordExpression":
      return "{ ... }";
    case "NumberLiteral":
      return "number";
    case "StringLiteral":
      return "string";
    case "RegexLiteral":
      return "RegExp";
    case "BooleanLiteral":
      return "boolean";
    default:
      return "property";
  }
}

function extractRecordFieldsFromRecordExpr(
  expr: RecordExpression,
): Array<{ name: string; kind: CompletionItemKind; detail: string }> {
  const results: Array<{
    name: string;
    kind: CompletionItemKind;
    detail: string;
  }> = [];
  for (const entry of expr.entries) {
    if (entry.kind === "FieldEntry") {
      results.push({
        name: entry.key.name,
        kind:
          entry.value.kind === "FunctionExpression"
            ? CompletionItemKind.Function
            : CompletionItemKind.Property,
        detail: inferExprDetail(entry.value),
      });
    }
  }
  return results;
}

export function collectRecordBindingMembersFromText(
  text: string,
  uri: string,
  bindingName: string,
  cache?: ParsedDocumentCache,
): Array<{ name: string; kind: CompletionItemKind; detail: string }> {
  const ast = tryParse(text, uri, cache);
  if (ast) {
    for (const top of ast.body) {
      const inner = top.kind === "ExportDeclaration" ? top.declaration : top;
      if (
        inner.kind === "BindingDeclaration" &&
        "name" in inner.id &&
        inner.id.name === bindingName
      ) {
        if (inner.init.kind === "RecordExpression") {
          return extractRecordFieldsFromRecordExpr(inner.init);
        }
        if (inner.typeAnnotation?.kind === "RecordTypeNode") {
          return inner.typeAnnotation.fields.map((f) => ({
            name: f.name.name,
            kind: CompletionItemKind.Field,
            detail: formatCompletionType(f.typeAnnotation),
          }));
        }
        if (inner.typeAnnotation?.kind === "TypeReferenceNode") {
          return collectSchemaMembersFromText(
            text,
            uri,
            inner.typeAnnotation.name.name,
            cache,
          );
        }
      }
    }
  }

  // Regex + balanced-brace fallback when current buffer has incomplete syntax (e.g. `<Icons.`)
  const headerRe = new RegExp(
    `(?:^|\\n)\\s*(?:export\\s+)?(?:mut\\s+)?${escapeRegExp(bindingName)}\\s*(?::[^=\\n]+)?=\\s*\\{`,
  );
  const headerMatch = headerRe.exec(text);
  if (!headerMatch) return [];

  const openBraceIdx = headerMatch.index + headerMatch[0].length - 1;
  let depth = 0;
  let inString = false;
  let lineStart = openBraceIdx + 1;
  const results: Array<{
    name: string;
    kind: CompletionItemKind;
    detail: string;
  }> = [];

  for (let i = openBraceIdx; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === "\\") {
        i++;
        continue;
      }
      if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === "/" && text[i + 1] === "/") {
      const nl = text.indexOf("\n", i + 2);
      i = nl === -1 ? text.length : nl;
      lineStart = i + 1;
      continue;
    }
    if (ch === "{") {
      depth++;
      if (depth === 1) lineStart = i + 1;
      continue;
    }
    if (ch === "}") {
      if (depth === 1) {
        const segment = text.slice(lineStart, i).trim();
        const field = /^([\p{ID_Start}_$][\p{ID_Continue}$]*)\s*:/u.exec(
          segment,
        );
        if (field) {
          results.push({
            name: field[1],
            kind: CompletionItemKind.Property,
            detail: "property",
          });
        }
        break;
      }
      depth--;
      continue;
    }
    if (depth === 1 && (ch === "\n" || ch === ",")) {
      const segment = text.slice(lineStart, i).trim();
      const field = /^([\p{ID_Start}_$][\p{ID_Continue}$]*)\s*:/u.exec(segment);
      if (field) {
        results.push({
          name: field[1],
          kind: CompletionItemKind.Property,
          detail: "property",
        });
      }
      lineStart = i + 1;
    }
  }
  return results;
}

export function collectExportedSymbolsFromText(
  text: string,
  uri: string,
  cache?: ParsedDocumentCache,
): Array<{ name: string; kind: CompletionItemKind; detail: string }> {
  const ast = tryParse(text, uri, cache);
  const results: Array<{
    name: string;
    kind: CompletionItemKind;
    detail: string;
  }> = [];
  if (ast) {
    for (const top of ast.body) {
      if (top.kind !== "ExportDeclaration") continue;
      const decl = top.declaration;
      if (decl.kind === "BindingDeclaration" && "name" in decl.id) {
        results.push({
          name: decl.id.name,
          kind:
            decl.init.kind === "FunctionExpression"
              ? CompletionItemKind.Function
              : CompletionItemKind.Variable,
          detail: inferExprDetail(decl.init),
        });
      } else if (decl.kind === "SchemaDeclaration") {
        results.push({
          name: decl.id.name,
          kind: CompletionItemKind.Struct,
          detail: "schema",
        });
      } else if (decl.kind === "ServiceDeclaration") {
        results.push({
          name: decl.id.name,
          kind: CompletionItemKind.Interface,
          detail: "service",
        });
      } else if (decl.kind === "ErrorDeclaration") {
        results.push({
          name: decl.id.name,
          kind: CompletionItemKind.Class,
          detail: "error",
        });
      }
    }
    return results;
  }

  for (const found of text.matchAll(
    /^\s*export\s+(?:(?:schema|error|service|tailrec)\s+)?([\p{ID_Start}_$][\p{ID_Continue}$]*)/gmu,
  )) {
    results.push({
      name: found[1],
      kind: CompletionItemKind.Variable,
      detail: "export",
    });
  }
  return results;
}

export function collectNamespaceImports(
  source: string,
  uri: string,
  documents: IndexedDocument[],
): Map<string, { doc: IndexedDocument; modulePath: string }> {
  const namespaces = new Map<
    string,
    { doc: IndexedDocument; modulePath: string }
  >();
  for (const match of source.matchAll(
    /^\s*import\s+\*\s+as\s+([\p{ID_Start}_$][\p{ID_Continue}$]*)\s+from\s+["']([^"']+)["']/gmu,
  )) {
    const localName = match[1];
    const modulePath = match[2];
    const targetDoc = resolveModuleDoc(uri, modulePath, documents);
    if (targetDoc) {
      namespaces.set(localName, { doc: targetDoc, modulePath });
    }
  }
  return namespaces;
}

export function collectImportedSymbols(
  source: string,
  uri: string,
  documents: IndexedDocument[],
): Map<
  string,
  { doc: IndexedDocument; exportedName: string; modulePath: string }
> {
  const imported = new Map<
    string,
    { doc: IndexedDocument; exportedName: string; modulePath: string }
  >();
  for (const match of source.matchAll(
    /^\s*import\s+(?:type\s+)?\{([^}]+)\}\s+from\s+["']([^"']+)["']/gm,
  )) {
    const specList = match[1];
    const modulePath = match[2];
    const targetDoc = resolveModuleDoc(uri, modulePath, documents);
    if (!targetDoc) continue;
    for (const rawSpec of specList.split(",")) {
      const cleaned = rawSpec.trim().replace(/^type\s+/, "");
      if (!cleaned) continue;
      const aliasMatch =
        /^([\p{ID_Start}_$][\p{ID_Continue}$]*)\s+as\s+([\p{ID_Start}_$][\p{ID_Continue}$]*)$/u.exec(
          cleaned,
        );
      const exportedName = aliasMatch ? aliasMatch[1] : cleaned;
      const localName = aliasMatch ? aliasMatch[2] : cleaned;
      imported.set(localName, { doc: targetDoc, exportedName, modulePath });
    }
  }
  return imported;
}
