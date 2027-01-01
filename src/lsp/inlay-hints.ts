import * as Effect from "effect/Effect";
import { fileURLToPath } from "node:url";
import * as ts from "typescript71/ast";
import {
  type Checker,
  SignatureKind,
  TypeFormatFlags,
} from "typescript71/sync";
import {
  type InlayHint,
  InlayHintKind,
  type Position,
  type Range,
} from "vscode-languageserver/node";
import type { Program, FunctionExpression } from "../ast/types.js";
import { walkAst } from "../ast/walk.js";
import { compileString } from "../compiler.js";
import { isExpectedSyntaxError } from "../errors.js";
import { TypeScriptCompilationContext } from "../compiler/typescript-context.js";
import {
  editorProbeFiles,
  inspectEditorTypeScript,
} from "./typescript7-probe.js";
import {
  importDeclarationsText,
  resolveImportSources,
  sourcesFromDocuments,
} from "./import-sources.js";
import {
  compilationSignature,
  getParsedDocument,
  type ParsedDocumentCache,
} from "./parsed-documents.js";
import { createTextDocument } from "./text-document.js";

function isInsideRange(pos: Position, range?: Range): boolean {
  if (!range) return true;
  if (pos.line < range.start.line || pos.line > range.end.line) return false;
  if (pos.line === range.start.line && pos.character < range.start.character)
    return false;
  if (pos.line === range.end.line && pos.character > range.end.character)
    return false;
  return true;
}

function cleanTypeString(typeStr: string): string {
  // Collapse whitespace and long newlines
  return typeStr.replace(/\s+/g, " ").trim();
}

function shouldSkipType(typeStr: string): boolean {
  return (
    !typeStr ||
    typeStr === "unknown" ||
    typeStr === "any" ||
    typeStr === "never" ||
    typeStr === "void"
  );
}

function pickTsDeclByPosition(
  matches: ts.VariableDeclaration[] | undefined,
  sourceFile: ts.SourceFile,
  targetLine: number,
  targetChar: number,
): ts.VariableDeclaration | undefined {
  if (!matches || matches.length === 0) return undefined;
  if (matches.length === 1) return matches[0];
  let best = matches[0];
  let bestLineDiff = Infinity;
  let bestCharDiff = Infinity;
  for (const candidate of matches) {
    const pos = sourceFile.getLineAndCharacterOfPosition(
      candidate.name.getStart(sourceFile),
    );
    const lineDiff = Math.abs(pos.line - targetLine);
    const charDiff = Math.abs(pos.character - targetChar);
    if (
      lineDiff < bestLineDiff ||
      (lineDiff === bestLineDiff && charDiff < bestCharDiff)
    ) {
      best = candidate;
      bestLineDiff = lineDiff;
      bestCharDiff = charDiff;
    }
  }
  return best;
}

function indexVariables(sourceFile: ts.SourceFile) {
  const tsVars = new Map<string, ts.VariableDeclaration[]>();
  const visitTs = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      const list = tsVars.get(node.name.text) ?? [];
      list.push(node);
      tsVars.set(node.name.text, list);
    }
    node.forEachChild(visitTs);
  };
  visitTs(sourceFile);

  return tsVars;
}

function resolveBindingType(
  checker: Checker,
  declaration: ts.VariableDeclaration,
): string | undefined {
  const symbol = checker.getSymbolAtLocation(declaration.name);
  if (!symbol) return;
  const type = checker.getTypeOfSymbolAtLocation(symbol, declaration.name);
  return checker.typeToString(
    type,
    declaration.name,
    TypeFormatFlags.NoTruncation,
  );
}

function resolveReturnType(
  checker: Checker,
  declaration: ts.VariableDeclaration,
): string | undefined {
  if (!declaration.initializer) return;
  // Effect.fn wraps the function, so inspect its call signature.
  const type = checker.getTypeAtLocation(declaration.name);
  const signature = checker.getSignaturesOfType(type, SignatureKind.Call)[0];
  if (!signature) return;
  return checker.typeToString(
    checker.getReturnTypeOfSignature(signature),
    declaration.initializer,
    TypeFormatFlags.NoTruncation,
  );
}

function returnTypeOffset(
  source: string,
  fn: FunctionExpression,
): number | undefined {
  const start = fn.params.at(-1)?.span.end.offset ?? fn.span.start.offset;
  const close = source.indexOf(")", start);
  if (close >= 0 && close < fn.body.span.start.offset) return close + 1;
}

function createTypeHint(
  position: Position,
  type: string,
  range?: Range,
): InlayHint | undefined {
  const text = cleanTypeString(type);
  if (shouldSkipType(text) || !isInsideRange(position, range)) return;
  return {
    position,
    label: `: ${text}`,
    kind: InlayHintKind.Type,
    paddingLeft: false,
    paddingRight: false,
  };
}

function collectInlayHints(
  program: Program,
  source: string,
  uri: string,
  sourceFile: ts.SourceFile,
  checker: Checker,
  range?: Range,
): InlayHint[] {
  const variables = indexVariables(sourceFile);
  const doc = createTextDocument(source, uri);
  const hints: InlayHint[] = [];
  const scopes = new WeakMap<object, ts.Node>();
  walkAst(program, (node, parent) => {
    const scope = parent && scopes.get(parent);
    if (scope) scopes.set(node, scope);
    if (
      node.kind !== "BindingDeclaration" &&
      node.kind !== "EffectBindStatement"
    )
      return;
    if (
      node.id.kind !== "Identifier" ||
      (node.kind === "BindingDeclaration" && node.typeAnnotation)
    )
      return;
    const matches = variables.get(node.id.name);
    const candidates = scope
      ? matches?.filter(
          (item) =>
            item.getStart(sourceFile) >= scope.getStart(sourceFile) &&
            item.end <= scope.end,
        )
      : matches;
    const { start, end } = node.id.span;
    const declaration = pickTsDeclByPosition(
      candidates,
      sourceFile,
      start.line - 1,
      start.column - 1,
    );
    if (!declaration) return;
    if (node.kind === "BindingDeclaration" && declaration.initializer)
      scopes.set(node, declaration.initializer);

    const fn =
      node.kind === "BindingDeclaration" &&
      node.init.kind === "FunctionExpression"
        ? node.init
        : undefined;
    if (fn?.returnType) return;
    const offset = fn ? returnTypeOffset(source, fn) : end.offset;
    if (offset === undefined) return;
    const type = fn
      ? resolveReturnType(checker, declaration)
      : resolveBindingType(checker, declaration);
    if (!type) return;
    const hint = createTypeHint(doc.positionAt(offset), type, range);
    if (hint) hints.push(hint);
  });
  return hints;
}

export function findInlayHints(
  source: string,
  uri: string,
  range?: Range,
  cache?: ParsedDocumentCache,
  documents: ReadonlyArray<{ uri: string; text: string }> = [],
): InlayHint[] {
  if (!source || source.trim().length === 0) return [];

  let program: Program;
  try {
    const parsed = getParsedDocument(source, uri, cache);
    if (!parsed.ast) return [];
    program = parsed.ast;
  } catch (error) {
    if (!isExpectedSyntaxError(error)) throw error;
    return [];
  }

  const filename = uri.startsWith("file:") ? fileURLToPath(uri) : uri;
  const { imports } = resolveImportSources(cache, uri, {
    filename,
    source,
    importDeclarations: importDeclarationsText(source, program),
    openSources: sourcesFromDocuments(documents),
  });
  const { virtualSources, auxiliary } = imports;
  const context = new TypeScriptCompilationContext(filename);
  const signature = compilationSignature(source, virtualSources);
  let generated: string;
  try {
    const cached = cache?.getCompiled(uri, signature);
    if (cached) {
      generated = cached.typescript;
    } else {
      const result = Effect.runSync(
        compileString(source, filename, {
          maxMatchDepth: 0,
          context,
          sourcemap: false,
          virtualSources,
          probeSources: { virtualSources, auxiliary },
        }),
      );
      cache?.setCompiled(uri, signature, result);
      generated = result.typescript;
    }
  } catch (error) {
    if (!isExpectedSyntaxError(error)) throw error;
    return [];
  }

  const file = context.getNormalizedFilename();
  const files = editorProbeFiles(file, generated);
  for (const [auxiliaryFile, auxiliarySource] of auxiliary)
    files.set(auxiliaryFile, auxiliarySource);
  return (
    inspectEditorTypeScript(
      file,
      files,
      {
        jsx: file.endsWith(".tsx"),
        nodeImportsFrom: generated,
      },
      (sourceFile, checker) =>
        collectInlayHints(program, source, uri, sourceFile, checker, range),
    ) ?? []
  );
}
