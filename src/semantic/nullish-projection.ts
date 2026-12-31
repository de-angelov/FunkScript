import { walkAst } from "../ast/walk.js";
import { isSchemaAdapter } from "./adapter.js";
import {
  classifyModuleSchemas,
  type ModuleSchemaClassification,
} from "./schema-classification.js";
import { hasModuleBinding } from "../ast/bindings.js";
import { isJSNullishType, nullishRefinementType } from "../ast/fields.js";
import type {
  BindingDeclaration,
  Expression,
  Span,
  ExportFromDeclaration,
  ImportDeclaration,
  Program,
  TypeNode,
  TypeReferenceNode,
  RecordTypeNode,
  TopLevelDeclaration,
} from "../ast/types.js";
import { flattenPipelineStages } from "../ast/pipelines.js";

/** Only follow transforms whose output fields are known at compile time. */
function projectNullishFields(
  record: RecordTypeNode,
  refinement: Expression,
  body: readonly TopLevelDeclaration[],
): RecordTypeNode | undefined {
  let fields = record.fields;
  for (const stage of flattenPipelineStages(refinement)) {
    if (stage.kind !== "CallExpression") return;
    let call = stage;
    if (
      stage.callee.kind === "Identifier" &&
      stage.callee.name === "mapFields"
    ) {
      if (
        hasModuleBinding(body, "mapFields") ||
        stage.args[0]?.kind !== "CallExpression"
      )
        return;
      call = stage.args[0];
    }
    const { callee, args } = call;
    const name =
      callee.kind === "Identifier" && !hasModuleBinding(body, callee.name)
        ? callee.name
        : call !== stage &&
            callee.kind === "MemberExpression" &&
            callee.object.kind === "UpperIdentifier" &&
            callee.object.name === "Struct"
          ? callee.property.name
          : undefined;
    if (name === "check" || name === "brand") continue;
    if (args.length !== 1) return;
    const [arg] = args;
    if (!arg) return;
    if (name === "pick" || name === "omit") {
      if (arg.kind !== "ArrayExpression") return;
      const keys = new Set<string>();
      for (const item of arg.elements) {
        const part = item.kind === "StringLiteral" ? item.parts[0] : undefined;
        if (
          item.kind !== "StringLiteral" ||
          item.parts.length !== 1 ||
          part?.kind !== "StringRawPart"
        )
          return;
        keys.add(part.value);
      }
      fields = fields.filter(
        (f) => keys.has(f.name.name) === (name === "pick"),
      );
      continue;
    }
    if (name !== "map") return;
    if (
      arg.kind === "Identifier" &&
      ["optionalKey", "requiredKey"].includes(arg.name) &&
      !hasModuleBinding(body, arg.name)
    )
      continue;
    const js =
      arg.kind === "UpperIdentifier" &&
      arg.name === "JSNullish" &&
      call === stage;
    if (!js && !nullishRefinementType(record, arg, body)) return;
    fields = fields.map((field) => ({
      ...field,
      typeAnnotation: isJSNullishType(field.typeAnnotation)
        ? field.typeAnnotation
        : {
            kind: "TypeReferenceNode",
            name: {
              kind: "UpperIdentifier",
              name: "JSNullish",
              span: arg.span,
            },
            typeArgs: [field.typeAnnotation],
            span: arg.span,
          },
    }));
  }
  return { ...record, fields };
}

function isExternalSchema(
  binding: BindingDeclaration,
  body: readonly TopLevelDeclaration[],
): boolean {
  if (
    binding.id.kind !== "UpperIdentifier" ||
    binding.isMut ||
    binding.isJs ||
    binding.init.kind !== "CallExpression"
  )
    return false;
  const { callee } = binding.init;
  if (callee.kind !== "Identifier" && callee.kind !== "UpperIdentifier")
    return false;
  return body.some(
    (item) =>
      item.kind === "ImportDeclaration" &&
      !item.isTypeOnly &&
      item.specifiers.some(
        (spec) =>
          !spec.isTypeOnly &&
          spec.local.name === callee.name &&
          isSchemaAdapter(item.source.raw.slice(1, -1), spec.imported.name),
      ),
  );
}

/** A uniform map establishes the representation of every retained field.
 * External validators own the actual keys and types. Track only accesses
 * requested by this consumer and let TypeScript check them on the real schema.
 * This is matching metadata only, never a validator or a type assertion.
 */
function accessedFields(
  body: readonly TopLevelDeclaration[],
): RecordTypeNode["fields"] {
  const keys = new Map<string, Span>();
  walkAst(body, (node) => {
    if (node.kind === "MemberExpression")
      keys.set(node.property.name, node.property.span);
    if (node.kind === "RecordPatternField" && !node.isRest)
      keys.set(node.key.name, node.key.span);
  });
  return Array.from(keys, ([name, span]) => ({
    kind: "RecordTypeField",
    name: { kind: "Identifier", name, span },
    span,
    typeAnnotation: {
      kind: "TypeReferenceNode",
      name: { kind: "UpperIdentifier", name: "Unknown", span },
      span,
    },
  }));
}

/** Shared by the full compiler and standalone emitters such as the playground. */
export function collectNullishSchemas(
  body: readonly TopLevelDeclaration[],
  output: Map<string, Map<string, TypeNode>>,
  filename = "",
  programAt: (file: string) => Program | undefined = () => undefined,
  targetOf: (
    item: ImportDeclaration | ExportFromDeclaration,
    from: string,
  ) => string | undefined = () => undefined,
  classificationAt?: (file: string) => ModuleSchemaClassification | undefined,
): void {
  let requested: RecordTypeNode["fields"] | undefined;
  const localClassifications = new Map<string, ModuleSchemaClassification>();
  const classificationOf = (
    file: string,
    program: { readonly body: readonly TopLevelDeclaration[] },
  ): ModuleSchemaClassification => {
    if (file !== filename) {
      const resolved = classificationAt?.(file);
      if (resolved) return resolved;
    }
    let cached = localClassifications.get(file);
    if (!cached) {
      cached = classifyModuleSchemas(program);
      localClassifications.set(file, cached);
    }
    return cached;
  };
  // A schema's decoded nullish fields retain the raw JS representation. Keep
  // this metadata separate from record contracts: schemas still require their
  // own decoding and must not acquire record-forwarding semantics.
  const nullishRecords = new Map<
    string,
    RecordTypeNode | TypeReferenceNode | undefined
  >();
  const resolveNullishRecord = (
    file: string,
    name: string,
    local = false,
    includePlainFields = false,
  ): RecordTypeNode | TypeReferenceNode | undefined => {
    const key = `${file}\0${local}\0${includePlainFields}\0${name}`;
    if (nullishRecords.has(key)) return nullishRecords.get(key);
    // Stop recursive references while resolving fields in their defining module.
    nullishRecords.set(key, undefined);
    const program = file === filename ? { body } : programAt(file);
    if (!program) return undefined;
    const found: Array<
      | {
          kind: "schema";
          declaration: import("../ast/types.js").SchemaDeclaration;
        }
      | {
          kind: "reexport";
          declaration: ExportFromDeclaration | ImportDeclaration;
          spec: import("../ast/types.js").ImportSpecifier;
        }
      | { kind: "adapter"; span: Span }
      | { kind: "other" }
    > = [];
    for (const item of program.body) {
      const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
      if (
        (local || item.kind === "ExportDeclaration") &&
        "id" in decl &&
        "name" in decl.id &&
        decl.id.name === name
      ) {
        if (
          decl.kind === "SchemaDeclaration" &&
          decl.body.kind !== "ImportedTsSchema"
        )
          found.push({ kind: "schema", declaration: decl });
        else if (
          includePlainFields &&
          (decl.kind === "SchemaDeclaration" ||
            (decl.kind === "BindingDeclaration" &&
              isExternalSchema(decl, program.body)))
        )
          found.push({ kind: "adapter", span: decl.span });
        else found.push({ kind: "other" });
      } else if (
        (local && item.kind === "ImportDeclaration") ||
        (!local && item.kind === "ExportFromDeclaration")
      ) {
        for (const spec of item.specifiers)
          if (spec.local.name === name)
            found.push({ kind: "reexport", declaration: item, spec });
      }
    }
    if (found.length !== 1) return undefined;
    const candidate = found[0];
    if (!candidate || candidate.kind === "other") return undefined;
    if (candidate.kind === "adapter") {
      const record: RecordTypeNode = {
        kind: "RecordTypeNode",
        span: candidate.span,
        fields: (requested ??= accessedFields(body)),
      };
      nullishRecords.set(key, record);
      return record;
    }
    if (candidate.kind === "reexport") {
      const target = targetOf(candidate.declaration, file);
      const record = target
        ? resolveNullishRecord(
            target,
            candidate.spec.imported.name,
            false,
            includePlainFields,
          )
        : undefined;
      nullishRecords.set(key, record);
      return record;
    }
    const decl = candidate.declaration;
    if (decl.body.kind === "RefinementSchema" && !decl.typeParams?.length) {
      const alias = nullishRefinementType(
        decl.body.baseType,
        decl.body.refinement,
        program.body,
      );
      const base = decl.body.baseType;
      if (
        !alias &&
        base.kind === "TypeReferenceNode" &&
        !base.typeArgs?.length
      ) {
        const source = resolveNullishRecord(file, base.name.name, true, true);
        if (source?.kind !== "RecordTypeNode") return;
        const projected = projectNullishFields(
          source,
          decl.body.refinement,
          program.body,
        );
        if (!projected) return;
        if (!includePlainFields)
          projected.fields = projected.fields.filter(
            (field) =>
              field.typeAnnotation.kind === "RecordTypeNode" ||
              isJSNullishType(field.typeAnnotation),
          );
        nullishRecords.set(key, projected);
        return projected;
      }
      nullishRecords.set(key, alias);
      return alias;
    }
    if (
      decl.body.kind !== "RecordSchema" ||
      classificationOf(file, program).recordContracts.has(decl.id.name)
    )
      return undefined;
    // Keep only field paths. Optional record metadata would cause the
    // destructuring emitter to wrap raw JavaScript fields in Option.
    const record: RecordTypeNode = {
      kind: "RecordTypeNode",
      fields: [],
      span: decl.body.span,
    };
    for (const field of decl.body.fields) {
      const type =
        nullishRefinementType(
          field.typeAnnotation,
          field.refinement,
          program.body,
        ) ?? field.typeAnnotation;
      const resolved =
        type.kind === "TypeReferenceNode" &&
        !decl.typeParams?.some((p) => p.name.name === type.name.name)
          ? type.name.name === "JSNullish"
            ? type
            : resolveNullishRecord(file, type.name.name, true)
          : undefined;
      if (resolved || includePlainFields)
        record.fields.push({
          kind: "RecordTypeField",
          name: field.name,
          typeAnnotation: resolved ?? type,
          span: field.span,
        });
    }
    if (!record.fields.length) return undefined;
    nullishRecords.set(key, record);
    return record;
  };

  function save(
    name: string,
    record: RecordTypeNode | TypeReferenceNode | undefined,
  ) {
    if (record?.kind === "RecordTypeNode" && record.fields.length)
      output.set(
        name,
        new Map(
          record.fields.map((field) => [field.name.name, field.typeAnnotation]),
        ),
      );
  }
  for (const item of body) {
    const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
    if (
      decl.kind === "SchemaDeclaration" &&
      decl.body.kind === "RefinementSchema"
    )
      save(decl.id.name, resolveNullishRecord(filename, decl.id.name, true));
    if (item.kind === "ImportDeclaration") {
      const target = targetOf(item, filename);
      if (target)
        for (const spec of item.specifiers)
          save(
            spec.local.name,
            resolveNullishRecord(target, spec.imported.name),
          );
    }
  }
}
