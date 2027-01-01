import {
  resolveSchemaUnions,
  type SchemaKind,
} from "../../semantic/runtime-unions.js";
import {
  classifyModuleSchemas,
  type ModuleSchemaClassification,
} from "../../semantic/schema-classification.js";
import type {
  ErrorDeclaration,
  ExportFromDeclaration,
  ImportDeclaration,
  ImportSpecifier,
  Program,
  SchemaDeclaration,
  ServiceDeclaration,
} from "../../ast/types.js";
import { isEffectCompanionImport } from "../../semantic/schema-type-names.js";
import { schemaSource } from "./schema-source.js";

/** Source reads, parsed modules and cycle guards live for one analysis. */
export function createSchemaModules(
  virtualSources?: ReadonlyMap<string, string>,
) {
  const programs = new Map<string, Program | undefined>();
  const { targetOf, parse } = schemaSource(virtualSources);
  type ExportCandidate =
    | { kind: "schema"; declaration: SchemaDeclaration }
    | { kind: "error"; declaration: ErrorDeclaration }
    | { kind: "service"; declaration: ServiceDeclaration }
    | {
        kind: "reexport";
        declaration: ExportFromDeclaration;
        spec: ImportSpecifier;
      }
    | { kind: "other" };
  const exportCandidates = (
    program: Program,
    name: string,
  ): ExportCandidate[] => {
    const candidates: ExportCandidate[] = [];
    for (const item of program.body) {
      if (item.kind === "ExportDeclaration") {
        const declaration = item.declaration;
        if (
          declaration.kind === "SchemaDeclaration" &&
          declaration.id.name === name
        )
          candidates.push({ kind: "schema", declaration });
        else if (
          declaration.kind === "ErrorDeclaration" &&
          declaration.id.name === name
        )
          candidates.push({ kind: "error", declaration });
        else if (
          declaration.kind === "ServiceDeclaration" &&
          declaration.id.name === name
        )
          candidates.push({ kind: "service", declaration });
        else if (
          declaration.kind === "BindingDeclaration" &&
          "name" in declaration.id &&
          declaration.id.name === name
        )
          candidates.push({ kind: "other" });
      } else if (item.kind === "ExportFromDeclaration") {
        for (const spec of item.specifiers)
          if (spec.local.name === name)
            candidates.push({ kind: "reexport", declaration: item, spec });
      }
    }
    return candidates;
  };
  const schemaKinds = new Map<string, ReadonlyMap<string, SchemaKind>>();
  const classifications = new Map<string, ModuleSchemaClassification>();
  const exportedKind = (
    file: string,
    name: string,
    seen = new Set<string>(),
  ): SchemaKind | undefined => {
    const key = file + "\0" + name;
    if (seen.has(key)) return;
    seen.add(key);
    const program = programAt(file);
    if (!program) return;
    const candidates = exportCandidates(program, name);
    if (candidates.length === 2) {
      const hasBinding = candidates.some((c) => c.kind === "other");
      const schemaCandidate = candidates.find((c) => c.kind === "schema");
      if (
        hasBinding &&
        schemaCandidate &&
        schemaCandidate.declaration.body.kind === "TypeSignatureSchema"
      ) {
        return "runtime";
      }
      return;
    }
    if (candidates.length !== 1) return;
    const candidate = candidates[0];
    if (
      !candidate ||
      candidate.kind === "other" ||
      candidate.kind === "service"
    )
      return;
    if (candidate.kind === "schema" || candidate.kind === "error")
      return schemaKinds.get(file)?.get(name);
    if (candidate.declaration.isTypeOnly || candidate.spec.isTypeOnly)
      return "static";
    const target = targetOf(candidate.declaration, file);
    return target
      ? exportedKind(target, candidate.spec.imported.name, seen)
      : undefined;
  };
  const programAt = (file: string): Program | undefined => {
    if (programs.has(file)) return programs.get(file);
    let program = parse(file);
    if (program) {
      // Break cyclic module traversals before resolving imported members.
      programs.set(file, undefined);
      const imports = new Map<string, SchemaKind>();
      const importedGenericContracts = new Set<string>();
      for (const entry of program.body) {
        if (entry.kind !== "ImportDeclaration") continue;
        const target = targetOf(entry, file);
        if (!target) continue;
        for (const spec of entry.specifiers) {
          const isTypeOnly = entry.isTypeOnly || spec.isTypeOnly;
          if (!/^[A-Z]/.test(spec.local.name)) continue;
          if (!isTypeOnly && isEffectCompanionImport(entry, spec)) continue;
          const kind = exportedKind(target, spec.imported.name);
          if (!isTypeOnly && kind !== undefined)
            imports.set(spec.local.name, kind);
          if (kind === "static" || isTypeOnly) {
            const resolved = schemaExport(target, spec.imported.name, "type");
            if (
              resolved &&
              classifications
                .get(resolved.file)
                ?.directGenericContracts.has(resolved.declaration.id.name)
            ) {
              importedGenericContracts.add(spec.local.name);
            }
          }
        }
      }
      const result = resolveSchemaUnions(program, imports);
      program = result.program;
      schemaKinds.set(file, result.kinds);
      classifications.set(
        file,
        classifyModuleSchemas(program, {
          importedSchemaKinds: imports,
          importedGenericContracts,
        }),
      );
    }
    programs.set(file, program);
    return program;
  };
  const classificationAt = (
    file: string,
  ): ModuleSchemaClassification | undefined => {
    programAt(file);
    return classifications.get(file);
  };

  // Record types can cross type-only re-exports. Runtime codecs cannot.
  function schemaExport(
    file: string,
    name: string,
    mode: "type" | "value" | "data",
    seen = new Set<string>(),
  ) {
    const visited = new Set(seen);
    while (true) {
      const key =
        mode === "data" ? `${file}\0data-export\0${name}` : `${file}\0${name}`;
      if (visited.has(key)) return;
      visited.add(key);
      const program = programAt(file);
      if (!program) return;
      const candidates = exportCandidates(program, name);
      if (candidates.length !== 1) return;
      const candidate = candidates[0];
      if (!candidate) return;
      if (candidate.kind === "schema")
        return {
          file,
          program,
          declaration: candidate.declaration,
          seen: visited,
        };
      if (candidate.kind !== "reexport") return;
      if (
        mode !== "type" &&
        (candidate.declaration.isTypeOnly || candidate.spec.isTypeOnly)
      )
        return;
      const target = targetOf(candidate.declaration, file);
      if (!target) return;
      file = target;
      name = candidate.spec.imported.name;
    }
  }

  function serviceExport(
    file: string,
    name: string,
  ): ServiceDeclaration | undefined {
    const visited = new Set<string>();
    while (true) {
      const key = `${file}\0${name}`;
      if (visited.has(key)) return;
      visited.add(key);
      const program = programAt(file);
      if (!program) return;
      const candidates = exportCandidates(program, name);
      if (candidates.length !== 1) return;
      const candidate = candidates[0];
      if (!candidate) return;
      if (candidate.kind === "service") return candidate.declaration;
      if (candidate.kind !== "reexport") return;
      if (candidate.declaration.isTypeOnly || candidate.spec.isTypeOnly) return;
      const target = targetOf(candidate.declaration, file);
      if (!target) return;
      file = target;
      name = candidate.spec.imported.name;
    }
  }

  return {
    targetOf,
    programAt,
    classificationAt,
    exportedKind,
    schemaExport,
    serviceExport,
  };
}

export type SchemaModules = ReturnType<typeof createSchemaModules>;

/** A runtime reference must identify exactly one local declaration or value import. */
export function runtimeSchemaBinding(program: Program, name: string) {
  type Binding =
    | { local: SchemaDeclaration }
    | { item: ImportDeclaration; spec: ImportSpecifier };
  let match: Binding | undefined;
  for (const item of program.body) {
    const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
    if (decl.kind === "SchemaDeclaration" && decl.id.name === name) {
      if (match) return;
      match = { local: decl };
    } else if (item.kind === "ImportDeclaration" && !item.isTypeOnly) {
      for (const spec of item.specifiers) {
        if (spec.isTypeOnly || spec.local.name !== name) continue;
        if (match) return;
        match = { item, spec };
      }
    }
  }
  return match;
}
