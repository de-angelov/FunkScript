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
import {
  createTextDocument,
  lineLengthAt,
  lineTextAt,
} from "./text-document.js";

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
  let existingImport: ImportDeclaration | undefined;
  for (const entry of program.body) {
    const decl = entry.kind === "ExportDeclaration" ? entry.declaration : entry;
    if (decl.kind === "ImportDeclaration") {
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

  const actions: CodeAction[] = [];

  if (
    existingImport &&
    !hasImportComments(source, existingImport) &&
    existingImport.specifiers.length > 0
  ) {
    // Extend a compatible import from the same package entry point.
    const currentSpecs = existingImport.specifiers.map(formatImportSpecifier);
    const updatedSpecs = [...new Set([...currentSpecs, symbolName])].sort();
    const newText = `import { ${updatedSpecs.join(", ")} } from ${existingImport.source.raw}`;

    actions.push({
      title: `Add import { ${symbolName} } from ${JSON.stringify(targetSource)}`,
      kind: CodeActionKind.QuickFix,
      isPreferred: true,
      edit: {
        changes: {
          [uri]: [
            {
              range: {
                start: {
                  line: existingImport.span.start.line - 1,
                  character: existingImport.span.start.column - 1,
                },
                end: {
                  line: existingImport.span.end.line - 1,
                  character: existingImport.span.end.column - 1,
                },
              },
              newText,
            },
          ],
        },
      },
    });
  } else {
    // Insert new import line at top
    let insertLine = 0;
    const doc = createTextDocument(source, uri);

    // If other imports exist, insert after the last import
    let lastImportLine = -1;
    for (const entry of program.body) {
      if (entry.kind === "ImportDeclaration") {
        lastImportLine = Math.max(lastImportLine, entry.span.end.line - 1);
      }
    }

    if (lastImportLine !== -1) {
      insertLine = lastImportLine + 1;
    }

    const newText = `import { ${symbolName} } from ${JSON.stringify(targetSource)}\n`;

    actions.push({
      title: `Add import { ${symbolName} } from ${JSON.stringify(targetSource)}`,
      kind: CodeActionKind.QuickFix,
      isPreferred: true,
      edit: {
        changes: {
          [uri]: [
            {
              range: {
                start: { line: insertLine, character: 0 },
                end: { line: insertLine, character: 0 },
              },
              newText:
                lastImportLine === -1 &&
                (lineTextAt(doc, 0) ?? "").startsWith("//")
                  ? "\n" + newText
                  : newText,
            },
          ],
        },
      },
    });
  }

  return actions;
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

function importReferences(program: Program) {
  const usages = new Set<string>();
  const local = localBindings(program);
  walkAst(program, (node, parent, key) => {
    if (node.kind === "ImportDeclaration") return false;
    if ("code" in node) {
      // TypeScript escapes are opaque to the FunkScript AST. Keep potential
      // references, including those in template substitutions and type syntax.
      for (const match of node.code.matchAll(
        /[$_\p{ID_Start}][$\p{ID_Continue}]*/gu,
      ))
        usages.add(match[0]);
      return false;
    }
    if (node.kind !== "Identifier" && node.kind !== "UpperIdentifier") return;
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

  const usages = importReferences(program);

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

    if (usedSpecs.length === 0) {
      // Entire import declaration is unused: delete the whole line
      const hasNextLine = declEndLine + 1 < doc.lineCount;
      const deleteRange = {
        start: { line: declStartLine, character: 0 },
        end: hasNextLine
          ? { line: declEndLine + 1, character: 0 }
          : {
              line: declEndLine,
              character: lineLengthAt(doc, declEndLine) ?? 0,
            },
      };

      organizeEdits.push({ range: deleteRange, newText: "" });

      if (isTargeted) {
        actions.push({
          title: `Remove unused import from "${getImportSource(decl)}"`,
          kind: CodeActionKind.QuickFix,
          isPreferred: true,
          edit: {
            changes: { [uri]: [{ range: deleteRange, newText: "" }] },
          },
        });
      }
    } else {
      // Partially unused: rewrite specifier list
      const updatedSpecs = usedSpecs.map(formatImportSpecifier);
      const typeOnlyDecl = decl.isTypeOnly ? "type " : "";
      const newText = `import ${typeOnlyDecl}{ ${updatedSpecs.join(", ")} } from ${decl.source.raw}`;
      const editRange = {
        start: {
          line: declStartLine,
          character: decl.span.start.column - 1,
        },
        end: {
          line: declEndLine,
          character: decl.span.end.column - 1,
        },
      };

      organizeEdits.push({ range: editRange, newText });

      if (isTargeted) {
        const unusedNames = unusedSpecs.map((s) => s.local.name).join(", ");
        actions.push({
          title: `Remove unused import '${unusedNames}'`,
          kind: CodeActionKind.QuickFix,
          isPreferred: true,
          edit: {
            changes: { [uri]: [{ range: editRange, newText }] },
          },
        });
      }
    }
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
