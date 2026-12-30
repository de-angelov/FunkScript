import { collectNullishSchemas } from "../schemas/nullish-projection.js";
import { isSchemaAdapter } from "../schemas/adapter.js";
import { walkAst } from "../../ast/walk.js";
import { type TopLevelDeclaration } from "../../ast/types.js";
import { FunkScriptError } from "../../errors.js";
import { collectBindingNames } from "../../ast/bindings.js";
import type { ProgramFacts, AnalysisOptions } from "./program-facts.js";

export function collectModuleBindings(
  facts: ProgramFacts,
  allItems: readonly TopLevelDeclaration[],
  options: AnalysisOptions,
) {
  // Source-map emission renders declarations individually, but resolution
  // still needs the bindings from the complete source program.
  let unsafeSchemaBinding = false;

  walkAst(allItems, (node) => {
    if (
      node.kind === "BindingDeclaration" &&
      node.isJs &&
      node.init.kind === "FunctionExpression"
    ) {
      for (const p of node.init.params)
        if (p.name.kind === "Identifier" && p.typeAnnotation)
          facts.decodedJsParameters.add(p.typeAnnotation);
    }
  });
  if (!options.importedNullishSchemas)
    collectNullishSchemas(allItems, facts.nullishSchemaFields);
  function recordValue(source: string, exported: string, local: string) {
    const values =
      facts.importedValues.get(source) ?? new Map<string, string>();
    if (!values.has(exported)) values.set(exported, local);
    facts.importedValues.set(source, values);
  }
  const schemaAdapters = new Set<string>();
  validateImportedGenerics(allItems, options);
  for (const item of allItems) {
    const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
    if (item.kind === "ImportDeclaration") {
      if (item.defaultBinding?.name === "Schema") unsafeSchemaBinding = true;
      for (const spec of item.specifiers) {
        if (
          spec.local.name === "Schema" &&
          (item.isTypeOnly ||
            spec.isTypeOnly ||
            item.source.raw !== '"effect"' ||
            spec.imported.name !== "Schema")
        )
          unsafeSchemaBinding = true;
      }
      if (
        item.namespaceBinding?.name === "Schema" &&
        (item.isTypeOnly || item.source.raw !== '"effect/Schema"')
      )
        unsafeSchemaBinding = true;
      const source = item.source.raw.slice(1, -1);
      const bindings = item.isTypeOnly
        ? facts.typeImportBindings
        : facts.userImportBindings;
      if (item.defaultBinding) bindings.add(item.defaultBinding.name);
      for (const spec of item.specifiers) {
        const local = spec.local.name;
        if (item.isTypeOnly || spec.isTypeOnly) {
          facts.typeImportBindings.add(local);
          continue;
        }
        facts.userImportBindings.add(local);
        recordValue(source, spec.imported.name, local);
        if (isSchemaAdapter(source, spec.imported.name))
          schemaAdapters.add(local);
      }
      if (item.namespaceBinding) {
        const name = item.namespaceBinding.name;
        bindings.add(name);
        if (!item.isTypeOnly) {
          facts.moduleNamespaceBindings.add(name);
          recordValue(source, "*", name);
        }
      }
    }
    if (item.kind === "ImportDeclaration" && item.source.raw === '"effect"') {
      for (const spec of item.specifiers)
        facts.userEffectBindings.add(spec.local.name);
    }
    if (
      item.kind === "ImportDeclaration" &&
      item.source.raw === '"es-toolkit"'
    ) {
      for (const spec of item.specifiers)
        facts.userEsToolkitBindings.add(spec.local.name);
    }
    if (
      item.kind === "ImportDeclaration" &&
      /^"effect(?:\/|")/.test(item.source.raw)
    ) {
      for (const spec of item.specifiers)
        facts.effectModuleBindings.add(spec.local.name);
      if (item.namespaceBinding) {
        facts.effectModuleBindings.add(item.namespaceBinding.name);
        if (item.source.raw === `"effect/${item.namespaceBinding.name}"`) {
          facts.userEffectBindings.add(item.namespaceBinding.name);
        }
      }
    }
    if (
      decl.kind === "SchemaDeclaration" ||
      decl.kind === "ErrorDeclaration" ||
      decl.kind === "ServiceDeclaration"
    ) {
      facts.declaredTypeNames.add(decl.id.name);
    }
    if (decl.kind === "ServiceDeclaration")
      facts.services.set(decl.id.name, decl);
    if (decl.kind === "BindingDeclaration") {
      if ("name" in decl.id) facts.bindings.set(decl.id.name, decl);
      else
        for (const name of collectBindingNames(decl.id))
          facts.destructuredBindings.add(name);
    }
  }
  for (const [name, binding] of facts.bindings) {
    if (
      binding.id.kind !== "UpperIdentifier" ||
      binding.isMut ||
      binding.isJs ||
      binding.init.kind !== "CallExpression"
    )
      continue;
    const callee = binding.init.callee;
    if (
      (callee.kind === "Identifier" || callee.kind === "UpperIdentifier") &&
      schemaAdapters.has(callee.name)
    ) {
      facts.adapterSchemaNames.add(name);
      facts.declaredTypeNames.add(name);
      facts.runtimeSchemaNames.add(name);
    }
  }
  facts.unsafeSchemaBinding = unsafeSchemaBinding;
}
function validateImportedGenerics(
  allItems: readonly TopLevelDeclaration[],
  options: AnalysisOptions,
) {
  if (!options.validateImportedGenericSchemas) return;
  for (const item of allItems) {
    const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
    if (decl.kind !== "SchemaDeclaration") continue;
    walkAst(decl, (node) => {
      if (
        node.kind === "TypeReferenceNode" &&
        node.typeArgs?.length &&
        options.importedRecordContracts?.has(node.name.name) &&
        !options.importedGenericDataSchemas?.has(node.name.name) &&
        !options.importedGenericContracts?.has(node.name.name)
      ) {
        throw new FunkScriptError(
          `Cannot derive a runtime schema for imported generic '${node.name.name}' here. Instantiate its schema factory explicitly.`,
          node.span,
        );
      }
    });
  }
}
