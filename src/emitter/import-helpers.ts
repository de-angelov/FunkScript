import type { Expression } from "../ast/types.js";
import type { BindingTable } from "../semantic/binder.js";
import type { ImmutableProgramFacts } from "../semantic/checked-program.js";
import { isEmitterSchemaNameShadowed } from "../semantic/schema-type-names.js";
import { hasLocalBinding } from "./scope-queries.js";

export interface ImportHelperHost {
  readonly facts: ImmutableProgramFacts;
  readonly bindingTable?: BindingTable | undefined;
  readonly bindings: ImmutableProgramFacts["bindings"];
  readonly declaredTypeNames: ImmutableProgramFacts["declaredTypeNames"];
  readonly userImportBindings: ImmutableProgramFacts["userImportBindings"];
  readonly userEffectBindings: ImmutableProgramFacts["userEffectBindings"];
  readonly effectModuleBindings: ImmutableProgramFacts["effectModuleBindings"];
  readonly parameterScopes: Array<Map<string, boolean>>;
  readonly variableTypeScopes: Array<
    Map<string, import("../ast/types.js").TypeNode | undefined>
  >;
  readonly localBindingScopes: Array<
    Map<string, { init: Expression; isMut: boolean }>
  >;
  readonly effectImports: Set<string>;
  readonly esToolkitImports: Set<string>;
  isLocalAt(name: string, offset: number): boolean;
  freshName(name: string): string;
  generatedReference(name: string, siteOffset?: number): string;
  addEffectImport(name: string): void;
}

export function visibleImportCode(
  host: ImportHelperHost,
  source: string,
  exported: string,
  site?: Expression,
): string | undefined {
  if (host.bindingTable) {
    const imported = host.bindingTable.importedBindingFor(source, exported);
    if (!imported || imported.isTypeOnly) return undefined;
    if (site) {
      if (
        !host.bindingTable.isSymbolVisibleAt(
          site.span.start.offset,
          imported.id,
        )
      ) {
        return undefined;
      }
    } else if (hasLocalBinding(host, imported.name)) {
      return undefined;
    }
    return imported.name;
  }
  const local = host.facts.importedValues.get(source)?.get(exported);
  if (!local || hasLocalBinding(host, local)) return undefined;
  if (site && host.isLocalAt(local, site.span.start.offset)) return undefined;
  return local;
}

export function requireGeneratedImportCode(
  imports: Set<string>,
  exported: string,
  local: string,
): string {
  imports.add(exported === local ? exported : `${exported} as ${local}`);
  return local;
}

export function requireEffectCode(
  host: ImportHelperHost,
  siteOffset?: number,
): string {
  return (
    visibleImportCode(host, "effect", "Effect") ??
    visibleImportCode(host, "effect/Effect", "*") ??
    requireGeneratedImportCode(
      host.effectImports,
      "Effect",
      host.generatedReference("Effect", siteOffset),
    )
  );
}

export function requireOptionCode(
  host: ImportHelperHost,
  siteOffset?: number,
): string {
  return (
    visibleImportCode(host, "effect", "Option") ??
    visibleImportCode(host, "effect/Option", "*") ??
    requireGeneratedImportCode(
      host.effectImports,
      "Option",
      host.generatedReference("Option", siteOffset),
    )
  );
}

export function requireQualifiedToolkitCode(
  host: ImportHelperHost,
  name: string,
  siteOffset?: number,
): string {
  const imported = visibleImportCode(
    host,
    "es-toolkit",
    name === "slug" ? "kebabCase" : name,
  );
  if (imported) return imported;
  const local = host.generatedReference(name, siteOffset);
  // Keep the canonical slug import key unless another binding forces an alias.
  const exported = name === "slug" && local !== name ? "kebabCase" : name;
  return requireGeneratedImportCode(host.esToolkitImports, exported, local);
}

export function resolveServiceLayerName(host: ImportHelperHost): string {
  const conflicted =
    host.bindings.has("Layer") || isEmitterSchemaNameShadowed(host, "Layer");
  const name = conflicted ? "$funkscriptServiceLayer" : "Layer";
  host.addEffectImport(
    conflicted ? "Layer as $funkscriptServiceLayer" : "Layer",
  );
  return name;
}
