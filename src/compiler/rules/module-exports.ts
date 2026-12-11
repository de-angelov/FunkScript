import * as path from "node:path";
import type { Program } from "../../ast/types.js";
import { resolveFunModule } from "../modules/resolution.js";

export interface RuleModule {
  file: string;
  ast?: Program;
}

/** Collects the directly exported declarations a rule cares about. */
type ExportCollector<Value> = (
  ast: Program | undefined,
) => Iterable<readonly [string, Value]>;

export interface ModuleIndex {
  importedEntries<Value>(
    ast: Program,
    currentPath: string,
    collect: ExportCollector<Value>,
  ): Map<string, Value>;
}

function moduleSpecifier(item: {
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

  function exportedEntries<Value>(
    modulePath: string,
    collect: ExportCollector<Value>,
    cache: Map<string, Map<string, Value>>,
    visiting: Set<string> = new Set(),
  ): Map<string, Value> {
    const cached = cache.get(modulePath);
    if (cached) return cached;
    if (visiting.has(modulePath)) return new Map();
    visiting.add(modulePath);

    const entries = new Map(collect(byModule.get(modulePath)));
    for (const item of byModule.get(modulePath)?.body ?? []) {
      if (item.kind !== "ExportFromDeclaration" || item.isTypeOnly) continue;
      const target = resolve(modulePath, moduleSpecifier(item));
      if (!target) continue;
      const targetEntries = exportedEntries(target, collect, cache, visiting);
      for (const spec of item.specifiers) {
        const value = targetEntries.get(spec.imported.name);
        if (!spec.isTypeOnly && value !== undefined)
          entries.set(spec.local.name, value);
      }
    }

    visiting.delete(modulePath);
    cache.set(modulePath, entries);
    return entries;
  }

  function importedEntries<Value>(
    ast: Program,
    currentPath: string,
    collect: ExportCollector<Value>,
  ): Map<string, Value> {
    const entries = new Map<string, Value>();
    const cache = new Map<string, Map<string, Value>>();
    for (const item of ast.body) {
      if (item.kind !== "ImportDeclaration" || item.isTypeOnly) continue;
      const target = resolve(currentPath, moduleSpecifier(item));
      if (!target) continue;
      const exported = exportedEntries(
        target,
        collect,
        cache,
        new Set([currentPath]),
      );
      for (const spec of item.specifiers) {
        const value = exported.get(spec.imported.name);
        if (!spec.isTypeOnly && value !== undefined)
          entries.set(spec.local.name, value);
      }
    }
    return entries;
  }

  return { importedEntries };
}
