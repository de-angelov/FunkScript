import type { Expression, TypeNode } from "../ast/types.js";
import type { BindingTable } from "../semantic/binder.js";
import type { ImmutableProgramFacts } from "../semantic/checked-program.js";

export interface ScopeQueryHost {
  readonly facts: ImmutableProgramFacts;
  readonly bindingTable?: BindingTable | undefined;
  readonly bindings: ImmutableProgramFacts["bindings"];
  readonly declaredTypeNames: ImmutableProgramFacts["declaredTypeNames"];
  readonly userImportBindings: ImmutableProgramFacts["userImportBindings"];
  readonly userEffectBindings: ImmutableProgramFacts["userEffectBindings"];
  readonly effectModuleBindings: ImmutableProgramFacts["effectModuleBindings"];
  readonly parameterScopes: Array<Map<string, boolean>>;
  readonly variableTypeScopes: Array<Map<string, TypeNode | undefined>>;
  readonly localBindingScopes: Array<
    Map<string, { init: Expression; isMut: boolean }>
  >;
}

export function hasLocalBinding(host: ScopeQueryHost, name: string): boolean {
  return (
    host.variableTypeScopes.some((scope) => scope.has(name)) ||
    host.parameterScopes.some((scope) => scope.has(name))
  );
}

export function isUserBinding(
  host: ScopeQueryHost,
  name: string,
  siteOffset?: number,
): boolean {
  if (host.bindingTable && siteOffset !== undefined) {
    return (
      host.bindingTable.lookupAtOffset(siteOffset, name, "value") !==
        undefined ||
      host.bindingTable.lookupAtOffset(siteOffset, name, "type") !== undefined
    );
  }
  if (
    host.bindings.has(name) ||
    host.facts.destructuredBindings.has(name) ||
    hasLocalBinding(host, name) ||
    host.userImportBindings.has(name) ||
    host.userEffectBindings.has(name) ||
    host.facts.userEsToolkitBindings.has(name) ||
    host.declaredTypeNames.has(name)
  ) {
    return true;
  }
  for (const variants of host.facts.taggedUnionVariants.values()) {
    if (variants.has(name)) return true;
  }
  return false;
}

export function isImportedNamespace(
  host: ScopeQueryHost,
  name: string,
  siteOffset?: number,
): boolean {
  if (host.bindingTable && siteOffset !== undefined) {
    const sym = host.bindingTable.lookupAtOffset(siteOffset, name, "value");
    return (
      sym?.kind === "import" && sym.importedName === "*" && !sym.isTypeOnly
    );
  }
  return (
    host.facts.moduleNamespaceBindings.has(name) &&
    !host.bindings.has(name) &&
    !host.parameterScopes.some((scope) => scope.has(name)) &&
    !host.localBindingScopes.some((scope) => scope.has(name))
  );
}

export function isImportedBinding(
  host: ScopeQueryHost,
  name: string,
  siteOffset?: number,
): boolean {
  if (host.bindingTable && siteOffset !== undefined) {
    const sym = host.bindingTable.lookupAtOffset(siteOffset, name, "value");
    return sym?.kind === "import" && !sym.isTypeOnly;
  }
  return host.userImportBindings.has(name);
}

export function isEffectModuleBinding(
  host: ScopeQueryHost,
  name: string,
  siteOffset?: number,
): boolean {
  if (host.bindingTable && siteOffset !== undefined) {
    const sym = host.bindingTable.lookupAtOffset(siteOffset, name, "value");
    return (
      sym?.kind === "import" &&
      !sym.isTypeOnly &&
      (sym.importSource === "effect" ||
        sym.importSource?.startsWith("effect/") === true)
    );
  }
  return host.effectModuleBindings.has(name);
}
