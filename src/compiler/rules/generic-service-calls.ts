import * as path from "node:path";
import type { Program } from "../../ast/types.js";
import { walkAst } from "../../ast/walk.js";
import { resolveFunModule } from "../modules/resolution.js";
import type { RuleDiagnostic } from "./diagnostic.js";

export interface GenericServiceCheckModule {
  file: string;
  ast?: Program;
}

function declaredGenericServices(ast: Program | undefined): Set<string> {
  const names = new Set<string>();
  for (const decl of ast?.body ?? []) {
    const inner = decl.kind === "ExportDeclaration" ? decl.declaration : decl;
    if (inner?.kind === "ServiceDeclaration" && inner.typeParams?.length) {
      names.add(inner.id.name);
    }
  }
  return names;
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
 * Generic services have one runtime tag; the type parameter only lives in the
 * shape type. A direct `Service.method(...)` call therefore resolves through an
 * untyped instance. Require an explicit bound instance with a typed parameter.
 */
export function checkGenericServiceCalls(
  ast: Program,
  addAstDiag: RuleDiagnostic,
  modules: readonly GenericServiceCheckModule[] = [],
  funPath = "",
): void {
  const byModule = new Map<string, Program | undefined>();
  for (const mod of modules) {
    byModule.set(path.resolve(mod.file), mod.ast);
  }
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

  // Generic service names exported by each module, following named re-exports
  // transitively. A visiting set breaks re-export cycles.
  const exportedCache = new Map<string, Set<string>>();
  const exportedGenericServices = (
    modulePath: string,
    visiting: Set<string>,
  ): Set<string> => {
    const cached = exportedCache.get(modulePath);
    if (cached) return cached;
    if (visiting.has(modulePath)) return new Set();

    visiting.add(modulePath);
    const names = declaredGenericServices(byModule.get(modulePath));
    for (const item of byModule.get(modulePath)?.body ?? []) {
      if (item.kind !== "ExportFromDeclaration") continue;
      const target = resolve(modulePath, moduleSpecifier(item));
      if (!target) continue;
      const targetNames = exportedGenericServices(target, visiting);
      for (const spec of item.specifiers) {
        if (targetNames.has(spec.imported.name)) {
          names.add(spec.local.name);
        }
      }
    }
    visiting.delete(modulePath);
    exportedCache.set(modulePath, names);
    return names;
  };

  const genericServices = declaredGenericServices(ast);
  if (funPath) {
    const current = path.resolve(funPath);
    for (const item of ast.body) {
      if (item.kind !== "ImportDeclaration") continue;
      const target = resolve(current, moduleSpecifier(item));
      if (!target) continue;
      const exported = exportedGenericServices(target, new Set([current]));
      for (const spec of item.specifiers) {
        if (exported.has(spec.imported.name)) {
          genericServices.add(spec.local.name);
        }
      }
    }
  }
  if (genericServices.size === 0) return;

  walkAst(ast, (node) => {
    if (node.kind !== "CallExpression") return;
    const callee = node.callee;
    if (
      callee.kind !== "MemberExpression" ||
      callee.object.kind !== "UpperIdentifier"
    ) {
      return;
    }
    const name = callee.object.name;
    if (!genericServices.has(name)) return;

    const binding = name.charAt(0).toLowerCase() + name.slice(1);
    addAstDiag(
      node.span,
      "GENERIC_SERVICE_DIRECT_CALL",
      `Generic service '${name}' has a single runtime tag, so '${name}.${callee.property.name}(...)' resolves through an untyped instance. Bind the service and pass it to a function annotated with '${name}<T>' to keep the success type.`,
      "error",
      "Effect v4 removed static service accessors. Direct calls cannot preserve a service's generic type parameters and silently widen the result to `any`.",
      `Replace the direct call with '${binding} <- ${name}' inside an effect block and pass '${binding}' to a typed helper.`,
    );
  });
}
