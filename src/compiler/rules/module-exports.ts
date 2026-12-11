import * as path from "node:path";
import type { Program } from "../../ast/types.js";
import { resolveFunModule } from "../modules/resolution.js";

export interface RuleModule {
  file: string;
  ast?: Program;
}

/** Collects the locally declared names a rule cares about in a module. */
export type NameCollector = (ast: Program | undefined) => Iterable<string>;

export interface ModuleIndex {
  resolve(importer: string, specifier: string): string | undefined;
  programAt(modulePath: string): Program | undefined;
  moduleSpecifier(item: { source: { parts: readonly unknown[] } }): string;
  /** Names exported by a module, following named re-exports transitively. */
  exportedNames(
    modulePath: string,
    collect: NameCollector,
    cache: Map<string, Set<string>>,
    visiting?: Set<string>,
  ): Set<string>;
  /** Local names imported by a module that match an exported name. */
  importedNames(
    ast: Program,
    currentPath: string,
    collect: NameCollector,
  ): Set<string>;
}

export function moduleSpecifier(item: {
  source: { parts: readonly unknown[] };
}): string {
  return item.source.parts
    .map((part) =>
      part &&
      typeof part === "object" &&
      "kind" in part &&
      part.kind === "StringRawPart" &&
      "value" in part
        ? String(part.value)
        : "",
    )
    .join("");
}

/**
 * Shared module view for source-level rules: resolves local `.fun`/`.funx`
 * imports against the modules being checked and follows named re-export chains.
 * The visiting set breaks cycles; each rule passes its own cache because the
 * set of interesting names differs per rule.
 */
export function createModuleIndex(modules: readonly RuleModule[]): ModuleIndex {
  const byModule = new Map<string, Program | undefined>();
  for (const mod of modules) byModule.set(path.resolve(mod.file), mod.ast);
  const knownModules = new Set(byModule.keys());

  const resolve = (importer: string, specifier: string): string | undefined => {
    const target = resolveFunModule(
      path.resolve(importer),
      specifier,
      (candidate) => knownModules.has(path.resolve(candidate)),
      { directories: true },
    );
    return target ? path.resolve(target) : undefined;
  };

  const exportedNames = (
    modulePath: string,
    collect: NameCollector,
    cache: Map<string, Set<string>>,
    visiting: Set<string> = new Set(),
  ): Set<string> => {
    const cached = cache.get(modulePath);
    if (cached) return cached;
    if (visiting.has(modulePath)) return new Set();
    visiting.add(modulePath);

    const names = new Set(collect(byModule.get(modulePath)));
    for (const item of byModule.get(modulePath)?.body ?? []) {
      if (item.kind !== "ExportFromDeclaration") continue;
      const target = resolve(modulePath, moduleSpecifier(item));
      if (!target) continue;
      const targetNames = exportedNames(target, collect, cache, visiting);
      for (const spec of item.specifiers) {
        if (targetNames.has(spec.imported.name)) names.add(spec.local.name);
      }
    }

    visiting.delete(modulePath);
    cache.set(modulePath, names);
    return names;
  };

  const importedNames = (
    ast: Program,
    currentPath: string,
    collect: NameCollector,
  ): Set<string> => {
    const names = new Set<string>();
    const cache = new Map<string, Set<string>>();
    for (const item of ast.body) {
      if (item.kind !== "ImportDeclaration") continue;
      const target = resolve(currentPath, moduleSpecifier(item));
      if (!target) continue;
      const exported = exportedNames(
        target,
        collect,
        cache,
        new Set([currentPath]),
      );
      for (const spec of item.specifiers) {
        if (exported.has(spec.imported.name)) names.add(spec.local.name);
      }
    }
    return names;
  };

  return {
    resolve,
    programAt: (modulePath) => byModule.get(path.resolve(modulePath)),
    moduleSpecifier,
    exportedNames,
    importedNames,
  };
}
