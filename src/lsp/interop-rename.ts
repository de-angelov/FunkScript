import * as Effect from "effect/Effect";
import { existsSync } from "node:fs";
import { dirname, relative, resolve, sep as pathSeparator } from "node:path";
import { fileURLToPath } from "node:url";
import * as ts from "typescript71/ast";
import { createFileSystemLayer } from "typescript71/fs";
import {
  API,
  JsxEmit,
  SymbolFlags,
  type Checker,
  type Symbol,
} from "typescript71/sync";
import type {
  TextDocumentItem,
  TextEdit,
  WorkspaceEdit,
} from "vscode-languageserver/node";
import { isFunSourceFile } from "../compiler/modules/source-files.js";
import { isExpectedSyntaxError, isExpectedUriError } from "../errors.js";
import { moduleDocumentCandidates } from "./module-document.js";
import { type ParsedDocumentCache } from "./parsed-documents.js";
import { validateInteropRename } from "./interop-preflight.js";

type Doc = Pick<TextDocumentItem, "uri" | "text">;
type Exported = { name: string; line: number; character: number };

function positionAtOffset(
  lineStarts: readonly number[],
  offset: number,
): { line: number; character: number } {
  let low = 0;
  let high = lineStarts.length;
  while (low + 1 < high) {
    const mid = Math.floor((low + high) / 2);
    if ((lineStarts[mid] ?? 0) <= offset) low = mid;
    else high = mid;
  }
  return { line: low, character: offset - (lineStarts[low] ?? 0) };
}

/** Keep a native process available for fresh rename snapshots. */
export class InteropRenameSession {
  private api?: API | undefined;

  run<T>(rename: (api: API) => T): T | null {
    return Effect.runSync(
      Effect.try(() => rename((this.api ??= new API()))).pipe(
        Effect.catch(() => {
          this.dispose();
          return Effect.succeed(null);
        }),
      ),
    );
  }

  dispose(): void {
    const api = this.api;
    this.api = undefined;
    api?.close();
  }
}

/** An unaliased import can follow star exports, but named exports keep their public name. */
function followsRenamedBinding(
  symbol: Symbol | undefined,
  checker: Checker,
  renamed: ReadonlySet<number>,
): boolean {
  const seen = new Set<number>();
  while (symbol && !seen.has(symbol.id)) {
    if (renamed.has(symbol.id)) return true;
    seen.add(symbol.id);
    if (!(symbol.flags & SymbolFlags.Alias)) return false;
    const declaration = symbol.declarations[0]?.resolve();
    if (
      !declaration ||
      !ts.isImportSpecifier(declaration) ||
      declaration.propertyName
    )
      return false;
    symbol = checker.getImmediateAliasedSymbol(symbol);
  }
  return false;
}

function tryFilePathFromUri(uri: string): string | undefined {
  return Effect.runSync(
    Effect.try({
      try: () => resolve(fileURLToPath(uri)),
      catch: (error) => error,
    }).pipe(
      Effect.catchIf(isExpectedUriError, () => Effect.succeed(undefined)),
    ),
  );
}

/** Collect exported bindings; the FunkScript rename has already resolved aliases. */
function exportsOf(
  doc: Doc,
  cache: ParsedDocumentCache,
): Exported[] | undefined {
  const ast = Effect.runSync(
    Effect.try({
      try: () => cache.get(doc).ast,
      catch: (error) => error,
    }).pipe(
      Effect.catchIf(isExpectedSyntaxError, () => Effect.succeed(undefined)),
    ),
  );
  if (!ast) return undefined;
  const result: Exported[] = [];
  const add = (id: {
    name: string;
    span: { start: { line: number; column: number } };
  }) =>
    result.push({
      name: id.name,
      line: id.span.start.line - 1,
      character: id.span.start.column - 1,
    });
  for (const item of ast.body) {
    if (
      item.kind === "ExportDeclaration" &&
      "id" in item.declaration &&
      "name" in item.declaration.id
    )
      add(item.declaration.id);
    if (item.kind === "ExportFromDeclaration")
      for (const spec of item.specifiers) add(spec.local);
  }
  return result;
}

/** Resolve TypeScript references using declaration stubs, without writing generated files. */
type TargetStub = { file: string; name: string };
type FunStubResult = {
  texts: Map<string, string>;
  stubs: Map<string, string>;
  targets: TargetStub[];
};

function buildFunStubs(
  fun: Doc[],
  edit: WorkspaceEdit,
  oldName: string,
  cache: ParsedDocumentCache,
): FunStubResult | null {
  const texts = new Map<string, string>();
  const stubs = new Map<string, string>();
  const targets: TargetStub[] = [];
  for (const doc of fun) {
    if (!doc.uri.startsWith("file:")) continue;
    const file = tryFilePathFromUri(doc.uri);
    if (!file || !isFunSourceFile(file)) continue;
    const exported = exportsOf(doc, cache);
    if (!exported) {
      if (doc.text.includes(oldName)) return null;
      continue;
    }
    const stub = file + ".d.ts";
    let content = "";
    const seen = new Set<string>();
    for (const symbol of exported) {
      if (seen.has(symbol.name)) return null;
      seen.add(symbol.name);
      content += `export declare const ${symbol.name}: any;\nexport type ${symbol.name} = any;\n`;
      if (
        edit.changes?.[doc.uri]?.some(
          (change) =>
            change.range.start.line === symbol.line &&
            change.range.start.character === symbol.character,
        )
      ) {
        targets.push({ file: stub, name: symbol.name });
      }
    }
    texts.set(stub, content);
    stubs.set(file, stub);
  }
  return { texts, stubs, targets };
}

function findSingleRootTsConfig(roots: string[]): string | undefined {
  if (roots.length !== 1) return undefined;
  const root = roots[0] ?? process.cwd();
  for (let directory = root; ; directory = dirname(directory)) {
    const candidate = resolve(directory, "tsconfig.json");
    if (existsSync(candidate)) return candidate;
    if (dirname(directory) === directory) return undefined;
  }
}

function createInteropResolver(
  api: API,
  compilerOptions: Record<string, unknown>,
  roots: string[],
  stubs: ReadonlyMap<string, string>,
  defaultResolver: ReturnType<API["createModuleResolver"]>,
) {
  return api.createModuleResolver(compilerOptions, {
    resolveModuleName: (name, directory, mode, options) => {
      const normal = defaultResolver.resolveModuleName(
        name,
        directory,
        mode,
        options,
      ).resolvedModule;
      if (normal) {
        for (const root of roots) {
          const view = resolve(root, ".funkscript/types");
          const child = relative(view, normal.resolvedFileName);
          if (
            !child ||
            child === ".." ||
            child.startsWith(`..${pathSeparator}`)
          )
            continue;
          const source = resolve(
            root,
            child
              .replace(/\.d\.(funx?)\.ts$/, ".$1")
              .replace(/\.tsx$/, ".funx")
              .replace(/\.ts$/, ".fun"),
          );
          const stub = stubs.get(source);
          if (stub) return { resolvedFileName: stub };
        }
        return {
          resolvedFileName: normal.resolvedFileName,
          packageId: normal.packageId,
        };
      }
      if (!name.startsWith(".")) return undefined;
      const base = resolve(directory, name);
      const stem = base.replace(/\.(?:js|jsx)$/, "");
      const candidates = moduleDocumentCandidates(base, stem);
      const matches = [...new Set(candidates)].filter((file) =>
        stubs.has(file),
      );
      return matches.length === 1 && matches[0] !== undefined
        ? { resolvedFileName: stubs.get(matches[0])! }
        : undefined;
    },
  });
}

function computeInteropReplacement(
  node: ts.Node,
  isRenamedSymbol: boolean,
  oldName: string,
  newName: string,
): string {
  if (oldName === newName) return newName;
  if (ts.isBindingElement(node.parent) && !node.parent.propertyName) {
    return `${newName}: ${oldName}`;
  }
  if (ts.isShorthandPropertyAssignment(node.parent)) {
    return isRenamedSymbol
      ? `${newName}: ${oldName}`
      : `${oldName}: ${newName}`;
  }
  if (ts.isExportSpecifier(node.parent) && !node.parent.propertyName) {
    return `${newName} as ${oldName}`;
  }
  return newName;
}

function hasIdentifierCollision(
  text: string | undefined,
  newName: string,
): boolean {
  const scanner = ts.createScanner(true, ts.LanguageVariant.Standard, text);
  for (
    let token = scanner.scan();
    token !== ts.SyntaxKind.EndOfFile;
    token = scanner.scan()
  ) {
    if (
      token === ts.SyntaxKind.Identifier &&
      scanner.getTokenValue() === newName
    ) {
      return true;
    }
  }
  return false;
}

export function renameInterop(
  fun: Doc[],
  interop: Doc[],
  edit: WorkspaceEdit,
  oldName: string,
  newName: string,
  roots: string[],
  session: InteropRenameSession,
  cache: ParsedDocumentCache,
): WorkspaceEdit | null {
  if (!interop.length) return edit;
  const built = buildFunStubs(fun, edit, oldName, cache);
  if (!built || !built.targets.length) return built ? edit : null;
  const { texts, stubs, targets } = built;

  const originalPaths = new Map<string, string>();
  for (const doc of interop) {
    const file = tryFilePathFromUri(doc.uri);
    if (!file) return null;
    texts.set(file, doc.text);
    originalPaths.set(file, doc.uri);
  }

  return session.run((api) => {
    const configPath = findSingleRootTsConfig(roots);
    const config = configPath ? api.parseConfigFile(configPath) : undefined;
    if (config?.errors.length) return null;
    const compilerOptions = {
      ...config?.options,
      allowJs: true,
      noEmit: true,
      jsx: config?.options.jsx ?? JsxEmit.Preserve,
      allowArbitraryExtensions: true,
    };

    return Effect.runSync(
      Effect.scoped(
        Effect.gen(function* () {
          const defaultResolver = yield* Effect.acquireRelease(
            Effect.sync(() => api.createModuleResolver(compilerOptions)),
            (r) => Effect.sync(() => r.dispose()),
          );
          const resolver = yield* Effect.acquireRelease(
            Effect.sync(() =>
              createInteropResolver(
                api,
                compilerOptions,
                roots,
                stubs,
                defaultResolver,
              ),
            ),
            (r) => Effect.sync(() => r.dispose()),
          );
          const snapshot = yield* Effect.acquireRelease(
            Effect.sync(() =>
              api.createSnapshot({
                fileSystem: createFileSystemLayer([...texts]),
                createPrograms: [
                  {
                    rootFiles: [...texts.keys()],
                    compilerOptions,
                    options: { moduleResolver: resolver },
                  },
                ],
              }),
            ),
            (s) => Effect.sync(() => s.dispose()),
          );

          const program = snapshot.operation.createdPrograms[0];
          const project = snapshot.getProject(program.id);
          if (!project) return null;
          const { checker, languageService } = project;
          const stubFiles = new Set(stubs.values());
          if (
            !validateInteropRename(program, {
              files: new Map(
                [...originalPaths.keys()].map((file) => [
                  file,
                  texts.get(file)!,
                ]),
              ),
              oldName,
              stubFiles,
              resolveModule: (name, file, specifier) =>
                specifier
                  ? program.getResolvedModuleFromModuleSpecifier(
                      specifier,
                      file,
                    )?.resolvedFileName
                  : resolver.resolveModuleName(name, dirname(file), undefined, {
                      snapshot,
                    }).resolvedModule?.resolvedFileName,
            })
          )
            return null;

          const names: ts.Identifier[] = [];
          const renamed = new Set<number>();
          for (const target of targets) {
            const file = program.getSourceFile(target.file);
            if (!file) return null;
            const before = names.length;
            for (const statement of file.statements) {
              const name = ts.isTypeAliasDeclaration(statement)
                ? statement.name
                : ts.isVariableStatement(statement)
                  ? statement.declarationList.declarations[0]?.name
                  : undefined;
              if (!name || !ts.isIdentifier(name) || name.text !== target.name)
                continue;
              const symbol = checker.getSymbolAtLocation(name);
              if (!symbol) return null;
              names.push(name);
              renamed.add(symbol.id);
            }
            if (names.length - before !== 2) return null;
          }
          if (!names.length) return null;

          const additions: Record<string, TextEdit[]> = {};
          const used = new Map<string, string>();
          const lineStartsByFile = new Map<string, readonly number[]>();
          for (const name of names) {
            const groups = languageService.getReferencedSymbolsForNode(
              name,
              name.getStart(),
            );
            if (!groups.length) return null;
            for (const { definition, symbol, references } of groups) {
              if (!symbol) return null;
              const declaration = definition.resolve();
              if (!declaration) return null;
              const namedExport =
                ts.isExportSpecifier(declaration) &&
                !declaration.propertyName &&
                followsRenamedBinding(
                  checker.getImmediateAliasedSymbol(symbol),
                  checker,
                  renamed,
                )
                  ? declaration.name
                  : undefined;
              if (
                !namedExport &&
                !followsRenamedBinding(symbol, checker, renamed)
              )
                continue;
              for (const reference of references) {
                const file = resolve(reference.path);
                if (stubFiles.has(file)) continue;
                const node = reference.resolve();
                if (!node) return null;
                if (
                  namedExport &&
                  (reference.path !== definition.path ||
                    node.getStart() !== namedExport.getStart())
                )
                  continue;
                const uri = originalPaths.get(file);
                if (!uri) return null;
                if (
                  (!ts.isIdentifier(node) && !ts.isStringLiteral(node)) ||
                  node.text !== oldName
                )
                  return null;

                const quoted = ts.isStringLiteral(node);
                const start = node.getStart() + Number(quoted);
                const end = node.end - Number(quoted);
                const replacement = computeInteropReplacement(
                  node,
                  renamed.has(symbol.id),
                  oldName,
                  newName,
                );
                const key = `${uri}:${start}:${end}`;
                const previous = used.get(key);
                if (previous !== undefined) {
                  if (previous !== replacement) return null;
                  continue;
                }
                used.set(key, replacement);
                let lines = lineStartsByFile.get(file);
                if (!lines) {
                  lines = ts.computeLineStarts(texts.get(file)!);
                  lineStartsByFile.set(file, lines);
                }
                (additions[uri] ??= []).push({
                  range: {
                    start: positionAtOffset(lines, start),
                    end: positionAtOffset(lines, end),
                  },
                  newText: replacement,
                });
              }
            }
          }
          if (oldName !== newName) {
            for (const uri of Object.keys(additions)) {
              if (
                hasIdentifierCollision(
                  texts.get(resolve(fileURLToPath(uri))),
                  newName,
                )
              ) {
                return null;
              }
            }
          }
          return { ...edit, changes: { ...edit.changes, ...additions } };
        }),
      ),
    );
  });
}
