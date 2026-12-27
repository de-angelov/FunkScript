import { fileURLToPath } from "node:url";
import { MarkupKind, type Hover } from "vscode-languageserver/node";
import type { BindingDeclaration, Parameter } from "../ast/types.js";
import { splitTopLevel } from "../compiler/diagnostics-json/common.js";
import type { Token } from "../lexer/tokens.js";
import { spanToRange } from "./definition.js";
import { formatTypeNode } from "./format-type.js";
import {
  formatMarkdownHover,
  formatTsTypeForFun,
  inferQuickExprType,
} from "./hover-format.js";
import { hoverSymbolTypeScript7 } from "./hover-ts7.js";

export function memberAccessOwnerBefore(
  source: string,
  token: Token,
): string | null {
  const before = source.slice(0, token.span.start.offset);
  return (
    /([\p{ID_Start}_$][\p{ID_Continue}$]*)\s*\.\s*$/u.exec(before)?.[1] ?? null
  );
}

function toNativeTypeScriptType(type: string): string {
  const primitives: Record<string, string> = {
    String: "string",
    Number: "number",
    Boolean: "boolean",
    BigInt: "bigint",
    Symbol: "symbol",
    Never: "never",
    Unknown: "unknown",
    Void: "void",
  };
  return type.replace(
    /\b(String|Number|Boolean|BigInt|Symbol|Never|Unknown|Void)\b/g,
    (word) => primitives[word] ?? word,
  );
}

function arrayTypeForHover(
  declaration: BindingDeclaration | Parameter,
): string | null {
  const annotation = declaration.typeAnnotation;
  if (annotation?.kind === "ArrayTypeNode") {
    return `ReadonlyArray<${toNativeTypeScriptType(formatTypeNode(annotation.elementType))}>`;
  }
  if (
    annotation?.kind === "TypeReferenceNode" &&
    ["Array", "ReadonlyArray"].includes(annotation.name.name) &&
    annotation.typeArgs?.[0]
  ) {
    return `ReadonlyArray<${toNativeTypeScriptType(formatTypeNode(annotation.typeArgs[0]))}>`;
  }
  if (
    declaration.kind !== "BindingDeclaration" ||
    declaration.init.kind !== "ArrayExpression"
  )
    return null;
  const elementTypes = [
    ...new Set(
      declaration.init.elements
        .map((element) => inferQuickExprType(element))
        .filter((type) => type !== "unknown" && type !== "Array<unknown>"),
    ),
  ];
  return `Array<${elementTypes.length ? elementTypes.join(" | ") : "unknown"}>`;
}

export function nativeArrayMemberHover(
  uri: string,
  objectToken: Token,
  memberToken: Token,
  declaration: BindingDeclaration | Parameter,
): Hover | null {
  const arrayType = arrayTypeForHover(declaration);
  if (!arrayType) return null;
  const owner = "__funkscript_hover_array";
  const probe = `declare const ${owner}: ${arrayType};\n${owner}.${memberToken.value};`;
  const filename = uri.startsWith("file:") ? fileURLToPath(uri) : uri;
  const native = hoverSymbolTypeScript7(
    `${filename}.ts`,
    probe,
    memberToken.value,
    { line: 1, character: owner.length + 1 },
  );
  if (!native || native.unresolved) return null;
  return nativePropertyHover(
    `${objectToken.value}.${memberToken.value}`,
    native.type,
    memberToken,
    [native.docs, native.tags].filter(Boolean).join("\n\n") || null,
  );
}

export function collapseNativeOverloads(type: string): {
  display: string;
  note: string | null;
} {
  const trimmed = type.trim();
  if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) {
    return { display: type, note: null };
  }
  const parts = splitTopLevel(trimmed.slice(1, -1).trim(), ";");
  if (parts.length <= 1) return { display: type, note: null };
  // Only call signatures overload; a record with several properties is not an
  // overload set and must keep its full shape.
  if (!parts.every((part) => /^(?:new\s+)?(?:<[^>]*>\s*)?\(/.test(part))) {
    return { display: type, note: null };
  }
  const remaining = parts.length - 1;
  return {
    display: `{ ${parts[0]}; … ${remaining} more overload${remaining === 1 ? "" : "s"} }`,
    note: `Native TypeScript · ${parts.length} overloads`,
  };
}

export function nativePropertyHover(
  name: string,
  type: string,
  token: Token,
  docs: string | null = null,
): Hover {
  const summary = collapseNativeOverloads(type);
  const documentation = [docs, summary.note ? `**${summary.note}**` : null]
    .filter(Boolean)
    .join("\n\n");
  return {
    contents: {
      kind: MarkupKind.Markdown,
      value: formatMarkdownHover(
        `${name}: ${formatTsTypeForFun(summary.display)}`,
        "property",
        name,
        documentation || null,
        undefined,
        type,
      ),
    },
    range: spanToRange(token.span),
  };
}
