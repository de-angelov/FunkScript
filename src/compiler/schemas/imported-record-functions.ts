import type {
  BindingDeclaration,
  FunctionExpression,
  Program,
  RecordTypeNode,
  TypeNode,
} from "../../ast/types.js";
import {
  isRecordContract,
  recordContractType,
} from "../../semantic/record-contracts.js";
import type { SchemaModules } from "./schema-modules.js";

function localRuntimeSchemaNames(program: Program): Set<string> {
  const names = new Set<string>();
  for (const item of program.body) {
    const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
    if (
      decl.kind === "SchemaDeclaration" &&
      !decl.typeParams?.length &&
      (decl.body.kind === "ExpressionSchema" ||
        decl.body.kind === "RefinementSchema" ||
        decl.body.kind === "ImportedTsSchema" ||
        decl.body.kind === "StructuralUnionSchema" ||
        (decl.body.kind === "TypeSignatureSchema" && decl.body.runtimeAlias))
    ) {
      names.add(decl.id.name);
    }
  }
  return names;
}

/** A direct contract must be declared in the imported module. */
export function directContract(program: Program | undefined, name: string) {
  const entry = program?.body.find(
    (part) =>
      part.kind === "ExportDeclaration" &&
      part.declaration.kind === "SchemaDeclaration" &&
      part.declaration.id.name === name,
  );
  if (
    program &&
    entry?.kind === "ExportDeclaration" &&
    entry.declaration.kind === "SchemaDeclaration" &&
    entry.declaration.body.kind === "RecordSchema" &&
    isRecordContract(
      entry.declaration.body,
      undefined,
      undefined,
      localRuntimeSchemaNames(program),
    )
  )
    return recordContractType(entry.declaration.body);
}

/** Resolve only unambiguous FunkScript functions; unknown targets remain restricted. */
export function recordFunctionResolver({ targetOf, programAt }: SchemaModules) {
  const hasOptional = (node: TypeNode | undefined): boolean =>
    node?.kind === "RecordTypeNode" &&
    node.fields.some(
      (field) =>
        Boolean(field.optional || field.defaultValue) ||
        hasOptional(field.typeAnnotation),
    );
  const localContract = (
    program: Program,
    file: string,
    name: string,
  ): RecordTypeNode | undefined => {
    const runtimeNames = localRuntimeSchemaNames(program);
    for (const item of program.body) {
      const declaration =
        item.kind === "ExportDeclaration" ? item.declaration : item;
      if (
        declaration.kind === "SchemaDeclaration" &&
        declaration.id.name === name &&
        declaration.body.kind === "RecordSchema" &&
        isRecordContract(declaration.body, undefined, undefined, runtimeNames)
      )
        return recordContractType(declaration.body);
    }
    for (const item of program.body) {
      if (item.kind !== "ImportDeclaration") continue;
      const spec = item.specifiers.find((part) => part.local.name === name);
      if (!spec) continue;
      const target = targetOf(item, file);
      const imported = target ? programAt(target) : undefined;
      const contract = directContract(imported, spec.imported.name);
      if (contract) return contract;
    }
    return undefined;
  };
  const positionsOf = (
    fn: FunctionExpression,
    program: Program,
    file: string,
  ): ReadonlySet<number> | undefined => {
    const positions = new Set<number>();
    fn.params.forEach((param, index) => {
      const type = param.typeAnnotation;
      if (
        hasOptional(
          type?.kind === "TypeReferenceNode"
            ? (localContract(program, file, type.name.name) ?? type)
            : type,
        )
      )
        positions.add(index);
    });
    return positions.size ? positions : undefined;
  };

  const resolveLocal = (
    program: Program,
    file: string,
    name: string,
    seen: Set<string>,
  ): ReadonlySet<number> | undefined => {
    const key = `${file}\0local\0${name}`;
    if (seen.has(key)) return undefined;
    const next = new Set(seen).add(key);
    const bindings: BindingDeclaration[] = [];
    for (const item of program.body) {
      const declaration =
        item.kind === "ExportDeclaration" ? item.declaration : item;
      if (
        declaration.kind === "BindingDeclaration" &&
        "name" in declaration.id &&
        declaration.id.name === name
      )
        bindings.push(declaration);
    }
    if (bindings.length > 1) return undefined;
    const binding = bindings[0];
    if (binding) {
      if (binding.isMut || binding.isJs) return undefined;
      if (binding.init.kind === "FunctionExpression")
        return positionsOf(binding.init, program, file);
      return binding.init.kind === "Identifier"
        ? resolveLocal(program, file, binding.init.name, next)
        : undefined;
    }
    for (const item of program.body) {
      if (item.kind !== "ImportDeclaration" || item.isTypeOnly) continue;
      const spec = item.specifiers.find(
        (part) => !part.isTypeOnly && part.local.name === name,
      );
      const importedName =
        spec?.imported.name ??
        (item.defaultBinding?.name === name ? "default" : undefined);
      if (!importedName) continue;
      const target = targetOf(item, file);
      return target ? resolveExport(target, importedName, next) : undefined;
    }
    return undefined;
  };
  const resolveExport = (
    file: string,
    name: string,
    seen: Set<string>,
  ): ReadonlySet<number> | undefined => {
    const key = `${file}\0export\0${name}`;
    if (seen.has(key)) return undefined;
    const program = programAt(file);
    if (!program) return undefined;
    const next = new Set(seen).add(key);
    if (name === "default") {
      const entry = program.body.find(
        (item) => item.kind === "ExportDefaultDeclaration",
      );
      if (entry?.kind !== "ExportDefaultDeclaration") return undefined;
      if (entry.expression.kind === "FunctionExpression")
        return positionsOf(entry.expression, program, file);
      return entry.expression.kind === "Identifier"
        ? resolveLocal(program, file, entry.expression.name, next)
        : undefined;
    }
    const entry = program.body.find(
      (item) =>
        item.kind === "ExportDeclaration" &&
        item.declaration.kind === "BindingDeclaration" &&
        "name" in item.declaration.id &&
        item.declaration.id.name === name,
    );
    return entry ? resolveLocal(program, file, name, next) : undefined;
  };

  return resolveExport;
}
