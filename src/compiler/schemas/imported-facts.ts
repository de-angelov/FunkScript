import { type SchemaKind } from "../../semantic/runtime-unions.js";
import { collectNullishSchemas } from "../../semantic/nullish-projection.js";
import * as path from "node:path";
import type {
  Program,
  RecordFieldSchema,
  RecordTypeNode,
  TypeNode,
} from "../../ast/types.js";
import {
  directContract,
  recordFunctionResolver,
} from "./imported-record-functions.js";
import { createSchemaModules } from "./schema-modules.js";
import { createDataResolver, isIdentityRecord } from "./imported-data.js";
import { genericExportResolver } from "./imported-generics.js";
import { taggedExportResolver } from "./imported-tagged.js";

export function resolveImportedFacts(
  ast: Program,
  filename: string,
  virtualSources?: ReadonlyMap<string, string>,
) {
  const modules = createSchemaModules(virtualSources);
  const {
    targetOf,
    programAt,
    classificationAt,
    exportedKind,
    schemaExport,
    serviceExport,
  } = modules;
  const { resolveDataLocal, resolveDataExport } = createDataResolver(modules);
  const resolveGenericExport = genericExportResolver(modules, resolveDataLocal);
  const resolveTaggedUnionExport = taggedExportResolver(modules);
  const resolveExport = recordFunctionResolver(modules);
  const importedRecordFunctions = new Map<string, ReadonlySet<number>>();
  const importedRecordContracts = new Map<string, RecordTypeNode>();
  const importedIdentitySchemas = new Set<string>();
  const importedGenericDataSchemas = new Map<string, number>();
  const importedSchemaKinds = new Map<string, SchemaKind>();
  const importedDataSchemas = new Set<string>();
  const importedNullishSchemas = new Map<string, Map<string, TypeNode>>();
  const importedGenericContracts = new Set<string>();
  const importedTaggedUnionVariants = new Map<string, Set<string>>();
  const importedSchemaFields = new Map<string, RecordFieldSchema[]>();
  const importedServices = new Map<string, ReadonlySet<string>>();
  collectNullishSchemas(
    ast.body,
    importedNullishSchemas,
    filename,
    programAt,
    targetOf,
    classificationAt,
  );
  for (const item of ast.body) {
    if (item.kind !== "ImportDeclaration") continue;
    const target = targetOf(item, filename);
    if (!target) continue;
    for (const spec of item.specifiers) {
      const imported = programAt(target);
      const kind = exportedKind(target, spec.imported.name);
      if (kind !== undefined)
        importedSchemaKinds.set(
          spec.local.name,
          item.isTypeOnly || spec.isTypeOnly ? "static" : kind,
        );
      const contract =
        kind === "runtime"
          ? undefined
          : directContract(
              imported,
              spec.imported.name,
              classificationAt(target),
            );
      if (contract) importedRecordContracts.set(spec.local.name, contract);
      if (!item.isTypeOnly && !spec.isTypeOnly) {
        const value = schemaExport(target, spec.imported.name, "value");
        if (value && isIdentityRecord(value.program, value.declaration))
          importedIdentitySchemas.add(spec.local.name);
      }
      const taggedVariants = resolveTaggedUnionExport(
        target,
        spec.imported.name,
        new Set(),
      );
      if (taggedVariants) {
        if (taggedVariants.recursiveSchema)
          importedTaggedUnionVariants.set(spec.local.name, taggedVariants);
        let localName = spec.local.name;
        if (spec.imported.name !== taggedVariants.schemaName) {
          let relative = path
            .relative(
              path.dirname(path.resolve(filename)),
              taggedVariants.sourceFile,
            )
            .replace(/\\/g, "/")
            .replace(/\.funx?$/, ".js");
          if (!relative.startsWith(".")) relative = `./${relative}`;
          localName = `import(${JSON.stringify(relative)}).${taggedVariants.schemaName}`;
        }
        if (
          taggedVariants.returnedVariant &&
          !item.isTypeOnly &&
          !spec.isTypeOnly
        ) {
          importedTaggedUnionVariants.set(spec.local.name, taggedVariants);
          const parent = Object.assign(new Set(taggedVariants), {
            typeParameters: taggedVariants.typeParameters,
            schemaName: taggedVariants.schemaName,
            sourceFile: taggedVariants.sourceFile,
            variantFields: taggedVariants.variantFields,
          });
          importedTaggedUnionVariants.set(localName, parent);
        } else {
          importedTaggedUnionVariants.set(localName, taggedVariants);
        }
      }
      const resolvedRecord = schemaExport(target, spec.imported.name, "type");
      const recordSchema = resolvedRecord?.declaration;
      if (
        resolvedRecord &&
        recordSchema?.body.kind === "RecordSchema" &&
        recordSchema.typeParams?.length &&
        classificationAt(resolvedRecord.file)?.directGenericContracts.has(
          recordSchema.id.name,
        )
      )
        importedGenericContracts.add(spec.local.name);
      if (
        recordSchema?.body.kind === "RecordSchema" &&
        !recordSchema.typeParams?.length
      )
        importedSchemaFields.set(spec.local.name, recordSchema.body.fields);
      if (item.isTypeOnly || spec.isTypeOnly) continue;
      const service = serviceExport(target, spec.imported.name);
      if (service && !service.typeParams?.length)
        importedServices.set(
          spec.local.name,
          new Set(service.members.map((member) => member.name.name)),
        );
      if (resolveDataExport(target, spec.imported.name))
        importedDataSchemas.add(spec.local.name);
      const arity = resolveGenericExport(target, spec.imported.name);
      if (arity !== undefined)
        importedGenericDataSchemas.set(spec.local.name, arity);
      const positions = resolveExport(target, spec.imported.name, new Set());
      if (positions) importedRecordFunctions.set(spec.local.name, positions);
    }
    if (!item.isTypeOnly && item.defaultBinding) {
      const positions = resolveExport(target, "default", new Set());
      if (positions)
        importedRecordFunctions.set(item.defaultBinding.name, positions);
    }
    if (!item.isTypeOnly && item.namespaceBinding) {
      const program = programAt(target);
      if (!program) continue;
      for (const entry of program.body) {
        const name =
          entry.kind === "ExportDeclaration" &&
          entry.declaration.kind === "BindingDeclaration" &&
          "name" in entry.declaration.id
            ? entry.declaration.id.name
            : entry.kind === "ExportDefaultDeclaration"
              ? "default"
              : undefined;
        if (!name) continue;
        const positions = resolveExport(target, name, new Set());
        if (positions)
          importedRecordFunctions.set(
            `${item.namespaceBinding.name}.${name}`,
            positions,
          );
      }
    }
  }
  return {
    importedRecordContracts,
    importedIdentitySchemas,
    importedGenericDataSchemas,
    importedDataSchemas,
    importedNullishSchemas,
    importedTaggedUnionVariants,
    importedSchemaFields,
    importedGenericContracts,
    importedSchemaKinds,
    importedRecordFunctions,
    importedServices,
  };
}
