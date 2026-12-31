import type {
  RecordTypeNode,
  SchemaBody,
  TopLevelDeclaration,
} from "../ast/types.js";
import { findRecursiveTaggedUnions } from "./recursive-unions.js";
import { isRecordContract, recordContractType } from "./record-contracts.js";
import type { SchemaKind } from "./runtime-unions.js";

export interface SchemaClassificationOptions {
  /** Pre-computed static type names when the caller already collected imports and aliases. */
  staticTypeNames?: ReadonlySet<string> | undefined;
  /** Type-only imports that are not verified generic contracts. */
  unverifiedTypeImports?: ReadonlySet<string> | undefined;
  /** Known runtime schema names imported from other modules. */
  importedRuntimeSchemas?: ReadonlySet<string> | undefined;
  /** Known imported schema kinds from cross-module resolution. */
  importedSchemaKinds?: ReadonlyMap<string, SchemaKind> | undefined;
  /** Known imported record contracts. */
  importedRecordContracts?: ReadonlyMap<string, RecordTypeNode> | undefined;
  /** Known imported generic contracts. */
  importedGenericContracts?: ReadonlySet<string> | undefined;
}

export interface ModuleSchemaClassification {
  /** Runtime schema names (monomorphic codecs and non-contract generic record/alias/union schemas). */
  readonly runtimeSchemas: ReadonlySet<string>;
  /** Monomorphic runtime schema roots eligible for member-access schemas (e.g. `AppRoute.Home`). */
  readonly runtimeSchemaRoots: ReadonlySet<string>;
  /** Compile-time record contracts keyed by schema name. */
  readonly recordContracts: ReadonlyMap<string, RecordTypeNode>;
  /** Direct generic record contract names safe for cross-module contract propagation. */
  readonly directGenericContracts: ReadonlySet<string>;
  /** All static type names in scope (type-only imports, type-only aliases, contracts, static unions). */
  readonly staticTypeNames: ReadonlySet<string>;
  /** Recursive tagged-union schema names declared in this module. */
  readonly recursiveTaggedUnions: ReadonlySet<string>;
}

/** Schema bodies that intrinsically produce a runtime Effect Schema value. */
function isIntrinsicRuntimeSchemaBody(body: SchemaBody): boolean {
  return (
    body.kind === "ExpressionSchema" ||
    body.kind === "RefinementSchema" ||
    body.kind === "ImportedTsSchema" ||
    body.kind === "StructuralUnionSchema" ||
    (body.kind === "TypeSignatureSchema" && Boolean(body.runtimeAlias))
  );
}

/** Collect monomorphic runtime schema roots from a module's declarations and imported kinds. */
function collectRuntimeSchemaRoots(
  items: readonly TopLevelDeclaration[],
  initialRuntimeSchemas?: ReadonlySet<string>,
  staticTypeNames?: ReadonlySet<string>,
): Set<string> {
  const roots = new Set<string>(initialRuntimeSchemas);
  for (const item of items) {
    const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
    if (
      decl.kind === "SchemaDeclaration" &&
      !decl.typeParams?.length &&
      !staticTypeNames?.has(decl.id.name) &&
      isIntrinsicRuntimeSchemaBody(decl.body)
    ) {
      roots.add(decl.id.name);
    }
  }
  return roots;
}

/**
 * Single per-module schema classification pass shared across semantic analysis,
 * cross-module schema loading, record-contract detection, and compiler rules.
 */
export function classifyModuleSchemas(
  source:
    | { readonly body: readonly TopLevelDeclaration[] }
    | readonly TopLevelDeclaration[],
  options: SchemaClassificationOptions = {},
): ModuleSchemaClassification {
  const items = "body" in source ? source.body : source;
  const staticTypeNames = new Set<string>(options.staticTypeNames);
  const unverifiedTypeImports = new Set<string>(options.unverifiedTypeImports);
  const initialRuntimeSchemas = new Set<string>(options.importedRuntimeSchemas);

  if (!options.staticTypeNames) {
    const addTypeImport = (name: string) => {
      staticTypeNames.add(name);
      if (!options.importedGenericContracts?.has(name)) {
        unverifiedTypeImports.add(name);
      }
    };
    for (const [name, kind] of options.importedSchemaKinds ?? []) {
      if (kind === "static") addTypeImport(name);
      else if (kind === "runtime") initialRuntimeSchemas.add(name);
    }
    for (const [name] of options.importedRecordContracts ?? []) {
      staticTypeNames.add(name);
    }
    for (const item of items) {
      if (item.kind === "ImportDeclaration") {
        for (const spec of item.specifiers) {
          if (item.isTypeOnly || spec.isTypeOnly)
            addTypeImport(spec.local.name);
        }
        if (item.isTypeOnly && item.defaultBinding) {
          addTypeImport(item.defaultBinding.name);
        }
        continue;
      }
      const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
      if (
        decl.kind === "SchemaDeclaration" &&
        decl.body.kind === "TypeSignatureSchema" &&
        !decl.body.runtimeAlias
      ) {
        staticTypeNames.add(decl.id.name);
      }
    }
  } else {
    for (const [name, kind] of options.importedSchemaKinds ?? []) {
      if (kind === "runtime") initialRuntimeSchemas.add(name);
    }
  }

  const runtimeSchemaRoots = collectRuntimeSchemaRoots(
    items,
    initialRuntimeSchemas,
    staticTypeNames,
  );

  let changed = true;
  while (changed) {
    changed = false;
    for (const item of items) {
      const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
      if (
        decl.kind === "SchemaDeclaration" &&
        (decl.body.kind === "RecordSchema" ||
          decl.body.kind === "TaggedUnionSchema") &&
        !staticTypeNames.has(decl.id.name)
      ) {
        const visibleStatics = new Set(staticTypeNames);
        for (const param of decl.typeParams ?? [])
          visibleStatics.delete(param.name.name);
        if (
          isRecordContract(
            decl.body,
            visibleStatics,
            unverifiedTypeImports,
            runtimeSchemaRoots,
          )
        ) {
          staticTypeNames.add(decl.id.name);
          changed = true;
        }
      }
    }
  }

  const recursiveTaggedUnions = findRecursiveTaggedUnions(items);
  const recordContracts = new Map<string, RecordTypeNode>();
  const directGenericContracts = new Set<string>();
  const runtimeSchemas = new Set<string>();

  for (const item of items) {
    const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
    if (decl.kind !== "SchemaDeclaration") continue;
    const name = decl.id.name;
    if (decl.body.kind === "RecordSchema" && staticTypeNames.has(name)) {
      recordContracts.set(name, recordContractType(decl.body));
      if (
        decl.typeParams?.length &&
        isRecordContract(decl.body, undefined, undefined, runtimeSchemaRoots)
      ) {
        directGenericContracts.add(name);
      }
    } else if (
      (decl.body.kind === "RecordSchema" && !staticTypeNames.has(name)) ||
      isIntrinsicRuntimeSchemaBody(decl.body) ||
      (decl.body.kind === "TaggedUnionSchema" &&
        !staticTypeNames.has(name) &&
        !decl.typeParams?.length)
    ) {
      runtimeSchemas.add(name);
      if (!decl.typeParams?.length) runtimeSchemaRoots.add(name);
    }
  }

  return {
    runtimeSchemas,
    runtimeSchemaRoots,
    recordContracts,
    directGenericContracts,
    staticTypeNames,
    recursiveTaggedUnions,
  };
}
