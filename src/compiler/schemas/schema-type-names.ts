import type {
  ImportDeclaration,
  ImportSpecifier,
  TopLevelDeclaration,
} from "../../ast/types.js";

/** Built-in schema names resolved by the compiler to Effect Schema codecs. */
export const SCHEMA_PRIMITIVE_NAMES: ReadonlySet<string> = new Set([
  "String",
  "Number",
  "Boolean",
  "Int",
  "UUID",
  "Duration",
  "Unknown",
  "Never",
  "Void",
]);

/** Primitives accepted as generic schema arguments. */
export const GENERIC_SCHEMA_PRIMITIVE_NAMES: ReadonlySet<string> = new Set([
  "String",
  "Number",
  "Boolean",
]);

const SCHEMA_CONTAINER_ARITY: ReadonlyMap<string, number> = new Map([
  ["Array", 1],
  ["Option", 1],
  ["JSNullish", 1],
  ["Record", 2],
]);

export type SchemaNameShadowing = (name: string) => boolean;

export function schemaNameShadowing(
  names: ReadonlySet<string>,
): SchemaNameShadowing {
  return (name) => names.has(name);
}

/** A same-name named import from `effect` keeps the built-in schema in scope. */
export function isEffectCompanionImport(
  item: Pick<ImportDeclaration, "isTypeOnly" | "source">,
  spec: Pick<ImportSpecifier, "isTypeOnly" | "imported" | "local">,
): boolean {
  if (item.isTypeOnly || spec.isTypeOnly) return false;
  return (
    spec.local.name === spec.imported.name &&
    item.source.parts.length === 1 &&
    item.source.parts[0].kind === "StringRawPart" &&
    item.source.parts[0].value === "effect"
  );
}

export function isGenericSchemaPrimitive(
  name: string,
  shadowed: SchemaNameShadowing = () => false,
): boolean {
  return GENERIC_SCHEMA_PRIMITIVE_NAMES.has(name) && !shadowed(name);
}

export function builtinContainerArity(
  name: string,
  shadowed: SchemaNameShadowing = () => false,
): number | undefined {
  return shadowed(name) ? undefined : SCHEMA_CONTAINER_ARITY.get(name);
}

/** Names shadowing built-ins in a parsed module, excluding Effect companion imports. */
export function collectProgramShadowedSchemaNames(
  items: readonly TopLevelDeclaration[],
): Set<string> {
  const shadowed = new Set<string>();
  for (const part of items) {
    const item = part.kind === "ExportDeclaration" ? part.declaration : part;
    if (
      item.kind === "SchemaDeclaration" ||
      item.kind === "ErrorDeclaration" ||
      item.kind === "ServiceDeclaration"
    ) {
      shadowed.add(item.id.name);
      continue;
    }
    if (item.kind !== "ImportDeclaration") continue;
    if (item.defaultBinding) shadowed.add(item.defaultBinding.name);
    if (item.namespaceBinding) shadowed.add(item.namespaceBinding.name);
    for (const spec of item.specifiers) {
      if (isEffectCompanionImport(item, spec)) continue;
      shadowed.add(spec.local.name);
    }
  }
  return shadowed;
}

export interface EmitterSchemaNameScope {
  declaredTypeNames: ReadonlySet<string>;
  userImportBindings?: ReadonlySet<string>;
  userEffectBindings?: ReadonlySet<string>;
}

/** Built-ins are shadowed by declarations or non-Effect user imports. */
export function isEmitterSchemaNameShadowed(
  ctx: EmitterSchemaNameScope,
  name: string,
): boolean {
  return (
    ctx.declaredTypeNames.has(name) ||
    (ctx.userImportBindings?.has(name) === true &&
      ctx.userEffectBindings?.has(name) !== true)
  );
}

export interface SchemaBindingScope {
  declaredTypeNames: ReadonlySet<string>;
  bindings: { has(name: string): boolean };
  unsafeSchemaBinding?: boolean;
}

/** The `Schema` namespace must refer to Effect Schema for generated codecs. */
export function isSchemaBindingShadowed(ctx: SchemaBindingScope): boolean {
  return (
    ctx.unsafeSchemaBinding === true ||
    ctx.bindings.has("Schema") ||
    ctx.declaredTypeNames.has("Schema")
  );
}
