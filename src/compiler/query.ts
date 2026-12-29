import { toVirtualTsPath } from "./modules/source-files.js";
import * as Effect from "effect/Effect";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import {
  SymbolFlags,
  type Checker,
  type Program as TypeScriptProgram,
} from "typescript71/sync";
import type {
  BindingDeclaration,
  ErrorDeclaration,
  SchemaDeclaration,
  ServiceDeclaration,
} from "../ast/types.js";
import { compileString, CompilerError } from "../compiler.js";
import { toErrorMessage } from "../errors.js";
import { TypeScript7Context } from "./typescript7-context.js";
import { assertLocalImportsResolvable } from "./modules/import-validation.js";
import { TypeScriptCompilationContext } from "./typescript-context.js";
import { collectFunSourceGraph } from "./modules/source-graph.js";
import {
  collectImports,
  formatType,
  decomposeEffectType,
  collectTopLevelDeclarations,
  findTopLevelDeclarationsInTs,
} from "./query-helpers.js";
import {
  resolveBindingSymbols,
  resolveErrorSymbol,
  resolveSchemaSymbol,
  resolveServiceSymbol,
} from "./query-symbols.js";
import { resolveFileHoles } from "./query-holes.js";
import type {
  CompiledVirtualFile,
  FileQueryReport,
  QueryOptions,
  QueryReport,
  QueriedHole,
  QueriedSymbol,
  TopLevelDeclEntry,
} from "./query-types.js";

export type {
  EffectChannelInfo,
  FileQueryReport,
  QueryOptions,
  QueryReport,
  QueriedHole,
  QueriedSymbol,
  QueriedSymbolKind,
} from "./query-types.js";

function inspectCompiledFile(
  compiled: CompiledVirtualFile,
  program: TypeScriptProgram,
  checker: Checker,
  symbolFilter?: string,
  includeModuleExports = false,
): FileQueryReport {
  const sourceFile = program.getSourceFile(compiled.virtualTsPath);
  const imports = collectImports(compiled.ast);
  const declEntries = collectTopLevelDeclarations(compiled.ast);

  let symbols: QueriedSymbol[] = [];
  let holes: QueriedHole[] = [];

  if (sourceFile) {
    const tsDecls = findTopLevelDeclarationsInTs(sourceFile);
    for (const entry of declEntries) {
      switch (entry.decl.kind) {
        case "SchemaDeclaration":
          symbols.push(
            resolveSchemaSymbol(
              entry as TopLevelDeclEntry & { decl: SchemaDeclaration },
              compiled.funPath,
              checker,
              tsDecls,
            ),
          );
          break;
        case "ErrorDeclaration":
          symbols.push(
            resolveErrorSymbol(
              entry as TopLevelDeclEntry & { decl: ErrorDeclaration },
              compiled.funPath,
              checker,
              tsDecls,
            ),
          );
          break;
        case "ServiceDeclaration":
          symbols.push(
            resolveServiceSymbol(
              entry as TopLevelDeclEntry & { decl: ServiceDeclaration },
              compiled.funPath,
              checker,
              tsDecls,
            ),
          );
          break;
        case "BindingDeclaration":
          symbols.push(
            ...resolveBindingSymbols(
              entry as TopLevelDeclEntry & { decl: BindingDeclaration },
              compiled.funPath,
              checker,
              tsDecls,
            ),
          );
          break;
      }
    }

    if (includeModuleExports) {
      // Default exports and forwarded exports have no local binding declaration.
      const module = checker.getSymbolAtLocation(sourceFile);
      const known = new Set(
        symbols.filter((s) => s.exported).map((s) => s.name),
      );
      for (const entry of module ? checker.getExportsOfModule(module) : []) {
        if (known.has(entry.name)) continue;
        const symbol =
          entry.flags & SymbolFlags.Alias
            ? checker.getAliasedSymbol(entry)
            : entry;
        const type =
          symbol.flags & SymbolFlags.Value
            ? checker.getTypeOfSymbolAtLocation(symbol, sourceFile)
            : checker.getDeclaredTypeOfSymbol(symbol);
        const effect = decomposeEffectType(type, checker, sourceFile);
        symbols.push({
          file: compiled.funPath,
          line: 1,
          column: 1,
          name: entry.name,
          kind: symbol.flags & SymbolFlags.Value ? "binding" : "type",
          exported: true,
          type: formatType(checker, type, sourceFile),
          ...(effect ? { effect } : {}),
        });
      }
    }
    holes = resolveFileHoles(
      compiled.ast,
      compiled.funPath,
      sourceFile,
      checker,
    );
  }

  if (symbolFilter) {
    symbols = symbols.filter((s) => s.name === symbolFilter);
  }

  return {
    file: compiled.funPath,
    imports,
    symbols,
    holes,
  };
}

/**
 * Queries semantic type, Effect channel, and typed-hole information for virtual
 * FunkScript files.
 *
 * `virtualInputFiles` must contain the complete local module graph. Unlike
 * `queryFiles`, this low-level API does not read imported FunkScript sources
 * from disk; it fails fast when a local import is omitted.
 */
export const queryVirtualFiles = (
  virtualInputFiles: Record<string, string>,
  options?: QueryOptions,
): Effect.Effect<QueryReport, Error> =>
  Effect.tryPromise({
    try: async (): Promise<QueryReport> => {
      const cwd = options?.cwd ? path.resolve(options.cwd) : process.cwd();
      const entries = Object.entries(virtualInputFiles);
      if (!entries.length) return { schemaVersion: 1, files: [] };
      const context = new TypeScript7Context({
        cwd,
        dependencySources: options?.auxiliaryTypeScript,
      });
      try {
        const virtualTsFiles = new Map<string, string>();
        const compiledFiles: CompiledVirtualFile[] = [];
        const virtualSources = new Map(
          entries.map(([file, content]) => [path.resolve(cwd, file), content]),
        );

        for (const [filePath, source] of entries) {
          const fullFunPath = path.isAbsolute(filePath)
            ? path.normalize(filePath)
            : path.normalize(path.join(cwd, filePath));
          const virtualTsPath = toVirtualTsPath(fullFunPath);
          const probeContext = options?.auxiliaryTypeScript?.size
            ? new TypeScriptCompilationContext(
                fullFunPath,
                options.auxiliaryTypeScript,
              )
            : undefined;

          let compiled;
          try {
            compiled = await Effect.runPromise(
              compileString(source, filePath, {
                maxMatchDepth: 0,
                sourcemap: false,
                allowHoles: true,
                preserveFunImports: true,
                sourcePath: fullFunPath,
                virtualSources,
                context: probeContext,
              }),
            );
          } catch (err: unknown) {
            const compErr =
              err instanceof CompilerError
                ? err
                : new CompilerError(
                    toErrorMessage(err),
                    err instanceof Error ? err : new Error(toErrorMessage(err)),
                  );
            throw new Error(
              `Failed to compile '${filePath}': ${compErr.message}`,
            );
          }

          virtualTsFiles.set(virtualTsPath, compiled.typescript);
          compiledFiles.push({
            funPath: filePath,
            virtualTsPath,
            ast: compiled.ast,
          });
        }

        const program = context.update(virtualTsFiles);
        for (const { funPath, virtualTsPath, ast } of compiledFiles) {
          assertLocalImportsResolvable({
            filePath: funPath,
            fullFunPath: path.resolve(cwd, funPath),
            virtualTsPath,
            ast,
            virtualSources,
            context,
            cwd,
          });
        }
        const checker = context.getChecker();
        return {
          schemaVersion: 1,
          files: compiledFiles.map((compiled) =>
            inspectCompiledFile(
              compiled,
              program,
              checker,
              options?.symbol,
              options?.includeModuleExports,
            ),
          ),
        };
      } finally {
        context.close();
      }
    },
    catch: (error: unknown) =>
      error instanceof Error
        ? error
        : new Error(`Query failed: ${toErrorMessage(error)}`),
  });

/**
 * Reads FunkScript files from disk and queries their semantic information.
 */
export const queryFiles = (
  files: string[],
  options?: QueryOptions,
): Effect.Effect<QueryReport, Error> =>
  Effect.gen(function* () {
    const cwd = options?.cwd ? path.resolve(options.cwd) : process.cwd();
    const sources = new Map<string, string>();

    for (const filePath of files) {
      const fullPath = path.isAbsolute(filePath)
        ? filePath
        : path.resolve(cwd, filePath);
      const content = yield* Effect.tryPromise({
        try: () => fs.readFile(fullPath, "utf-8"),
        catch: (err: unknown) =>
          new Error(
            `Failed to read file '${filePath}': ${toErrorMessage(err)}`,
          ),
      });
      sources.set(fullPath, content);
    }

    const virtualFiles: Record<string, string> = {};
    const inputIsAbsolute = files.some((filePath) => path.isAbsolute(filePath));
    for (const entry of collectFunSourceGraph(files, {
      cwd,
      sources,
      strict: true,
    })) {
      const displayPath = inputIsAbsolute
        ? entry.file
        : path.relative(cwd, entry.file) || path.basename(entry.file);
      virtualFiles[displayPath] = entry.source;
    }

    const report = yield* queryVirtualFiles(virtualFiles, options);
    const requested = new Set(
      files.map((filePath) =>
        path.isAbsolute(filePath)
          ? path.normalize(filePath)
          : path.resolve(cwd, filePath),
      ),
    );
    return {
      ...report,
      files: report.files.filter((file) =>
        requested.has(
          path.isAbsolute(file.file)
            ? path.normalize(file.file)
            : path.resolve(cwd, file.file),
        ),
      ),
    };
  });

/**
 * Formats a QueryReport as JSON or human-readable semantic inspection output.
 */
export function formatQueryReport(
  report: QueryReport,
  options?: { json?: boolean },
): string {
  if (options?.json) {
    return JSON.stringify(report, null, 2);
  }

  if (report.files.length === 0) {
    return "No files queried.";
  }

  const sections: string[] = [];

  for (const fileReport of report.files) {
    const lines: string[] = [`File: ${fileReport.file}`];

    if (fileReport.imports.length > 0) {
      lines.push(`  Imports: ${fileReport.imports.join(", ")}`);
    }

    if (fileReport.symbols.length === 0) {
      lines.push("  Symbols: (none)");
    } else {
      lines.push(`  Symbols (${fileReport.symbols.length}):`);
      for (const sym of fileReport.symbols) {
        const exp = sym.exported ? "export " : "";
        lines.push(
          `    ${exp}${sym.kind} ${sym.name}: ${sym.type} (${sym.file}:${sym.line}:${sym.column})`,
        );
        if (sym.effect) {
          const reqs =
            sym.effect.requirements.length > 0
              ? sym.effect.requirements.join(" | ")
              : "never";
          lines.push(
            `      effect: success=${sym.effect.success}, error=${sym.effect.error}, requirements=${reqs}`,
          );
        }
      }
    }

    if (fileReport.holes.length > 0) {
      lines.push(`  Holes (${fileReport.holes.length}):`);
      for (const hole of fileReport.holes) {
        const label = hole.message ? ` "${hole.message}"` : "";
        const expected = hole.expectedType ?? "unknown";
        lines.push(
          `    ???${label} -> expected ${expected} (${hole.file}:${hole.line}:${hole.column})`,
        );
      }
    }

    sections.push(lines.join("\n"));
  }

  return sections.join("\n\n");
}
