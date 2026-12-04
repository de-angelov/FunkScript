import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { dirname, relative, resolve, sep as pathSeparator } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
import {
  computeLineStarts,
  createScanner,
  LanguageVariant,
  SyntaxKind,
} from "typescript71/ast";
import type {
  TextDocumentItem,
  TextEdit,
  WorkspaceEdit,
} from "vscode-languageserver/node";
import { isExpectedSyntaxError, isExpectedUriError } from "../errors.js";
import { type ParsedDocumentCache } from "./parsed-documents.js";
import {
  InteropPreflightSession,
  type InteropRenamePreflightOptions,
} from "./interop-preflight.js";
import type {
  TypeScript7RenameOptions,
  TypeScript7RenameDocument,
} from "./typescript7-rename.js";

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
    if (lineStarts[mid] <= offset) low = mid;
    else high = mid;
  }
  return { line: low, character: offset - lineStarts[low] };
}

type ServiceState = {
  texts: Map<string, string>;
  options: ts.CompilerOptions;
  moduleHost: ts.ModuleResolutionHost;
  resolveModule: (
    name: string,
    containingFile: string,
  ) => ts.ResolvedModuleFull | undefined;
  currentDirectory: string;
};

/** Reuse TypeScript's parsed files, while taking a fresh, content-versioned view per request. */
export class InteropRenameSession {
  private readonly preflight = new InteropPreflightSession();
  private nativePlan?: TypeScript7RenameOptions;
  private state?: ServiceState;
  private projectVersion = 0;
  private snapshots = new Map<string, string | undefined>();
  private versions = new Map<string, string>();
  private service?: ts.LanguageService;

  private get current(): ServiceState {
    return this.state!;
  }

  takeNativePlan(): TypeScript7RenameOptions | undefined {
    const plan = this.nativePlan;
    this.nativePlan = undefined;
    return plan;
  }

  setNativePlan(plan: TypeScript7RenameOptions | undefined): void {
    this.nativePlan = plan;
  }

  isSafe(options: InteropRenamePreflightOptions): boolean {
    return this.preflight.check(options);
  }

  update(state: ServiceState): ts.LanguageService {
    this.state = state;
    this.projectVersion++;
    this.snapshots.clear();
    this.versions.clear();
    if (!this.service) {
      const read = (file: string): string | undefined => {
        file = resolve(file);
        if (!this.snapshots.has(file))
          this.snapshots.set(
            file,
            this.current.texts.get(file) ?? ts.sys.readFile(file),
          );
        return this.snapshots.get(file);
      };
      const host: ts.LanguageServiceHost & {
        hasInvalidatedResolutions: () => boolean;
      } = {
        getCompilationSettings: () => this.current.options,
        getScriptFileNames: () => [...this.current.texts.keys()],
        getScriptVersion: (file) => {
          file = resolve(file);
          if (!this.versions.has(file))
            this.versions.set(
              file,
              createHash("sha256")
                .update(read(file) ?? "")
                .digest("hex"),
            );
          return this.versions.get(file)!;
        },
        getScriptSnapshot: (file) => {
          const text = read(file);
          return text === undefined
            ? undefined
            : ts.ScriptSnapshot.fromString(text);
        },
        getProjectVersion: () => String(this.projectVersion),
        // A new file, removed file, changed tsconfig, or package update can alter resolution.
        hasInvalidatedResolutions: () => true,
        getCurrentDirectory: () => this.current.currentDirectory,
        getDefaultLibFileName: (opts) => ts.getDefaultLibFilePath(opts),
        fileExists: (file) => this.current.moduleHost.fileExists(file),
        readFile: (file) => this.current.moduleHost.readFile?.(file),
        directoryExists: (directory) =>
          this.current.moduleHost.directoryExists?.(directory) ?? true,
        getDirectories: (directory) =>
          this.current.moduleHost.getDirectories?.(directory) ?? [],
        resolveModuleNames: (names, containingFile) =>
          names.map((name) => this.current.resolveModule(name, containingFile)),
      };
      this.service = ts.createLanguageService(host);
    }
    return this.service;
  }

  dispose(): void {
    this.preflight.dispose();
    this.service?.dispose();
    this.service = undefined;
    this.state = undefined;
    this.snapshots.clear();
    this.versions.clear();
    this.nativePlan = undefined;
  }
}

/** Collect exported bindings; the FunkScript rename has already resolved aliases. */
function exportsOf(
  doc: Doc,
  cache: ParsedDocumentCache,
): Exported[] | undefined {
  try {
    const ast = cache.get(doc).ast;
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
  } catch (error) {
    if (!isExpectedSyntaxError(error)) throw error;
    return undefined;
  }
}

/** Resolve TypeScript references using declaration stubs, without writing generated files. */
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
  session.setNativePlan(undefined);
  if (!interop.length) return edit;
  const texts = new Map<string, string>();
  const stubs = new Map<string, string>();
  const targets: Array<{ file: string; offset: number }> = [];
  const originalPaths = new Map<string, string>();
  for (const doc of fun) {
    if (!doc.uri.startsWith("file:")) continue;
    let file: string;
    try {
      file = resolve(fileURLToPath(doc.uri));
    } catch (error) {
      if (!isExpectedUriError(error)) throw error;
      continue;
    }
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
      const offset = content.length + "export declare const ".length;
      content += `export declare const ${symbol.name}: any;\nexport type ${symbol.name} = any;\n`;
      if (
        edit.changes?.[doc.uri]?.some(
          (change) =>
            change.range.start.line === symbol.line &&
            change.range.start.character === symbol.character,
        )
      )
        targets.push({ file: stub, offset });
    }
    texts.set(stub, content);
    stubs.set(file, stub);
  }
  if (!targets.length) return edit;
  for (const doc of interop) {
    try {
      const file = resolve(fileURLToPath(doc.uri));
      texts.set(file, doc.text);
      originalPaths.set(file, doc.uri);
    } catch (error) {
      if (!isExpectedUriError(error)) throw error;
      return null;
    }
  }
  const configPath =
    roots.length === 1
      ? ts.findConfigFile(roots[0], ts.sys.fileExists)
      : undefined;
  const config = configPath
    ? ts.readConfigFile(configPath, ts.sys.readFile)
    : undefined;
  if (config?.error) return null;
  const parsed =
    configPath && config
      ? ts.parseJsonConfigFileContent(
          config.config,
          ts.sys,
          dirname(configPath),
        )
      : undefined;
  if (parsed?.errors.length) return null;
  const options: ts.CompilerOptions = {
    ...parsed?.options,
    allowJs: true,
    noEmit: true,
    allowArbitraryExtensions: true,
  };
  const moduleHost: ts.ModuleResolutionHost = {
    fileExists: (file) => texts.has(resolve(file)) || ts.sys.fileExists(file),
    readFile: (file) => texts.get(resolve(file)) ?? ts.sys.readFile(file),
    directoryExists: ts.sys.directoryExists,
    getDirectories: ts.sys.getDirectories,
    realpath: ts.sys.realpath,
    getCurrentDirectory: () => roots[0] ?? ts.sys.getCurrentDirectory(),
  };
  const moduleCache = ts.createModuleResolutionCache(
    roots[0] ?? ts.sys.getCurrentDirectory(),
    (file) => (ts.sys.useCaseSensitiveFileNames ? file : file.toLowerCase()),
    options,
  );
  const resolvedModules = new Map<string, ts.ResolvedModuleFull | undefined>();
  const resolveModuleUncached = (
    name: string,
    containingFile: string,
  ): ts.ResolvedModuleFull | undefined => {
    const normal = ts.resolveModuleName(
      name,
      containingFile,
      options,
      moduleHost,
      moduleCache,
    ).resolvedModule;
    if (normal) {
      const resolved = resolve(normal.resolvedFileName);
      for (const root of roots) {
        const view = resolve(root, ".funscript/types");
        const child = relative(view, resolved);
        if (child.startsWith("..") || !child) continue;
        const source = resolve(
          root,
          child
            .replace(/\.d\.(funx?)\.ts$/, ".$1")
            .replace(/\.tsx$/, ".funx")
            .replace(/\.ts$/, ".fun"),
        );
        const stub = stubs.get(source);
        if (stub)
          return { resolvedFileName: stub, extension: ts.Extension.Dts };
      }
      return normal;
    }
    if (!name.startsWith(".")) return undefined;
    const base = resolve(dirname(containingFile), name);
    const stem = base.replace(/\.(?:js|jsx)$/, "");
    const candidates = [
      base,
      ...[".fun", ".funx", ".funs"].map((ext) => stem + ext),
      ...["index.fun", "index.funx", "index.funs"].map((file) =>
        resolve(base, file),
      ),
    ];
    const matches = [...new Set(candidates)].filter((file) => stubs.has(file));
    return matches.length === 1
      ? {
          resolvedFileName: stubs.get(matches[0])!,
          extension: ts.Extension.Dts,
        }
      : undefined;
  };
  const resolveModule = (
    name: string,
    containingFile: string,
  ): ts.ResolvedModuleFull | undefined => {
    const key = `${containingFile}\0${name}`;
    if (!resolvedModules.has(key))
      resolvedModules.set(key, resolveModuleUncached(name, containingFile));
    return resolvedModules.get(key);
  };
  const service = session.update({
    texts,
    options,
    moduleHost,
    resolveModule,
    currentDirectory: roots[0] ?? ts.sys.getCurrentDirectory(),
  });
  // Fail closed on unsafe or unresolved TypeScript forms before applying edits.
  const interopFiles = new Map(
    [...originalPaths.keys()].map((file) => [file, texts.get(file)!]),
  );
  if (
    !session.isSafe({
      files: interopFiles,
      oldName,
      stubFiles: new Set(stubs.values()),
      resolveModule: (name, containingFile) =>
        resolveModule(name, containingFile)?.resolvedFileName,
    })
  )
    return null;
  const additions: Record<string, TextEdit[]> = {};
  const used = new Set<string>();
  const lineStartsByFile = new Map<string, readonly number[]>();
  for (const target of targets) {
    const locations = service.findRenameLocations(
      target.file,
      target.offset,
      false,
      false,
      true,
    );
    if (!locations) return null;
    for (const location of locations) {
      const file = resolve(location.fileName);
      const uri = originalPaths.get(file);
      if (!uri) {
        if ([...stubs.values()].includes(file)) continue;
        return null;
      }
      const content = texts.get(file)!;
      let lineStarts = lineStartsByFile.get(file);
      if (!lineStarts) {
        lineStarts = computeLineStarts(content);
        lineStartsByFile.set(file, lineStarts);
      }
      const start = positionAtOffset(lineStarts, location.textSpan.start);
      const end = positionAtOffset(
        lineStarts,
        location.textSpan.start + location.textSpan.length,
      );
      const key = `${uri}:${location.textSpan.start}:${location.textSpan.length}`;
      if (used.has(key)) continue;
      used.add(key);
      (additions[uri] ??= []).push({
        range: { start, end },
        newText: `${location.prefixText ?? ""}${newName}${location.suffixText ?? ""}`,
      });
    }
  }
  // Reject possible captures in affected files rather than silently changing bindings.
  if (oldName !== newName)
    for (const uri of Object.keys(additions)) {
      const file = resolve(fileURLToPath(uri));
      const scanner = createScanner(
        true,
        LanguageVariant.Standard,
        texts.get(file),
      );
      for (
        let token = scanner.scan();
        token !== SyntaxKind.EndOfFile;
        token = scanner.scan()
      ) {
        if (
          token === SyntaxKind.Identifier &&
          scanner.getTokenValue() === newName
        )
          return null;
      }
    }
  if (
    process.env.FUNKSCRIPT_TS7_RENAME_PARITY === "1" &&
    roots.length === 1 &&
    Object.keys(additions).length > 0
  ) {
    const root = resolve(roots[0]);
    const virtual = new Map(texts);
    const targetAliases = new Map<string, string[]>();
    for (const [source, stub] of stubs) {
      const aliases = [stub];
      const content = texts.get(stub)!;
      const direct = source.replace(/\.funx?$/, ".d.ts");
      if (!existsSync(direct) && !virtual.has(direct)) {
        virtual.set(direct, content);
        aliases.push(direct);
      }
      const child = relative(root, source);
      if (child && child !== ".." && !child.startsWith(`..${pathSeparator}`)) {
        const view = resolve(
          root,
          ".funscript/types",
          child.replace(/\.funx?$/, source.endsWith(".funx") ? ".tsx" : ".ts"),
        );
        if (existsSync(view) && !virtual.has(view)) {
          virtual.set(view, content);
          aliases.push(view);
        }
      }
      targetAliases.set(stub, aliases);
    }
    const nativeTargets = targets.flatMap((target) => {
      const prefix = texts.get(target.file)!.slice(0, target.offset);
      const lines = prefix.split("\n");
      const position = {
        line: lines.length - 1,
        character: lines[lines.length - 1].length,
      };
      return (targetAliases.get(target.file) ?? [target.file]).map((file) => ({
        uri: pathToFileURL(file).href,
        position,
      }));
    });
    const documents: TypeScript7RenameDocument[] = [...virtual].map(
      ([file, text]) => ({
        uri: pathToFileURL(file).href,
        text,
        languageId: /\.jsx$/.test(file)
          ? "javascriptreact"
          : /\.[cm]?js$/.test(file)
            ? "javascript"
            : /\.tsx$/.test(file)
              ? "typescriptreact"
              : "typescript",
      }),
    );
    if (nativeTargets.length)
      session.setNativePlan({
        root,
        documents,
        target: nativeTargets[0],
        additionalTargets: nativeTargets.slice(1),
        requiredUris: Object.keys(additions),
        expectedChanges: additions,
        oldName,
        newName,
        timeoutMs: 2000,
      });
  }
  return { ...edit, changes: { ...edit.changes, ...additions } };
}
