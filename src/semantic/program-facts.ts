import {
  isEmitterSchemaNameShadowed,
  isGenericSchemaPrimitive,
  isSchemaBindingShadowed,
} from "./schema-type-names.js";
import { nullishRefinementType } from "../ast/fields.js";
import {
  type BindingDeclaration,
  type ErrorDeclaration,
  type RecordFieldSchema,
  type SchemaDeclaration,
  type ServiceDeclaration,
  type TaggedUnionSchema,
  type TopLevelDeclaration,
  type TypeNode,
  type TypeParameter,
} from "../ast/types.js";
import { isRecordContract, recordContractType } from "./record-contracts.js";
import {
  declaredErrorUnionMembers,
  localErrorDeclarations,
} from "./error-unions.js";
import { findRecursiveTaggedUnions } from "./recursive-unions.js";
import { genericSchemaParametersAreSupported } from "./generic-parameters.js";
import type { SchemaKind } from "./runtime-unions.js";
import { collectModuleBindings } from "./module-bindings.js";
import { validateErrorPayloads } from "./error-payloads.js";
type ImportedTaggedUnionVariants = ReadonlySet<string> & {
  recursiveSchema?: boolean;
  returnedVariant?: string;
  variantFields?: ReadonlyMap<string, readonly string[]>;
  typeParameters?: TypeParameter[];
};

export interface AnalysisOptions {
  /** Early checker probes can have incomplete imported field tables. */
  allowAmbiguousPipeline?: boolean;
  importedRecordContracts?: ReadonlyMap<
    string,
    import("../ast/types.js").RecordTypeNode
  >;
  /** Direct imported data schemas verified to have an identity encoding. */
  importedIdentitySchemas?: ReadonlySet<string>;
  importedGenericDataSchemas?: ReadonlyMap<string, number>;
  /** Imported generic record contracts are valid type-only schemas. */
  importedGenericContracts?: ReadonlySet<string>;
  /** Run imported generic schema validation in the final emitter pass. */
  validateImportedGenericSchemas?: boolean;
  importedSchemaKinds?: ReadonlyMap<string, SchemaKind>;
  importedSchemaFields?: ReadonlyMap<string, ReadonlyArray<RecordFieldSchema>>;
  importedNullishSchemas?: ReadonlyMap<string, ReadonlyMap<string, TypeNode>>;
  importedTaggedUnionVariants?: ReadonlyMap<
    string,
    ImportedTaggedUnionVariants
  >;
}

/** Module-level facts. Expression scopes and output state belong to each emitter. */
export class ProgramFacts {
  readonly adapterSchemaNames = new Set<string>();
  readonly bindings = new Map<string, BindingDeclaration>();
  readonly checkedTaggedSchemas = new Map<string, TaggedUnionSchema>();
  readonly declaredErrorUnions = new Map<string, readonly ErrorDeclaration[]>();
  readonly declaredTypeNames = new Set<string>();
  readonly decodedJsParameters = new WeakSet<TypeNode>();
  readonly destructuredBindings = new Set<string>();
  readonly effectModuleBindings = new Set<string>();
  readonly errorCodecs = new Map<string, string>();
  readonly genericDataSchemas = new Map<string, number>();
  readonly genericSchemaDeclarations = new Map<string, SchemaDeclaration>();
  readonly identityRecordSchemas = new Set<string>();
  readonly importedTaggedFactories = new Map<string, string>();
  readonly importedTaggedUnionNames = new Set<string>();
  readonly moduleNamespaceBindings = new Set<string>();
  readonly nullishSchemaFields = new Map<string, Map<string, TypeNode>>();
  readonly recordContracts = new Map<
    string,
    import("../ast/types.js").RecordTypeNode
  >();
  readonly recursiveTaggedUnions = new Set<string>();
  readonly runtimeSchemaNames = new Set<string>();
  readonly schemaRecordFields = new Map<string, RecordFieldSchema[]>();
  readonly services = new Map<string, ServiceDeclaration>();
  readonly staticSchemas = new Set<string>();
  readonly taggedUnionNames = new Set<string>();
  readonly taggedUnionParameters = new Map<string, TypeParameter[]>();
  readonly taggedUnionSchemas = new Map<string, TaggedUnionSchema>();
  readonly taggedUnionVariants = new Map<string, Set<string>>();
  readonly typeSignatureSchemas = new Map<string, TypeNode>();
  unsafeSchemaBinding = false;
  /** Runtime bindings by module and exported name, independent of local spelling. */
  readonly importedValues = new Map<string, Map<string, string>>();
  readonly typeImportBindings = new Set<string>();
  readonly userEffectBindings = new Set<string>();
  readonly userEsToolkitBindings = new Set<string>();
  readonly userImportBindings = new Set<string>();
  readonly variantFields = new Map<string, string[]>();

  constructor(
    allItems: readonly TopLevelDeclaration[],
    options: AnalysisOptions,
  ) {
    this.loadImports(options);
    collectModuleBindings(this, allItems, options);
    const { staticTypeNames, unverifiedTypeImports } = this.collectRecordTypes(
      allItems,
      options,
    );
    this.collectIdentityRecords(allItems);
    const localErrors = this.collectTaggedUnions(allItems, options);
    this.classifySchemas(allItems, staticTypeNames, unverifiedTypeImports);
    validateErrorPayloads(
      this,
      allItems,
      localErrors,
      staticTypeNames,
      options,
    );
  }
  private loadImports(options: AnalysisOptions) {
    for (const [name, kind] of options.importedSchemaKinds ?? []) {
      this.declaredTypeNames.add(name);
      if (kind === "static") this.staticSchemas.add(name);
      if (kind === "error") this.errorCodecs.set(name, name + ".$schema");
      if (kind === "runtime") this.runtimeSchemaNames.add(name);
    }
    for (const [name, contract] of options.importedRecordContracts ?? [])
      this.recordContracts.set(name, contract);
    for (const [name, fields] of options.importedNullishSchemas ?? [])
      this.nullishSchemaFields.set(name, new Map(fields));
    for (const [name, fields] of options.importedSchemaFields ?? [])
      this.schemaRecordFields.set(name, [...fields]);
    for (const [name, variants] of options.importedTaggedUnionVariants ?? []) {
      if (variants.recursiveSchema) this.recursiveTaggedUnions.add(name);
      if (variants.variantFields) {
        for (const [variantName, fields] of variants.variantFields) {
          if (!this.variantFields.has(variantName))
            this.variantFields.set(variantName, [...fields]);
        }
      }
      if (variants.returnedVariant) {
        this.importedTaggedFactories.set(name, variants.returnedVariant);
        continue;
      }
      this.taggedUnionVariants.set(name, new Set(variants));
      this.importedTaggedUnionNames.add(name);
      if (variants.typeParameters)
        this.taggedUnionParameters.set(name, variants.typeParameters);
    }
  }
  private collectRecordTypes(
    allItems: readonly TopLevelDeclaration[],
    options: AnalysisOptions,
  ) {
    const staticTypeNames = new Set<string>();
    const unverifiedTypeImports = new Set<string>();
    const addTypeImport = (name: string) => {
      staticTypeNames.add(name);
      if (!options.importedGenericContracts?.has(name))
        unverifiedTypeImports.add(name);
    };
    // A static import can also be a failed factory lookup. Only verified
    // generic contracts should turn the enclosing record into a contract.
    for (const name of this.staticSchemas) addTypeImport(name);
    for (const [name] of this.recordContracts) staticTypeNames.add(name);
    for (const item of allItems) {
      if (item.kind === "ImportDeclaration") {
        for (const spec of item.specifiers)
          if (item.isTypeOnly || spec.isTypeOnly)
            addTypeImport(spec.local.name);
        if (item.isTypeOnly && item.defaultBinding)
          addTypeImport(item.defaultBinding.name);
        continue;
      }
      const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
      if (
        decl.kind === "SchemaDeclaration" &&
        decl.body.kind === "TypeSignatureSchema"
      ) {
        if (!decl.body.runtimeAlias) staticTypeNames.add(decl.id.name);
        if (!decl.typeParams?.length) {
          this.typeSignatureSchemas.set(decl.id.name, decl.body.signature);
        }
      } else if (
        decl.kind === "SchemaDeclaration" &&
        decl.body.kind === "RefinementSchema" &&
        !decl.typeParams?.length
      ) {
        const inferred = nullishRefinementType(
          decl.body.baseType,
          decl.body.refinement,
          allItems,
        );
        if (inferred) this.typeSignatureSchemas.set(decl.id.name, inferred);
      }
    }
    for (const item of allItems) {
      const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
      if (
        decl.kind === "SchemaDeclaration" &&
        decl.body.kind === "RecordSchema"
      ) {
        const fields = new Map<string, TypeNode>();
        for (const field of decl.body.fields) {
          const resolvedFieldType =
            nullishRefinementType(
              field.typeAnnotation,
              field.refinement,
              allItems,
            ) ?? this.unwrapTypeAlias(field.typeAnnotation);
          if (
            resolvedFieldType?.kind === "TypeReferenceNode" &&
            resolvedFieldType.name.name === "JSNullish"
          ) {
            fields.set(field.name.name, resolvedFieldType);
          }
        }
        if (fields.size) this.nullishSchemaFields.set(decl.id.name, fields);
      }
    }

    return { staticTypeNames, unverifiedTypeImports };
  }
  private readonly isSchemaShadowed = (name: string): boolean =>
    isEmitterSchemaNameShadowed(this, name);

  private collectIdentityRecords(allItems: readonly TopLevelDeclaration[]) {
    // Conservative whitelist: only local, non-transforming record codecs are used
    // for generated Effect callback adapters. Optional/defaulted fields can change
    // their encoded representation and are deliberately excluded.
    const identityType = (type: TypeNode): boolean => {
      if (type.kind === "LiteralTypeNode") return true;
      if (type.kind === "UnionTypeNode") return type.types.every(identityType);
      if (type.kind === "ParenthesizedTypeNode")
        return identityType(type.typeNode);
      return (
        type.kind === "TypeReferenceNode" &&
        !type.typeArgs?.length &&
        (isGenericSchemaPrimitive(type.name.name, this.isSchemaShadowed) ||
          this.identityRecordSchemas.has(type.name.name))
      );
    };
    let addedIdentity = true;
    while (addedIdentity) {
      addedIdentity = false;
      for (const item of allItems) {
        const decl =
          item.kind === "ExportDeclaration" ? item.declaration : item;
        if (
          decl.kind !== "SchemaDeclaration" ||
          decl.body.kind !== "RecordSchema" ||
          decl.typeParams?.length ||
          this.identityRecordSchemas.has(decl.id.name)
        )
          continue;
        if (
          decl.body.fields.every(
            (field) =>
              !field.defaultValue && identityType(field.typeAnnotation),
          )
        ) {
          this.identityRecordSchemas.add(decl.id.name);
          addedIdentity = true;
        }
      }
    }
  }
  private isIdentityTaggedSchema(
    decl: SchemaDeclaration,
    importedIdentitySchemas: ReadonlySet<string> | undefined,
  ): decl is SchemaDeclaration & { body: TaggedUnionSchema } {
    if (
      decl.body.kind !== "TaggedUnionSchema" ||
      this.declaredErrorUnions.has(decl.id.name) ||
      decl.typeParams?.length ||
      decl.body.variants.length === 0
    ) {
      return false;
    }
    return decl.body.variants.every((variant) =>
      variant.fields.every(
        (field) =>
          field.name.name !== "_tag" &&
          field.typeAnnotation.kind === "TypeReferenceNode" &&
          !field.typeAnnotation.typeArgs?.length &&
          (isGenericSchemaPrimitive(
            field.typeAnnotation.name.name,
            this.isSchemaShadowed,
          ) ||
            this.identityRecordSchemas.has(field.typeAnnotation.name.name) ||
            importedIdentitySchemas?.has(field.typeAnnotation.name.name) ===
              true),
      ),
    );
  }

  private collectTaggedUnions(
    allItems: readonly TopLevelDeclaration[],
    options: AnalysisOptions,
  ) {
    const localErrors = localErrorDeclarations(allItems, (name) =>
      options.importedSchemaFields?.get(name),
    );
    for (const [name, decl] of localErrors)
      if (!decl.typeParams?.length) this.errorCodecs.set(name, name + "$Class");
    for (const item of allItems) {
      const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
      if (
        decl.kind === "SchemaDeclaration" &&
        decl.body.kind === "TaggedUnionSchema"
      ) {
        const errors = declaredErrorUnionMembers(decl, localErrors);
        if (errors) {
          this.declaredErrorUnions.set(decl.id.name, errors);
        } else {
          this.taggedUnionNames.add(decl.id.name);
          this.taggedUnionSchemas.set(decl.id.name, decl.body);
        }
        this.taggedUnionParameters.set(decl.id.name, decl.typeParams ?? []);
        this.importedTaggedUnionNames.delete(decl.id.name);
        this.taggedUnionVariants.set(
          decl.id.name,
          new Set(decl.body.variants.map((variant) => variant.name.name)),
        );
        for (const variant of errors ?? decl.body.variants) {
          this.variantFields.set(
            ("id" in variant ? variant.id : variant.name).name,
            variant.fields.map((f) => f.name.name),
          );
        }
      }
    }
    // These codecs can be checked in place without transforming tagged payloads.
    // Optional/defaulted, recursive, generic, and unverified imports stay excluded.
    for (const item of allItems) {
      const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
      if (
        decl.kind === "SchemaDeclaration" &&
        this.isIdentityTaggedSchema(decl, options.importedIdentitySchemas)
      ) {
        this.checkedTaggedSchemas.set(decl.id.name, decl.body);
      }
    }

    return localErrors;
  }
  private classifySchemas(
    allItems: readonly TopLevelDeclaration[],
    staticTypeNames: Set<string>,
    unverifiedTypeImports: Set<string>,
  ) {
    const knownRuntimeSchemas = new Set(this.runtimeSchemaNames);
    for (const item of allItems) {
      const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
      if (
        decl.kind === "SchemaDeclaration" &&
        !decl.typeParams?.length &&
        !staticTypeNames.has(decl.id.name) &&
        (decl.body.kind === "ExpressionSchema" ||
          decl.body.kind === "RefinementSchema" ||
          decl.body.kind === "ImportedTsSchema" ||
          decl.body.kind === "StructuralUnionSchema" ||
          (decl.body.kind === "TypeSignatureSchema" && decl.body.runtimeAlias))
      ) {
        knownRuntimeSchemas.add(decl.id.name);
      }
    }
    let changed = true;
    while (changed) {
      changed = false;
      for (const item of allItems) {
        const decl =
          item.kind === "ExportDeclaration" ? item.declaration : item;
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
              knownRuntimeSchemas,
            )
          ) {
            staticTypeNames.add(decl.id.name);
            changed = true;
          }
        }
      }
    }

    for (const name of findRecursiveTaggedUnions(allItems))
      this.recursiveTaggedUnions.add(name);

    for (const item of allItems) {
      const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
      if (decl.kind === "SchemaDeclaration") {
        if (decl.body.kind === "RecordSchema") {
          this.schemaRecordFields.set(decl.id.name, decl.body.fields);
        }
        if (
          decl.body.kind === "RecordSchema" &&
          staticTypeNames.has(decl.id.name)
        ) {
          this.recordContracts.set(decl.id.name, recordContractType(decl.body));
        } else if (
          (decl.body.kind === "RecordSchema" &&
            !staticTypeNames.has(decl.id.name)) ||
          (decl.body.kind === "TypeSignatureSchema" &&
            decl.body.runtimeAlias) ||
          decl.body.kind === "StructuralUnionSchema" ||
          (decl.body.kind === "TaggedUnionSchema" &&
            !staticTypeNames.has(decl.id.name) &&
            !decl.typeParams?.length &&
            !this.recursiveTaggedUnions.has(decl.id.name)) ||
          decl.body.kind === "RefinementSchema" ||
          decl.body.kind === "ImportedTsSchema" ||
          decl.body.kind === "ExpressionSchema"
        ) {
          this.runtimeSchemaNames.add(decl.id.name);
        }
      }
    }
    for (const item of allItems) {
      const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
      if (
        decl.kind !== "SchemaDeclaration" ||
        !decl.typeParams?.length ||
        this.recordContracts.has(decl.id.name)
      )
        continue;
      if (
        decl.body.kind === "RecordSchema" ||
        (decl.body.kind === "TypeSignatureSchema" && decl.body.runtimeAlias) ||
        decl.body.kind === "StructuralUnionSchema"
      ) {
        this.genericDataSchemas.set(decl.id.name, decl.typeParams.length);
        this.genericSchemaDeclarations.set(decl.id.name, decl);
      } else if (
        decl.body.kind === "TaggedUnionSchema" &&
        !staticTypeNames.has(decl.id.name) &&
        this.canEmitGenericTaggedUnion(decl)
      ) {
        this.genericDataSchemas.set(decl.id.name, decl.typeParams.length);
        this.genericSchemaDeclarations.set(decl.id.name, decl);
      }
    }
    for (const item of allItems) {
      const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
      if (
        decl.kind === "SchemaDeclaration" &&
        !this.runtimeSchemaNames.has(decl.id.name) &&
        !this.genericDataSchemas.has(decl.id.name)
      )
        this.staticSchemas.add(decl.id.name);
    }
  }
  public unwrapTypeAlias(
    type: TypeNode | undefined,
    visited: Set<string> = new Set(),
  ): TypeNode | undefined {
    let curr = type;
    while (
      curr?.kind === "TypeReferenceNode" &&
      !curr.typeArgs?.length &&
      this.typeSignatureSchemas.has(curr.name.name) &&
      !visited.has(curr.name.name)
    ) {
      visited.add(curr.name.name);
      curr = this.typeSignatureSchemas.get(curr.name.name);
    }
    return curr;
  }

  private canEmitGenericTaggedUnion(decl: SchemaDeclaration): boolean {
    if (decl.body.kind !== "TaggedUnionSchema" || !decl.typeParams?.length)
      return false;
    if (this.recursiveTaggedUnions.has(decl.id.name)) return false;
    if (isSchemaBindingShadowed(this)) return false;
    return genericSchemaParametersAreSupported(decl);
  }
}
