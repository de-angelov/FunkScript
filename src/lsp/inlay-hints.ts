import * as Effect from "effect/Effect";
import { fileURLToPath } from "node:url";
import * as ts from "typescript71/ast";
import { SignatureKind, TypeFormatFlags } from "typescript71/sync";
import {
  type InlayHint,
  InlayHintKind,
  type Position,
  type Range,
} from "vscode-languageserver/node";
import type {
  BindingDeclaration,
  EffectBindStatement,
  Program,
} from "../ast/types.js";
import { compileString } from "../compiler.js";
import { isExpectedSyntaxError } from "../errors.js";
import { TypeScriptCompilationContext } from "../compiler/typescript-context.js";
import {
  editorProbeFiles,
  inspectEditorTypeScript,
} from "./typescript7-probe.js";
import {
  collectImportSources,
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
  const { virtualSources, auxiliary } = collectImportSources(
    filename,
    source,
    sourcesFromDocuments(documents),
  );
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
        reuseNativeProcess: cache !== undefined,
      },
      (sourceFile, checker) => {
        const checked = { checker, sourceFile };
        const tsVars = new Map<string, ts.VariableDeclaration[]>();
        const visitTs = (node: ts.Node) => {
          if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
            const list = tsVars.get(node.name.text) ?? [];
            list.push(node);
            tsVars.set(node.name.text, list);
          }
          node.forEachChild(visitTs);
        };
        visitTs(checked.sourceFile);

        const doc = createTextDocument(source, uri);
        const hints: InlayHint[] = [];

        const visitAst = (node: unknown, scope?: ts.Node): void => {
          if (!node || typeof node !== "object") return;
          if (Array.isArray(node)) {
            for (const item of node) visitAst(item, scope);
            return;
          }
          const n = node as Record<string, unknown>;
          let childScope = scope;
          const inScope = (matches: ts.VariableDeclaration[] | undefined) =>
            scope
              ? matches?.filter(
                  (candidate) =>
                    candidate.getStart(checked.sourceFile) >=
                      scope.getStart(checked.sourceFile) &&
                    candidate.end <= scope.end,
                )
              : matches;

          // 1. Top-level and local binding declarations
          if (n.kind === "BindingDeclaration") {
            const decl = node as BindingDeclaration;
            if (decl.id.kind === "Identifier" && !decl.typeAnnotation) {
              const name = decl.id.name;
              const tsDecl = pickTsDeclByPosition(
                inScope(tsVars.get(name)),
                checked.sourceFile,
                decl.id.span.start.line - 1,
                decl.id.span.start.column - 1,
              );
              if (tsDecl) {
                childScope = tsDecl.initializer ?? scope;
                if (decl.init.kind === "FunctionExpression") {
                  const func = decl.init;
                  if (!func.returnType && tsDecl.initializer) {
                    // Named Effect functions are emitted as Effect.fn(...) calls,
                    // so their initializer is not necessarily a function declaration.
                    const functionType = checked.checker.getTypeAtLocation(
                      tsDecl.name,
                    );
                    const sig = checked.checker.getSignaturesOfType(
                      functionType,
                      SignatureKind.Call,
                    )[0];
                    if (sig) {
                      const retType =
                        checked.checker.getReturnTypeOfSignature(sig);
                      const retTypeStr = cleanTypeString(
                        checked.checker.typeToString(
                          retType,
                          tsDecl.initializer,
                          TypeFormatFlags.NoTruncation,
                        ),
                      );
                      if (!shouldSkipType(retTypeStr)) {
                        let parenOffset = -1;
                        if (func.params.length > 0) {
                          const lastParam = func.params[func.params.length - 1];
                          const slice = source.slice(lastParam.span.end.offset);
                          const rel = slice.indexOf(")");
                          if (rel !== -1) {
                            parenOffset = lastParam.span.end.offset + rel + 1;
                          }
                        } else {
                          const slice = source.slice(func.span.start.offset);
                          const rel = slice.indexOf(")");
                          if (rel !== -1) {
                            parenOffset = func.span.start.offset + rel + 1;
                          }
                        }

                        if (parenOffset !== -1) {
                          const pos = doc.positionAt(parenOffset);
                          if (isInsideRange(pos, range)) {
                            hints.push({
                              position: pos,
                              label: `: ${retTypeStr}`,
                              kind: InlayHintKind.Type,
                              paddingLeft: false,
                              paddingRight: false,
                            });
                          }
                        }
                      }
                    }
                  }
                } else {
                  const sym = checked.checker.getSymbolAtLocation(tsDecl.name);
                  if (sym) {
                    const type = checked.checker.getTypeOfSymbolAtLocation(
                      sym,
                      tsDecl.name,
                    );
                    const typeStr = cleanTypeString(
                      checked.checker.typeToString(
                        type,
                        tsDecl.name,
                        TypeFormatFlags.NoTruncation,
                      ),
                    );
                    if (!shouldSkipType(typeStr)) {
                      const pos: Position = {
                        line: decl.id.span.end.line - 1,
                        character: decl.id.span.end.column - 1,
                      };
                      if (isInsideRange(pos, range)) {
                        hints.push({
                          position: pos,
                          label: `: ${typeStr}`,
                          kind: InlayHintKind.Type,
                          paddingLeft: false,
                          paddingRight: false,
                        });
                      }
                    }
                  }
                }
              }
            }
          }

          // 2. EffectBindStatement (user <- Effect.succeed(...))
          if (n.kind === "EffectBindStatement") {
            const bind = node as EffectBindStatement;
            if (bind.id.kind === "Identifier") {
              const name = bind.id.name;
              const tsDecl = pickTsDeclByPosition(
                inScope(tsVars.get(name)),
                checked.sourceFile,
                bind.id.span.start.line - 1,
                bind.id.span.start.column - 1,
              );
              if (tsDecl) {
                const sym = checked.checker.getSymbolAtLocation(tsDecl.name);
                if (sym) {
                  const type = checked.checker.getTypeOfSymbolAtLocation(
                    sym,
                    tsDecl.name,
                  );
                  const typeStr = cleanTypeString(
                    checked.checker.typeToString(
                      type,
                      tsDecl.name,
                      TypeFormatFlags.NoTruncation,
                    ),
                  );
                  if (!shouldSkipType(typeStr)) {
                    const pos: Position = {
                      line: bind.id.span.end.line - 1,
                      character: bind.id.span.end.column - 1,
                    };
                    if (isInsideRange(pos, range)) {
                      hints.push({
                        position: pos,
                        label: `: ${typeStr}`,
                        kind: InlayHintKind.Type,
                        paddingLeft: false,
                        paddingRight: false,
                      });
                    }
                  }
                }
              }
            }
          }

          for (const key of Object.keys(n)) {
            if (key === "span") continue;
            visitAst(n[key], childScope);
          }
        };

        visitAst(program);
        return hints;
      },
    ) ?? []
  );
}
