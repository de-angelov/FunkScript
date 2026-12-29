import * as ts from "typescript71/ast";
import { API } from "typescript71/sync";
import { spanToRange } from "./definition.js";
import { localBindings } from "../ast/local-bindings.js";
import { walkAst } from "../ast/walk.js";
import { hasModuleBinding } from "../ast/bindings.js";
import { EFFECT_MODULE_EXPORTS } from "../effect-modules.js";
import {
  CodeActionKind,
  type CodeAction,
  type Range,
  type TextEdit,
} from "vscode-languageserver/node";
import type {
  ImportDeclaration,
  ImportSpecifier,
  Program,
} from "../ast/types.js";
import { isExpectedSyntaxError } from "../errors.js";
import { COMPANION_IMPORT_SOURCE } from "../compiler/pipelines/catalog.js";
import { TokenType, type Token } from "../lexer/tokens.js";
import { extractComments } from "../formatter/comments.js";
import {
  getParsedDocument,
  type ParsedDocumentCache,
} from "./parsed-documents.js";
import { createTextDocument, lineLengthAt } from "./text-document.js";

function hasImportComments(source: string, decl: ImportDeclaration): boolean {
  const lineEnd = source.indexOf("\n", decl.span.end.offset);
  return (
    extractComments(
      source.slice(
        decl.span.start.offset,
        lineEnd < 0 ? source.length : lineEnd,
      ),
    ).length > 0
  );
}

function getImportSource(decl: ImportDeclaration): string {
  return decl.source.raw.replace(/^["']|["']$/g, "");
}

function formatImportSpecifier(spec: ImportSpecifier): string {
  const typePrefix = spec.isTypeOnly ? "type " : "";
  const binding =
    spec.imported.name === spec.local.name
      ? spec.imported.name
      : `${spec.imported.name} as ${spec.local.name}`;
  return `${typePrefix}${binding}`;
}

type ImportAnalysis = { tokens: Token[]; program: Program };

function analyzeImports(
  source: string,
  uri: string,
  cache?: ParsedDocumentCache,
): ImportAnalysis | undefined {
  if (!source.trim()) return undefined;
  const parsed = getParsedDocument(source, uri, cache);
  return parsed.tokens && parsed.ast
    ? { tokens: parsed.tokens, program: parsed.ast }
    : undefined;
}

/** Compute both import actions from a single request-scoped parse. */
export function findImportCodeActions(
  source: string,
  uri: string,
  range: Range,
  cache?: ParsedDocumentCache,
): CodeAction[] {
  const analysis = analyzeImports(source, uri, cache);
  if (!analysis) return [];
  const actions: CodeAction[] = [];
  for (const find of [autoImportActions, removeUnusedImportActions]) {
    try {
      actions.push(...find(source, uri, range, analysis));
    } catch (error) {
      if (!isExpectedSyntaxError(error)) throw error;
    }
  }
  return actions;
}

export function findAutoImportCodeActions(
  source: string,
  uri: string,
  range: Range,
): CodeAction[] {
  const analysis = analyzeImports(source, uri);
  return analysis ? autoImportActions(source, uri, range, analysis) : [];
}

function importFix(uri: string, title: string, edit: TextEdit): CodeAction {
  return {
    title,
    kind: CodeActionKind.QuickFix,
    isPreferred: true,
    edit: { changes: { [uri]: [edit] } },
  };
}

function replaceSpecifiers(decl: ImportDeclaration, names: string[]): TextEdit {
  const prefix = decl.isTypeOnly ? "import type" : "import";
  return {
    range: spanToRange(decl.span),
    newText: `${prefix} { ${names.join(", ")} } from ${decl.source.raw}`,
  };
}

function autoImportActions(
  source: string,
  uri: string,
  range: Range,
  { tokens, program }: ImportAnalysis,
): CodeAction[] {
  // Find identifier token under cursor/range
  const targetToken = tokens.find((t) => {
    if (
      t.type !== TokenType.IDENTIFIER &&
      t.type !== TokenType.UPPER_IDENTIFIER
    ) {
      return false;
    }
    const line = t.span.start.line - 1;
    const col = t.span.start.column - 1;
    const endCol = t.span.end.column - 1;
    return (
      range.start.line === line &&
      range.start.character >= col &&
      range.start.character <= endCol
    );
  });

  if (!targetToken) return [];
  const symbolName = targetToken.value;

  const targetSource = Object.hasOwn(COMPANION_IMPORT_SOURCE, symbolName)
    ? COMPANION_IMPORT_SOURCE[symbolName]
    : EFFECT_MODULE_EXPORTS.has(symbolName)
      ? "effect"
      : undefined;
  if (!targetSource) return [];

  if (
    tokens[tokens.indexOf(targetToken) - 1]?.type === TokenType.DOT ||
    hasModuleBinding(program.body, symbolName)
  )
    return [];
  let insertLine = 0;
  let existingImport: ImportDeclaration | undefined;
  for (const entry of program.body) {
    const decl = entry.kind === "ExportDeclaration" ? entry.declaration : entry;
    if (decl.kind === "ImportDeclaration") {
      insertLine = Math.max(insertLine, decl.span.end.line);
      if (
        getImportSource(decl) === targetSource &&
        !decl.isTypeOnly &&
        !decl.isSideEffect &&
        !decl.defaultBinding &&
        !decl.namespaceBinding
      )
        existingImport = decl;
    } else if (
      (decl.kind === "SchemaDeclaration" ||
        decl.kind === "ServiceDeclaration" ||
        decl.kind === "ErrorDeclaration") &&
      decl.id.name === symbolName
    )
      return [];
  }

  const spec = `{ ${symbolName} } from ${JSON.stringify(targetSource)}`;
  let edit: TextEdit;
  if (
    existingImport &&
    existingImport.specifiers.length &&
    !hasImportComments(source, existingImport)
  ) {
    const current = existingImport.specifiers.map(formatImportSpecifier);
    edit = replaceSpecifiers(existingImport, [...current, symbolName].sort());
  } else {
    const position = { line: insertLine, character: 0 };
    const prefix = !insertLine && source.startsWith("//") ? "\n" : "";
    edit = {
      range: { start: position, end: position },
      newText: `${prefix}import ${spec}\n`,
    };
  }
  return [importFix(uri, `Add import ${spec}`, edit)];
}

export function findRemoveUnusedImportsCodeActions(
  source: string,
  uri: string,
  range: Range,
): CodeAction[] {
  const analysis = analyzeImports(source, uri);
  return analysis
    ? removeUnusedImportActions(source, uri, range, analysis)
    : [];
}

let embeddedParser: API | undefined;
function collectEmbeddedNames(code: string, usages: Set<string>, jsx: boolean) {
  embeddedParser ??= new API();
  const retained = embeddedParser.createSourceFile(
    jsx ? "embedded.tsx" : "embedded.ts",
    code,
  );
  try {
    const visit = (node: ts.Node): void => {
      if (ts.isIdentifier(node)) usages.add(node.text);
      else
        for (const child of node.getChildren(retained.sourceFile)) visit(child);
    };
    visit(retained.sourceFile);
  } finally {
    retained.dispose();
  }
}

function importReferences(program: Program, jsx: boolean) {
  const usages = new Set<string>();
  const local = localBindings(program);
  walkAst(program, (node, parent, key) => {
    if (node.kind === "ImportDeclaration") return false;
    if ("code" in node) {
      collectEmbeddedNames(node.code, usages, jsx);
      return false;
    }
    if (node.kind !== "Identifier" && node.kind !== "UpperIdentifier") return;
    if (parent?.kind === "QualifiedTypeReferenceNode") {
      if (parent.parts[0] === node) usages.add(node.name);
      return;
    }
    if (
      parent &&
      ((parent.kind === "MemberExpression" && key === "property") ||
        (parent.kind === "FieldEntry" && key === "key") ||
        (parent.kind === "DotPathEntry" && key === "path") ||
        (parent.kind === "RecordPatternField" && key === "key") ||
        (key === "name" &&
          (parent.kind === "JSXAttribute" ||
            parent.kind === "RecordTypeField" ||
            parent.kind === "RecordFieldSchema" ||
            parent.kind === "VariantField" ||
            parent.kind === "ErrorField" ||
            parent.kind === "ServiceMember" ||
            parent.kind === "Parameter")))
    )
      return;
    if (
      parent?.kind === "TypeReferenceNode" ||
      !local(node.name, node.span.start.offset)
    )
      usages.add(node.name);
  });
  return usages;
}

function removeUnusedImportActions(
  source: string,
  uri: string,
  range: Range,
  { program }: ImportAnalysis,
): CodeAction[] {
  const importDecls: ImportDeclaration[] = [];
  for (const entry of program.body) {
    if (entry.kind === "ImportDeclaration") {
      importDecls.push(entry);
    }
  }

  if (importDecls.length === 0) return [];

  const usages = importReferences(program, uri.endsWith(".funx"));

  const doc = createTextDocument(source, uri);
  const actions: CodeAction[] = [];
  const organizeEdits: TextEdit[] = [];

  for (const decl of importDecls) {
    if (
      decl.isSideEffect ||
      decl.defaultBinding ||
      decl.namespaceBinding ||
      hasImportComments(source, decl)
    ) {
      continue;
    }

    const unusedSpecs = decl.specifiers.filter(
      (s) => !usages.has(s.local.name),
    );
    const usedSpecs = decl.specifiers.filter((s) => usages.has(s.local.name));

    if (unusedSpecs.length === 0) continue;

    const declStartLine = decl.span.start.line - 1;
    const declEndLine = decl.span.end.line - 1;
    const isTargeted =
      range.start.line >= declStartLine && range.end.line <= declEndLine;

    let edit: TextEdit;
    let title: string;
    if (!usedSpecs.length) {
      const end =
        declEndLine + 1 < doc.lineCount
          ? { line: declEndLine + 1, character: 0 }
          : {
              line: declEndLine,
              character: lineLengthAt(doc, declEndLine) ?? 0,
            };
      edit = {
        range: { start: { line: declStartLine, character: 0 }, end },
        newText: "",
      };
      title = `Remove unused import from "${getImportSource(decl)}"`;
    } else {
      edit = replaceSpecifiers(decl, usedSpecs.map(formatImportSpecifier));
      title = `Remove unused import '${unusedSpecs.map((s) => s.local.name).join(", ")}'`;
    }
    organizeEdits.push(edit);
    if (isTargeted) actions.push(importFix(uri, title, edit));
  }

  if (organizeEdits.length > 0) {
    actions.push({
      title: "Remove all unused imports",
      kind: CodeActionKind.SourceOrganizeImports,
      edit: {
        changes: { [uri]: organizeEdits },
      },
    });
  }

  return actions;
}
