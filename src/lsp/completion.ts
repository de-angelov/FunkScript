import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  CompletionItemKind,
  type CompletionItem,
  type Position,
  type Range,
} from "vscode-languageserver/node";
import type {
  BindingDeclaration,
  BindingTarget,
  Expression,
  Program,
  RecordExpression,
  TypeNode,
} from "../ast/types.js";
import {
  PIPELINE_COMPANION_CATALOG,
  pipelineCompanionCandidates,
} from "../compiler/pipelines/catalog.js";
import { isExpectedUriError, isFileNotFoundError } from "../errors.js";
import { DOC_CATALOG, getAllDocKeywords } from "./docs.js";
import { getParsedDocument, ParsedDocumentCache } from "./parsed-documents.js";
import {
  createTextDocument,
  lineRangeAt,
  lineTextAt,
} from "./text-document.js";

export interface IndexedDocument {
  uri: string;
  text: string;
}

const PRIMARY_DISAMBIGUATION_MODULES = new Set([
  "Array",
  "Config",
  "DateTime",
  "Duration",
  "Effect",
  "HttpClientRequest",
  "HttpServerResponse",
  "Layer",
  "Option",
  "Record",
  "Result",
  "Schedule",
  "Schema",
  "Stream",
  "String",
]);

const DEFERRED_PIPELINE_CONSTRUCTORS: ReadonlyArray<{
  readonly name: string;
  readonly detail: string;
  readonly documentation: string;
}> = [
  {
    name: "sync",
    detail: "Deferred Effect.sync(() => expr)",
    documentation:
      "Wraps a synchronous expression in a lazy Effect thunk (`Effect<A>`).",
  },
  {
    name: "try",
    detail: "Deferred Effect.try(() => expr)",
    documentation:
      "Wraps a throwing synchronous expression in a lazy Effect (`Effect<A, UnknownException>`).",
  },
  {
    name: "promise",
    detail: "Deferred Effect.promise(() => expr)",
    documentation:
      "Wraps an infallible Promise-returning expression in a lazy Effect (`Effect<A>`).",
  },
  {
    name: "tryPromise",
    detail: "Deferred Effect.tryPromise(() => expr)",
    documentation:
      "Wraps a Promise-returning expression in a lazy Effect (`Effect<A, UnknownException>`).",
  },
  {
    name: "suspend",
    detail: "Deferred Effect.suspend(() => expr)",
    documentation:
      "Lazily evaluates and flattens an Effect-returning expression (`Effect<A, E, R>`).",
  },
  {
    name: "failSync",
    detail: "Deferred Effect.failSync(() => expr)",
    documentation:
      "Lazily computes an error value and fails on the Effect error channel (`Effect<never, E>`).",
  },
];

const INTRINSIC_JSX_TAGS = [
  "div",
  "span",
  "button",
  "input",
  "form",
  "main",
  "section",
  "header",
  "footer",
  "ul",
  "li",
  "a",
  "p",
  "h1",
  "h2",
  "h3",
  "label",
  "textarea",
  "select",
  "option",
  "img",
  "svg",
  "path",
] as const;

const COMMON_JSX_PROPS = [
  "class",
  "className",
  "id",
  "style",
  "key",
  "children",
  "onClick",
  "onChange",
  "onInput",
  "onSubmit",
  "disabled",
  "href",
  "type",
  "value",
  "placeholder",
  "title",
] as const;

export type JsxCursorContext =
  | { kind: "non-jsx" }
  | { kind: "normal" }
  | { kind: "jsx-children" }
  | { kind: "jsx-open-tag"; prefix: string }
  | { kind: "jsx-close-tag"; prefix: string; expectedTag: string | null }
  | { kind: "jsx-member-tag"; objectName: string; prefix: string }
  | {
      kind: "jsx-attribute";
      tagName: string;
      prefix: string;
      usedAttrs: Set<string>;
    };

type ScanFrame =
  | {
      kind: "code";
      braceDepth: number;
      lastSig: string;
      prevLastSig: string;
      returnTo?: "string" | "jsx-tag" | "jsx-children";
    }
  | { kind: "string"; returnTo: "code" | "jsx-tag" }
  | { kind: "jsx-children"; tagName: string }
  | {
      kind: "jsx-tag";
      isClosing: boolean;
      tagName: string;
      phase: "name" | "attrs" | "attr-val" | "close-ws";
      usedAttrs: Set<string>;
      currentAttr: string;
    };

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isJsxOpenStart(
  lastSig: string,
  prevLastSig: string,
  nextChar: string | undefined,
): boolean {
  if (nextChar === "=" || nextChar === "<") return false;
  if (nextChar !== undefined && !/[\p{ID_Start}_>]/u.test(nextChar))
    return false;
  if (lastSig === "" || lastSig === "\n") return true;
  if (lastSig === ">" && prevLastSig === "=") return true;
  if (/[=([{,:?|&!]/.test(lastSig)) return true;
  return false;
}

/** Scans `.funx` source up to cursor to determine the active JSX syntactic context. */
export function detectJsxContext(sourceUpToCursor: string): JsxCursorContext {
  const stack: ScanFrame[] = [
    { kind: "code", braceDepth: 0, lastSig: "", prevLastSig: "" },
  ];
  let i = 0;
  const len = sourceUpToCursor.length;

  while (i < len) {
    const top = stack[stack.length - 1];
    const ch = sourceUpToCursor[i];

    if (top.kind === "string") {
      if (ch === "\\") {
        i += 2;
        continue;
      }
      if (ch === '"') {
        stack.pop();
        i++;
        continue;
      }
      if (ch === "{") {
        stack.push({
          kind: "code",
          braceDepth: 0,
          lastSig: "{",
          prevLastSig: "",
          returnTo: "string",
        });
        i++;
        continue;
      }
      i++;
      continue;
    }

    if (top.kind === "jsx-children") {
      if (ch === "<") {
        if (sourceUpToCursor[i + 1] === "/") {
          stack.push({
            kind: "jsx-tag",
            isClosing: true,
            tagName: "",
            phase: "name",
            usedAttrs: new Set(),
            currentAttr: "",
          });
          i += 2;
          continue;
        }
        stack.push({
          kind: "jsx-tag",
          isClosing: false,
          tagName: "",
          phase: "name",
          usedAttrs: new Set(),
          currentAttr: "",
        });
        i++;
        continue;
      }
      if (ch === "{") {
        stack.push({
          kind: "code",
          braceDepth: 0,
          lastSig: "{",
          prevLastSig: "",
          returnTo: "jsx-children",
        });
        i++;
        continue;
      }
      i++;
      continue;
    }

    if (top.kind === "jsx-tag") {
      if (ch === "/" && sourceUpToCursor[i + 1] === "/") {
        const nl = sourceUpToCursor.indexOf("\n", i + 2);
        if (nl === -1) return { kind: "non-jsx" };
        i = nl + 1;
        continue;
      }

      if (ch === "/" && sourceUpToCursor[i + 1] === ">") {
        stack.pop();
        i += 2;
        continue;
      }

      if (ch === ">") {
        stack.pop();
        if (top.isClosing) {
          for (let k = stack.length - 1; k >= 0; k--) {
            if (stack[k].kind === "jsx-children") {
              if (
                !top.tagName ||
                (stack[k] as { tagName: string }).tagName === top.tagName
              ) {
                stack.splice(k);
                break;
              }
            } else if (stack[k].kind === "code") {
              break;
            }
          }
        } else {
          stack.push({ kind: "jsx-children", tagName: top.tagName });
        }
        i++;
        continue;
      }

      if (top.phase === "name") {
        if (/[\p{ID_Continue}$.-]/u.test(ch)) {
          top.tagName += ch;
          i++;
          continue;
        }
        if (/\s/.test(ch)) {
          if (top.tagName.length > 0) {
            top.phase = top.isClosing ? "close-ws" : "attrs";
          }
          i++;
          continue;
        }
        i++;
        continue;
      }

      if (top.phase === "close-ws") {
        i++;
        continue;
      }

      if (top.phase === "attr-val") {
        if (/\s/.test(ch)) {
          i++;
          continue;
        }
        if (ch === '"') {
          top.phase = "attrs";
          stack.push({ kind: "string", returnTo: "jsx-tag" });
          i++;
          continue;
        }
        if (ch === "{") {
          top.phase = "attrs";
          stack.push({
            kind: "code",
            braceDepth: 0,
            lastSig: "{",
            prevLastSig: "",
            returnTo: "jsx-tag",
          });
          i++;
          continue;
        }
        if (/[\p{ID_Start}_$-]/u.test(ch)) {
          top.phase = "attrs";
          top.currentAttr = ch;
          i++;
          continue;
        }
        top.phase = "attrs";
        i++;
        continue;
      }

      // phase === "attrs"
      if (/\s/.test(ch)) {
        if (top.currentAttr) {
          top.usedAttrs.add(top.currentAttr);
          top.currentAttr = "";
        }
        i++;
        continue;
      }
      if (ch === "=") {
        if (top.currentAttr) {
          top.usedAttrs.add(top.currentAttr);
          top.currentAttr = "";
        }
        top.phase = "attr-val";
        i++;
        continue;
      }
      if (ch === '"') {
        stack.push({ kind: "string", returnTo: "jsx-tag" });
        i++;
        continue;
      }
      if (ch === "{") {
        stack.push({
          kind: "code",
          braceDepth: 0,
          lastSig: "{",
          prevLastSig: "",
          returnTo: "jsx-tag",
        });
        i++;
        continue;
      }
      if (/[\p{ID_Continue}$:-]/u.test(ch)) {
        top.currentAttr += ch;
        i++;
        continue;
      }
      i++;
      continue;
    }

    // top.kind === "code"
    if (ch === "/" && sourceUpToCursor[i + 1] === "/") {
      const nl = sourceUpToCursor.indexOf("\n", i + 2);
      if (nl === -1) return { kind: "non-jsx" };
      top.prevLastSig = top.lastSig;
      top.lastSig = "\n";
      i = nl + 1;
      continue;
    }
    if (ch === "/" && sourceUpToCursor[i + 1] === "*") {
      const end = sourceUpToCursor.indexOf("*/", i + 2);
      if (end === -1) return { kind: "non-jsx" };
      i = end + 2;
      continue;
    }
    if (ch === '"') {
      top.prevLastSig = top.lastSig;
      top.lastSig = '"';
      stack.push({ kind: "string", returnTo: "code" });
      i++;
      continue;
    }
    if (ch === "{") {
      top.braceDepth++;
      top.prevLastSig = top.lastSig;
      top.lastSig = "{";
      i++;
      continue;
    }
    if (ch === "}") {
      if (top.braceDepth > 0) {
        top.braceDepth--;
        top.prevLastSig = top.lastSig;
        top.lastSig = "}";
      } else if (top.returnTo) {
        stack.pop();
      }
      i++;
      continue;
    }
    if (ch === "<") {
      const next = sourceUpToCursor[i + 1];
      if (next === "/") {
        stack.push({
          kind: "jsx-tag",
          isClosing: true,
          tagName: "",
          phase: "name",
          usedAttrs: new Set(),
          currentAttr: "",
        });
        i += 2;
        continue;
      }
      if (isJsxOpenStart(top.lastSig, top.prevLastSig, next)) {
        stack.push({
          kind: "jsx-tag",
          isClosing: false,
          tagName: "",
          phase: "name",
          usedAttrs: new Set(),
          currentAttr: "",
        });
        i++;
        continue;
      }
    }
    if (ch === "\n") {
      top.prevLastSig = top.lastSig;
      top.lastSig = "\n";
      i++;
      continue;
    }
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    top.prevLastSig = top.lastSig;
    top.lastSig = ch;
    i++;
  }

  const finalTop = stack[stack.length - 1];
  if (finalTop.kind === "string") {
    return { kind: "non-jsx" };
  }
  if (finalTop.kind === "jsx-children") {
    return { kind: "jsx-children" };
  }
  if (finalTop.kind === "jsx-tag") {
    if (finalTop.isClosing) {
      let expectedTag: string | null = null;
      for (let k = stack.length - 2; k >= 0; k--) {
        if (stack[k].kind === "jsx-children") {
          const name = (stack[k] as { tagName: string }).tagName;
          if (name) expectedTag = name;
          break;
        }
        if (stack[k].kind === "code") break;
      }
      return { kind: "jsx-close-tag", prefix: finalTop.tagName, expectedTag };
    }
    if (finalTop.phase === "name") {
      const dotIdx = finalTop.tagName.lastIndexOf(".");
      if (dotIdx !== -1) {
        return {
          kind: "jsx-member-tag",
          objectName: finalTop.tagName.slice(0, dotIdx),
          prefix: finalTop.tagName.slice(dotIdx + 1),
        };
      }
      return { kind: "jsx-open-tag", prefix: finalTop.tagName };
    }
    if (finalTop.phase === "attrs") {
      return {
        kind: "jsx-attribute",
        tagName: finalTop.tagName,
        prefix: finalTop.currentAttr,
        usedAttrs: finalTop.usedAttrs,
      };
    }
  }
  return { kind: "normal" };
}

function formatBindingTarget(target: BindingTarget): string {
  if (target.kind === "Identifier" || target.kind === "UpperIdentifier") {
    return target.name;
  }
  if (target.kind === "RecordPattern") {
    return `{ ${target.fields
      .map((f) =>
        f.pattern
          ? `${f.key.name}: ${formatBindingTarget(f.pattern as BindingTarget)}`
          : f.key.name,
      )
      .join(", ")} }`;
  }
  return `[${target.elements.map((e) => ("name" in e && typeof e.name === "object" && e.name && "name" in e.name ? String(e.name.name) : "_")).join(", ")}]`;
}

function formatTypeNode(typeNode: TypeNode): string {
  switch (typeNode.kind) {
    case "TypeReferenceNode": {
      const args =
        typeNode.typeArgs && typeNode.typeArgs.length > 0
          ? `<${typeNode.typeArgs.map(formatTypeNode).join(", ")}>`
          : "";
      return `${typeNode.name.name}${args}`;
    }
    case "QualifiedTypeReferenceNode": {
      const args =
        typeNode.typeArgs && typeNode.typeArgs.length > 0
          ? `<${typeNode.typeArgs.map(formatTypeNode).join(", ")}>`
          : "";
      return `${typeNode.parts.map((p) => p.name).join(".")}${args}`;
    }
    case "FunctionTypeNode": {
      const params = typeNode.params
        .map((p) =>
          p.typeAnnotation
            ? `${formatBindingTarget(p.name)}: ${formatTypeNode(p.typeAnnotation)}`
            : formatBindingTarget(p.name),
        )
        .join(", ");
      return `(${params}) => ${formatTypeNode(typeNode.returnType)}`;
    }
    case "EffectTypeNode": {
      const parts = [formatTypeNode(typeNode.success)];
      if (typeNode.error) parts.push(formatTypeNode(typeNode.error));
      if (typeNode.requirements) {
        if (!typeNode.error) parts.push("never");
        parts.push(formatTypeNode(typeNode.requirements));
      }
      return `Effect<${parts.join(", ")}>`;
    }
    case "RecordTypeNode":
      return `{ ${typeNode.fields.map((f) => `${f.name.name}${f.optional ? "?" : ""}: ${formatTypeNode(f.typeAnnotation)}`).join(", ")} }`;
    case "ArrayTypeNode":
      return `Array<${formatTypeNode(typeNode.elementType)}>`;
    case "UnionTypeNode":
      return typeNode.types.map(formatTypeNode).join(" | ");
    case "IntersectionTypeNode":
      return typeNode.types.map(formatTypeNode).join(" & ");
    case "LiteralTypeNode":
      return typeof typeNode.value === "string"
        ? JSON.stringify(typeNode.value)
        : String(typeNode.value);
    case "ParenthesizedTypeNode":
      return `(${formatTypeNode(typeNode.typeNode)})`;
    case "TypeQueryNode":
      return "typeof ...";
    case "IndexedAccessTypeNode":
      return `${formatTypeNode(typeNode.objectType)}[${formatTypeNode(typeNode.indexType)}]`;
    case "TsEscapeTypeNode":
      return `ts { ${typeNode.code.trim()} }`;
  }
}

function tryParse(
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

function collectServiceMembersFromText(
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
          detail: formatTypeNode(m.signature),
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

function collectSchemaMembersFromText(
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
              detail: formatTypeNode(f.typeAnnotation),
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
            ? `${formatBindingTarget(p.name)}: ${formatTypeNode(p.typeAnnotation)}`
            : formatBindingTarget(p.name),
        )
        .join(", ");
      const ret = expr.returnType
        ? formatTypeNode(expr.returnType)
        : "JSX.Element";
      return `(${params}) => ${ret}`;
    }
    case "RecordExpression":
      return "{ ... }";
    case "NumberLiteral":
      return "number";
    case "StringLiteral":
      return "string";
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

function collectRecordBindingMembersFromText(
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
            detail: formatTypeNode(f.typeAnnotation),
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

function collectExportedSymbolsFromText(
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
    /^\s*export\s+(?:(?:schema|error|service)\s+)?([\p{ID_Start}_$][\p{ID_Continue}$]*)/gmu,
  )) {
    results.push({
      name: found[1],
      kind: CompletionItemKind.Variable,
      detail: "export",
    });
  }
  return results;
}

function collectNamespaceImports(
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

function collectImportedSymbols(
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

function findBindingInProgram(
  program: Program,
  name: string,
): BindingDeclaration | null {
  for (const top of program.body) {
    const inner = top.kind === "ExportDeclaration" ? top.declaration : top;
    if (
      inner.kind === "BindingDeclaration" &&
      "name" in inner.id &&
      inner.id.name === name
    ) {
      return inner;
    }
  }
  return null;
}

function resolvePropsFromTypeNode(
  typeNode: TypeNode,
  ownerText: string,
  ownerUri: string,
  documents: IndexedDocument[],
  cache?: ParsedDocumentCache,
): Array<{ name: string; type: string }> {
  if (typeNode.kind === "RecordTypeNode") {
    return typeNode.fields.map((f) => ({
      name: f.name.name,
      type: formatTypeNode(f.typeAnnotation),
    }));
  }
  if (typeNode.kind === "TypeReferenceNode") {
    const schemaName = typeNode.name.name;
    const localFields = collectSchemaMembersFromText(
      ownerText,
      ownerUri,
      schemaName,
      cache,
    );
    if (localFields.length > 0) {
      return localFields.map((f) => ({ name: f.name, type: f.detail }));
    }
    const ownerImports = collectImportedSymbols(ownerText, ownerUri, documents);
    const importedSchema = ownerImports.get(schemaName);
    if (importedSchema) {
      return collectSchemaMembersFromText(
        importedSchema.doc.text,
        importedSchema.doc.uri,
        importedSchema.exportedName,
        cache,
      ).map((f) => ({ name: f.name, type: f.detail }));
    }
  }
  return [];
}

function resolveFunctionComponentProps(
  binding: BindingDeclaration,
  ownerText: string,
  ownerUri: string,
  documents: IndexedDocument[],
  cache?: ParsedDocumentCache,
): Array<{ name: string; type: string }> {
  if (binding.init.kind === "FunctionExpression") {
    const firstParam = binding.init.params[0];
    if (firstParam?.typeAnnotation) {
      return resolvePropsFromTypeNode(
        firstParam.typeAnnotation,
        ownerText,
        ownerUri,
        documents,
        cache,
      );
    }
  }
  if (binding.typeAnnotation?.kind === "FunctionTypeNode") {
    const firstParam = binding.typeAnnotation.params[0];
    if (firstParam?.typeAnnotation) {
      return resolvePropsFromTypeNode(
        firstParam.typeAnnotation,
        ownerText,
        ownerUri,
        documents,
        cache,
      );
    }
  }
  return [];
}

function parseCleanPrefixAst(
  source: string,
  uri: string,
  cache?: ParsedDocumentCache,
): Program | null {
  const direct = tryParse(source, uri, cache);
  if (direct) return direct;
  // When the user is mid-edit on a JSX tag, strip trailing lines until a clean AST parses
  const doc = createTextDocument(source, uri);
  for (let end = doc.lineCount - 1; end >= 1; end--) {
    const endRange = lineRangeAt(doc, end - 1);
    if (!endRange) continue;
    const candidate = doc.getText({
      start: { line: 0, character: 0 },
      end: endRange.end,
    });
    const parsed = tryParse(candidate, uri);
    if (parsed) return parsed;
  }
  return null;
}

function collectComponentProps(
  source: string,
  uri: string,
  tagName: string,
  documents: IndexedDocument[],
  cache?: ParsedDocumentCache,
): Array<{ name: string; type: string }> {
  const dotIdx = tagName.indexOf(".");
  if (dotIdx !== -1) {
    const objName = tagName.slice(0, dotIdx);
    const propName = tagName.slice(dotIdx + 1);
    let ownerText = source;
    let ownerUri = uri;
    let targetObjName = objName;

    const imported = collectImportedSymbols(source, uri, documents).get(
      objName,
    );
    if (imported) {
      ownerText = imported.doc.text;
      ownerUri = imported.doc.uri;
      targetObjName = imported.exportedName;
    } else {
      const ns = collectNamespaceImports(source, uri, documents).get(objName);
      if (ns) {
        const nsAst = parseCleanPrefixAst(ns.doc.text, ns.doc.uri, cache);
        const memberBinding = nsAst
          ? findBindingInProgram(nsAst, propName)
          : null;
        if (memberBinding) {
          return resolveFunctionComponentProps(
            memberBinding,
            ns.doc.text,
            ns.doc.uri,
            documents,
            cache,
          );
        }
      }
    }

    const ast = parseCleanPrefixAst(ownerText, ownerUri, cache);
    const binding = ast ? findBindingInProgram(ast, targetObjName) : null;
    if (binding && binding.init.kind === "RecordExpression") {
      const field = binding.init.entries.find(
        (e) => e.kind === "FieldEntry" && e.key.name === propName,
      );
      if (
        field &&
        field.kind === "FieldEntry" &&
        field.value.kind === "FunctionExpression"
      ) {
        const firstParam = field.value.params[0];
        if (firstParam?.typeAnnotation) {
          return resolvePropsFromTypeNode(
            firstParam.typeAnnotation,
            ownerText,
            ownerUri,
            documents,
            cache,
          );
        }
      }
    }
    return [];
  }

  let ownerText = source;
  let ownerUri = uri;
  let targetName = tagName;

  const imported = collectImportedSymbols(source, uri, documents).get(tagName);
  if (imported) {
    ownerText = imported.doc.text;
    ownerUri = imported.doc.uri;
    targetName = imported.exportedName;
  }

  const ast = parseCleanPrefixAst(ownerText, ownerUri, cache);
  if (ast) {
    const binding = findBindingInProgram(ast, targetName);
    if (binding) {
      const props = resolveFunctionComponentProps(
        binding,
        ownerText,
        ownerUri,
        documents,
        cache,
      );
      if (props.length > 0) return props;
    }
  }

  // Regex fallback when AST parsing fails due to incomplete syntax
  const fnRe = new RegExp(
    `(?:^|\\n)\\s*(?:export\\s+)?${escapeRegExp(targetName)}\\s*(?::[^=\\n]+)?=\\s*\\(\\s*[\\p{ID_Start}_$][\\p{ID_Continue}$]*\\s*:\\s*([\\p{ID_Start}_$][\\p{ID_Continue}$]*|\\{[^}]*\\})\\s*\\)`,
    "u",
  );
  const fnMatch = fnRe.exec(ownerText);
  if (fnMatch) {
    const paramType = fnMatch[1].trim();
    if (paramType.startsWith("{")) {
      const fields: Array<{ name: string; type: string }> = [];
      for (const f of paramType
        .slice(1, -1)
        .matchAll(/([\p{ID_Start}_$][\p{ID_Continue}$]*)\s*:\s*([^,\n}]+)/gu)) {
        fields.push({ name: f[1], type: f[2].trim() });
      }
      return fields;
    }
    const schemaFields = collectSchemaMembersFromText(
      ownerText,
      ownerUri,
      paramType,
      cache,
    );
    if (schemaFields.length > 0) {
      return schemaFields.map((f) => ({ name: f.name, type: f.detail }));
    }
    const ownerImports = collectImportedSymbols(ownerText, ownerUri, documents);
    const importedSchema = ownerImports.get(paramType);
    if (importedSchema) {
      return collectSchemaMembersFromText(
        importedSchema.doc.text,
        importedSchema.doc.uri,
        importedSchema.exportedName,
        cache,
      ).map((f) => ({ name: f.name, type: f.detail }));
    }
  }

  return [];
}

function collectPascalCaseComponents(
  priorSource: string,
  source: string,
  uri: string,
  documents: IndexedDocument[],
): Set<string> {
  const components = new Set<string>();
  const nonComponentDecls = new Set<string>();

  for (const found of source.matchAll(
    /\b(?:export\s+)?(?:schema|error|service)\s+([\p{Lu}][\p{ID_Continue}$]*)/gu,
  )) {
    nonComponentDecls.add(found[1]);
  }

  for (const found of priorSource.matchAll(
    /^\s*(?:export\s+)?(?:mut\s+)?([\p{Lu}][\p{ID_Continue}$]*)\s*(?:=|:)/gmu,
  )) {
    if (!nonComponentDecls.has(found[1])) {
      components.add(found[1]);
    }
  }

  for (const [localName, info] of collectImportedSymbols(
    source,
    uri,
    documents,
  )) {
    if (!/^\p{Lu}/u.test(localName)) continue;
    const isNonComponent = new RegExp(
      `\\bexport\\s+(?:schema|error|service)\\s+${escapeRegExp(info.exportedName)}\\b`,
    ).test(info.doc.text);
    if (!isNonComponent) {
      components.add(localName);
    }
  }

  for (const [nsName] of collectNamespaceImports(source, uri, documents)) {
    if (/^\p{Lu}/u.test(nsName)) {
      components.add(nsName);
    }
  }

  return components;
}

function makeItemAdder(
  prefix: string,
  range: Range,
  items: Map<string, CompletionItem>,
  exclude?: string,
) {
  return (
    label: string,
    kind: CompletionItemKind,
    detail: string,
    documentation?: string,
    sortPrefix = "",
  ) => {
    if (prefix && !label.toLowerCase().startsWith(prefix.toLowerCase())) return;
    if (exclude && label === exclude) return;
    items.set(label, {
      label,
      kind,
      detail,
      ...(documentation ? { documentation } : {}),
      textEdit: { range, newText: label },
      sortText: `${sortPrefix}${label.toLowerCase()}`,
    });
  };
}

function sortCompletionItems(
  items: Map<string, CompletionItem>,
): CompletionItem[] {
  return [...items.values()].sort(
    (a, b) =>
      String(a.sortText).localeCompare(String(b.sortText)) ||
      a.label.localeCompare(b.label),
  );
}

/** Builds completion candidates from the current open workspace snapshot. */
export function complete(
  source: string,
  uri: string,
  position: Position,
  documents: IndexedDocument[],
  pipelineAnalysis?: { source: string; inputs: Array<[number, string]> },
  cache?: ParsedDocumentCache,
): CompletionItem[] {
  const parsedCache = cache ?? new ParsedDocumentCache();
  const isFunx = uri.endsWith(".funx");
  const doc = createTextDocument(source, uri);
  const line = lineTextAt(doc, position.line) ?? "";
  const before = line.slice(0, position.character);
  const priorSource = doc.getText({
    start: { line: 0, character: 0 },
    end: position,
  });
  const jsxCtx: JsxCursorContext = isFunx
    ? detectJsxContext(priorSource)
    : { kind: "normal" };

  if (isFunx && jsxCtx.kind === "non-jsx") {
    return [];
  }

  if (isFunx && jsxCtx.kind === "jsx-open-tag") {
    const items = new Map<string, CompletionItem>();
    const range: Range = {
      start: {
        line: position.line,
        character: position.character - jsxCtx.prefix.length,
      },
      end: position,
    };
    const add = makeItemAdder(jsxCtx.prefix, range, items);
    for (const comp of collectPascalCaseComponents(
      priorSource,
      source,
      uri,
      documents,
    )) {
      add(comp, CompletionItemKind.Function, "JSX component", undefined, "0-");
    }
    for (const tag of INTRINSIC_JSX_TAGS) {
      add(tag, CompletionItemKind.Property, "JSX element", undefined, "1-");
    }
    return sortCompletionItems(items);
  }

  if (isFunx && jsxCtx.kind === "jsx-close-tag") {
    const items = new Map<string, CompletionItem>();
    const range: Range = {
      start: {
        line: position.line,
        character: position.character - jsxCtx.prefix.length,
      },
      end: position,
    };
    const add = makeItemAdder(jsxCtx.prefix, range, items);
    if (jsxCtx.expectedTag) {
      add(jsxCtx.expectedTag, CompletionItemKind.Property, "Closing JSX tag");
    }
    return [...items.values()];
  }

  if (isFunx && jsxCtx.kind === "jsx-attribute") {
    const items = new Map<string, CompletionItem>();
    const range: Range = {
      start: {
        line: position.line,
        character: position.character - jsxCtx.prefix.length,
      },
      end: position,
    };
    const add = makeItemAdder(jsxCtx.prefix, range, items);
    for (const prop of collectComponentProps(
      source,
      uri,
      jsxCtx.tagName,
      documents,
      parsedCache,
    )) {
      if (jsxCtx.usedAttrs.has(prop.name)) continue;
      add(
        prop.name,
        CompletionItemKind.Property,
        prop.type,
        `${jsxCtx.tagName} prop`,
        "0-",
      );
    }
    for (const common of COMMON_JSX_PROPS) {
      if (jsxCtx.usedAttrs.has(common) || items.has(common)) continue;
      add(
        common,
        CompletionItemKind.Property,
        "JSX attribute",
        undefined,
        "1-",
      );
    }
    return sortCompletionItems(items);
  }

  const isJsxMemberTag = isFunx && jsxCtx.kind === "jsx-member-tag";
  const match = before.match(/[\p{ID_Continue}$.-]*$/u);
  const typedPrefix = match?.[0] ?? "";
  const deferredPipelineContext =
    !isJsxMemberTag && /\|>>\s*(?:[\p{ID_Continue}$.]*)$/u.test(before);
  const pipelineContext =
    !isJsxMemberTag &&
    !deferredPipelineContext &&
    /\|>\s*(?:[\p{ID_Continue}$.]*)$/u.test(before);
  const member = isJsxMemberTag
    ? jsxCtx.objectName
    : !deferredPipelineContext && !pipelineContext
      ? /([\p{ID_Start}_$][\p{ID_Continue}$]*)\.$/u.exec(before)?.[1]
      : undefined;
  const prefix = isJsxMemberTag ? jsxCtx.prefix : member ? "" : typedPrefix;
  const start = position.character - prefix.length;
  const range: Range = {
    start: { line: position.line, character: start },
    end: position,
  };
  const items = new Map<string, CompletionItem>();
  const add = makeItemAdder(prefix, range, items, member);

  if (member) {
    for (const item of collectSchemaMembersFromText(
      source,
      uri,
      member,
      parsedCache,
    )) {
      add(item.name, item.kind, item.detail);
    }
    for (const svcMethod of collectServiceMembersFromText(
      source,
      uri,
      member,
      parsedCache,
    )) {
      add(
        svcMethod.name,
        CompletionItemKind.Method,
        svcMethod.detail,
        `${member}.${svcMethod.name}`,
      );
    }
    for (const recField of collectRecordBindingMembersFromText(
      source,
      uri,
      member,
      parsedCache,
    )) {
      add(recField.name, recField.kind, recField.detail);
    }

    const importedTarget = collectImportedSymbols(source, uri, documents).get(
      member,
    );
    if (importedTarget) {
      for (const svcMethod of collectServiceMembersFromText(
        importedTarget.doc.text,
        importedTarget.doc.uri,
        importedTarget.exportedName,
        parsedCache,
      )) {
        add(
          svcMethod.name,
          CompletionItemKind.Method,
          svcMethod.detail,
          `${member}.${svcMethod.name} (from ${importedTarget.modulePath})`,
        );
      }
      for (const item of collectSchemaMembersFromText(
        importedTarget.doc.text,
        importedTarget.doc.uri,
        importedTarget.exportedName,
        parsedCache,
      )) {
        add(item.name, item.kind, item.detail);
      }
      for (const recField of collectRecordBindingMembersFromText(
        importedTarget.doc.text,
        importedTarget.doc.uri,
        importedTarget.exportedName,
        parsedCache,
      )) {
        add(
          recField.name,
          recField.kind,
          recField.detail,
          `${member}.${recField.name} (from ${importedTarget.modulePath})`,
        );
      }
    }

    const namespaceTarget = collectNamespaceImports(source, uri, documents).get(
      member,
    );
    if (namespaceTarget) {
      for (const exp of collectExportedSymbolsFromText(
        namespaceTarget.doc.text,
        namespaceTarget.doc.uri,
        parsedCache,
      )) {
        add(
          exp.name,
          exp.kind,
          exp.detail,
          `${member}.${exp.name} (from ${namespaceTarget.modulePath})`,
        );
      }
    }

    if (member === "Effect") {
      for (const key of getAllDocKeywords().filter((key) =>
        key.startsWith("Effect."),
      )) {
        const doc = DOC_CATALOG[key];
        add(
          key.slice(7),
          CompletionItemKind.Function,
          doc.signature,
          doc.summary,
        );
      }
    }
  } else {
    const visible = new Set<string>();
    for (const doc of documents) {
      if (doc.uri === uri) {
        for (const found of priorSource.matchAll(
          /^\s*(?!export\s)(?:mut\s+)?((?!\p{Lu})[\p{ID_Start}_$][\p{ID_Continue}$]*)\s*(?:=|:)/gmu,
        ))
          visible.add(found[1]);
        for (const found of doc.text.matchAll(
          /^\s*export\s+(?:(?:schema|error|service)\s+)?([\p{ID_Start}_$][\p{ID_Continue}$]*)\s*(?:=|\(|:)/gmu,
        ))
          visible.add(found[1]);
        for (const found of doc.text.matchAll(
          /\b(?:export\s+)?(?:schema|error|service)\s+([\p{Lu}][\p{ID_Continue}$]*)/gu,
        ))
          visible.add(found[1]);
      } else {
        const base = doc.uri
          .replace(/\.(funx?|tsx?)$/, "")
          .split(/[\\/]/)
          .pop();
        if (
          base &&
          new RegExp(
            `from\\s+["'][^"']*${escapeRegExp(base)}(?:\\.(?:funx?|tsx?))?["']`,
          ).test(source)
        ) {
          for (const found of doc.text.matchAll(
            /^\s*export\s+(?:(?:schema|error|service)\s+)?([\p{ID_Start}_$][\p{ID_Continue}$]*)/gmu,
          ))
            visible.add(found[1]);
        }
      }
    }
    if (!deferredPipelineContext) {
      for (const name of visible)
        add(name, CompletionItemKind.Variable, "Workspace symbol");
      add("Effect", CompletionItemKind.Module, "Effect API namespace");
      for (const [name, doc] of Object.entries(DOC_CATALOG)) {
        if (doc.category === "effect" && !pipelineContext) continue;
        add(
          name,
          doc.category === "keyword"
            ? CompletionItemKind.Keyword
            : doc.category === "effect"
              ? CompletionItemKind.Function
              : CompletionItemKind.Class,
          doc.signature,
          doc.summary,
        );
      }
    }
    if (deferredPipelineContext) {
      for (const ctor of DEFERRED_PIPELINE_CONSTRUCTORS) {
        const label = typedPrefix.startsWith("Effect.")
          ? `Effect.${ctor.name}`
          : ctor.name;
        if (
          typedPrefix &&
          !label.toLowerCase().startsWith(typedPrefix.toLowerCase())
        )
          continue;
        items.set(label, {
          label,
          kind: CompletionItemKind.Function,
          detail: ctor.detail,
          documentation: ctor.documentation,
          textEdit: { range, newText: label },
          sortText: `0-${label.toLowerCase()}`,
        });
      }
    }
    if (pipelineContext) {
      const pipeOffset = priorSource.lastIndexOf("|>");
      const cachedPrefixMatches =
        pipelineAnalysis &&
        pipeOffset >= 0 &&
        pipelineAnalysis.source.slice(0, pipeOffset).trimEnd() ===
          priorSource.slice(0, pipeOffset).trimEnd();
      let inputCompanion: string | undefined;
      if (cachedPrefixMatches) {
        const cachedPipe = pipelineAnalysis.source.indexOf("|>", pipeOffset);
        let stageOffset = cachedPipe + 2;
        while (/\s/.test(pipelineAnalysis.source[stageOffset] ?? ""))
          stageOffset++;
        inputCompanion = pipelineAnalysis.inputs.find(
          ([offset]) => offset === stageOffset,
        )?.[1];
      }
      if (inputCompanion && inputCompanion in PIPELINE_COMPANION_CATALOG) {
        for (const operation of PIPELINE_COMPANION_CATALOG[
          inputCompanion as keyof typeof PIPELINE_COMPANION_CATALOG
        ]) {
          if (
            typedPrefix &&
            !operation.toLowerCase().startsWith(typedPrefix.toLowerCase())
          )
            continue;
          const doc = DOC_CATALOG[`${inputCompanion}.${operation}`];
          items.set(operation, {
            label: operation,
            kind: CompletionItemKind.Function,
            detail: doc
              ? `${inputCompanion} pipeline operation — ${doc.signature}`
              : `${inputCompanion} pipeline operation`,
            documentation: doc
              ? `${doc.summary}\n\nSelected from pipeline input type (${inputCompanion}); compiles to \`${inputCompanion}.${operation}\`.`
              : `Selected from the pipeline input type (${inputCompanion}); compiles to \`${inputCompanion}.${operation}\`.`,
            textEdit: { range, newText: operation },
            sortText: `0-${operation.toLowerCase()}`,
          });
        }
      } else {
        const operations = new Set(
          Object.values(PIPELINE_COMPANION_CATALOG).flat(),
        );
        for (const operation of operations) {
          if (
            typedPrefix &&
            !operation.toLowerCase().startsWith(typedPrefix.toLowerCase())
          )
            continue;
          const candidates = pipelineCompanionCandidates(operation);
          if (candidates.length === 1) {
            const module = candidates[0];
            items.set(operation, {
              label: operation,
              kind: CompletionItemKind.Function,
              detail: `${module} pipeline operation`,
              documentation: `Unambiguous bare pipeline stage; compiles to \`${module}.${operation}\`.`,
              textEdit: { range, newText: operation },
              sortText: `0-${operation.toLowerCase()}`,
            });
            continue;
          }
          if (candidates.length < 2) continue;
          for (const module of candidates) {
            const label = `${module}.${operation}`;
            if (!typedPrefix && !PRIMARY_DISAMBIGUATION_MODULES.has(module))
              continue;
            if (
              typedPrefix &&
              !label.toLowerCase().startsWith(typedPrefix.toLowerCase()) &&
              !operation.toLowerCase().startsWith(typedPrefix.toLowerCase())
            )
              continue;
            items.set(label, {
              label,
              kind: CompletionItemKind.Function,
              detail: `Explicit pipeline stage — ${operation} is shared by ${candidates.join(", ")}`,
              documentation: `Use \`${label}(...)\` to avoid an ambiguous bare pipeline stage.`,
              textEdit: { range, newText: label },
              sortText: `0-${label.toLowerCase()}`,
            });
          }
        }
      }
    }
  }
  return sortCompletionItems(items);
}
