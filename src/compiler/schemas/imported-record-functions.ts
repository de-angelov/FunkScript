import { nullishRefinementType } from "../../ast/fields.js";
import * as fs from "node:fs";
import * as path from "node:path";
import type {
  BindingDeclaration,
  ExportFromDeclaration,
  FunctionExpression,
  ImportDeclaration,
  Program,
  RecordFieldSchema,
  RecordTypeNode,
  TypeNode,
  TypeParameter,
  TypeReferenceNode,
} from "../../ast/types.js";
import { FunkScriptError, isFileNotFoundError } from "../../errors.js";
import { Lexer } from "../../lexer/lexer.js";
import { Parser } from "../../parser/parser.js";
import { findRecursiveTaggedUnions } from "../../emitter/schemas.js";
import { isRecordContract, recordContractType } from "../record-contracts.js";
import { genericSchemaParametersAreSupported } from "./generic-parameters.js";
import {
  declaredErrorUnionMembers,
  localErrorDeclarations,
} from "./error-unions.js";
import { resolveFunModule, sourceFileExists } from "../modules/resolution.js";

/** Resolve only unambiguous FunkScript functions; unknown targets remain restricted. */
export function resolveImportedRecordFunctions(
  ast: Program,
  filename: string,
  virtualSources?: ReadonlyMap<string, string>,
  importedContracts?: Map<string, RecordTypeNode>,
  importedIdentitySchemas?: Set<string>,
  importedGenericDataSchemas?: Map<string, number>,
  importedDataSchemas?: Set<string>,
  importedNullishSchemas?: Map<string, Map<string, TypeNode>>,
  importedTaggedUnionVariants?: Map<string, Set<string>>,
  importedSchemaFields?: Map<string, RecordFieldSchema[]>,
  importedGenericContracts?: Set<string>,
): Map<string, ReadonlySet<number>> {
  const result = new Map<string, ReadonlySet<number>>();
  const programs = new Map<string, Program | undefined>();
  const recursiveTaggedUnions = new WeakMap<Program, Set<string>>();
  const read = (file: string): string | undefined => {
    const normalized = path.resolve(file);
    if (virtualSources?.has(normalized)) return virtualSources.get(normalized);
    try {
      return fs.readFileSync(normalized, "utf8");
    } catch (error) {
      if (!isFileNotFoundError(error)) throw error;
      return undefined;
    }
  };
  const exists = (file: string): boolean =>
    virtualSources?.has(path.resolve(file)) === true || sourceFileExists(file);
  const targetOf = (
    item: ImportDeclaration | ExportFromDeclaration,
    from: string,
  ): string | undefined => {
    if (
      (item.kind === "ImportDeclaration" && item.isSideEffect) ||
      item.source.parts.length !== 1 ||
      item.source.parts[0].kind !== "StringRawPart"
    )
      return undefined;
    const source = item.source.parts[0].value;
    return resolveFunModule(from, source, exists, { directories: true });
  };
  const programAt = (file: string): Program | undefined => {
    if (programs.has(file)) return programs.get(file);
    const source = read(file);
    let program: Program | undefined;
    if (source !== undefined) {
      try {
        program = new Parser(
          new Lexer(source, file).tokenize(),
          file,
          source,
        ).parse();
      } catch (error) {
        /* Reject invalid dependencies. */
        if (!(error instanceof FunkScriptError)) throw error;
      }
    }
    programs.set(file, program);
    return program;
  };
  const isIdentityRecord = (
    program: Program,
    declaration: import("../../ast/types.js").SchemaDeclaration,
  ): boolean => {
    if (
      declaration.body.kind !== "RecordSchema" ||
      declaration.typeParams?.length
    )
      return false;
    const primitiveNames = new Set(["String", "Number", "Boolean"]);
    const shadowed = new Set(
      program.body.flatMap((part) => {
        const item =
          part.kind === "ExportDeclaration" ? part.declaration : part;
        return item.kind === "SchemaDeclaration" &&
          primitiveNames.has(item.id.name)
          ? [item.id.name]
          : [];
      }),
    );
    const identity = (type: TypeNode): boolean => {
      if (type.kind === "LiteralTypeNode") return true;
      if (type.kind === "UnionTypeNode") return type.types.every(identity);
      if (type.kind === "ParenthesizedTypeNode") return identity(type.typeNode);
      return (
        type.kind === "TypeReferenceNode" &&
        !type.typeArgs?.length &&
        primitiveNames.has(type.name.name) &&
        !shadowed.has(type.name.name)
      );
    };
    return declaration.body.fields.every(
      (field) => !field.defaultValue && identity(field.typeAnnotation),
    );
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
  ): RecordTypeNode | TypeReferenceNode | undefined => {
    const key = `${file}\0${local}\0${name}`;
    if (nullishRecords.has(key)) return nullishRecords.get(key);
    // Stop recursive references while resolving fields in their defining module.
    nullishRecords.set(key, undefined);
    const program = programAt(file);
    if (!program) return undefined;
    const found: Array<
      | {
          kind: "schema";
          declaration: import("../../ast/types.js").SchemaDeclaration;
        }
      | {
          kind: "reexport";
          declaration: ExportFromDeclaration | ImportDeclaration;
          spec: import("../../ast/types.js").ImportSpecifier;
        }
      | { kind: "other" }
    > = [];
    for (const item of program.body) {
      if (
        item.kind === "ExportDeclaration" &&
        "id" in item.declaration &&
        "name" in item.declaration.id &&
        item.declaration.id.name === name
      ) {
        found.push(
          item.declaration.kind === "SchemaDeclaration"
            ? { kind: "schema", declaration: item.declaration }
            : { kind: "other" },
        );
      } else if (
        local &&
        item.kind === "SchemaDeclaration" &&
        item.id.name === name
      ) {
        found.push({ kind: "schema", declaration: item });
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
    if (candidate.kind === "other") return undefined;
    if (candidate.kind === "reexport") {
      const target = targetOf(candidate.declaration, file);
      const record = target
        ? resolveNullishRecord(target, candidate.spec.imported.name)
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
      nullishRecords.set(key, alias);
      return alias;
    }
    if (decl.body.kind !== "RecordSchema" || isRecordContract(decl.body))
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
      if (type.kind !== "TypeReferenceNode") continue;
      if (decl.typeParams?.some((p) => p.name.name === type.name.name))
        continue;
      const resolved =
        type.name.name === "JSNullish"
          ? type.typeArgs?.length === 1
            ? type
            : undefined
          : resolveNullishRecord(file, type.name.name, true);
      if (resolved)
        record.fields.push({
          kind: "RecordTypeField",
          name: field.name,
          typeAnnotation: resolved,
          span: field.span,
        });
    }
    if (!record.fields.length) return undefined;
    nullishRecords.set(key, record);
    return record;
  };
  const resolveTaggedUnionExport = (
    file: string,
    name: string,
    seen: Set<string>,
  ):
    | (Set<string> & {
        typeParameters: TypeParameter[];
        schemaName: string;
        sourceFile: string;
        variantFields: Map<string, string[]>;
        returnedVariant?: string;
        recursiveSchema?: boolean;
      })
    | undefined => {
    const key = `${file}\0tagged\0${name}`;
    if (seen.has(key)) return undefined;
    const program = programAt(file);
    if (!program) return undefined;
    const localErrors = localErrorDeclarations(program.body);
    const found: Array<
      | {
          kind: "schema";
          declaration: import("../../ast/types.js").SchemaDeclaration;
        }
      | {
          kind: "reexport";
          declaration: ExportFromDeclaration;
          spec: import("../../ast/types.js").ImportSpecifier;
        }
      | { kind: "provider"; declaration: BindingDeclaration }
      | { kind: "other" }
    > = [];
    for (const item of program.body) {
      if (
        item.kind === "ExportDeclaration" &&
        "id" in item.declaration &&
        "name" in item.declaration.id &&
        (item.declaration.id.name === name ||
          (item.declaration.kind === "SchemaDeclaration" &&
            item.declaration.body.kind === "TaggedUnionSchema" &&
            !declaredErrorUnionMembers(item.declaration, localErrors) &&
            item.declaration.body.variants.some(
              (variant) => variant.name.name === name,
            )))
      ) {
        found.push(
          item.declaration.kind === "SchemaDeclaration"
            ? { kind: "schema", declaration: item.declaration }
            : item.declaration.kind === "BindingDeclaration" &&
                !item.declaration.isMut &&
                !item.declaration.isJs &&
                item.declaration.init.kind === "FunctionExpression"
              ? { kind: "provider", declaration: item.declaration }
              : { kind: "other" },
        );
      } else if (item.kind === "ExportFromDeclaration") {
        for (const spec of item.specifiers)
          if (spec.local.name === name)
            found.push({ kind: "reexport", declaration: item, spec });
      }
    }
    if (found.length !== 1) return undefined;
    const candidate = found[0];
    if (candidate.kind === "other") return undefined;
    if (candidate.kind === "reexport") {
      const target = targetOf(candidate.declaration, file);
      return target
        ? resolveTaggedUnionExport(
            target,
            candidate.spec.imported.name,
            new Set(seen).add(key),
          )
        : undefined;
    }
    if (candidate.kind === "provider") {
      const fn = candidate.declaration.init;
      if (fn.kind !== "FunctionExpression") return undefined;
      const body =
        fn.body.kind === "BlockStatement" ? fn.body.finalExpression : fn.body;
      if (
        !body ||
        body.kind !== "CallExpression" ||
        body.callee.kind !== "UpperIdentifier"
      )
        return undefined;
      const variant = body.callee.name;
      if (
        fn.params.some(
          (param) => "name" in param.name && param.name.name === variant,
        )
      )
        return undefined;
      if (
        fn.body.kind === "BlockStatement" &&
        fn.body.statements.some(
          (stmt) =>
            stmt.kind === "BindingDeclaration" &&
            "name" in stmt.id &&
            stmt.id.name === variant,
        )
      )
        return undefined;
      const parent = resolveTaggedUnionExport(
        file,
        variant,
        new Set(seen).add(key),
      );
      return parent?.has(variant)
        ? Object.assign(parent, { returnedVariant: variant })
        : undefined;
    }
    if (candidate.declaration.body.kind !== "TaggedUnionSchema")
      return undefined;
    const errors = declaredErrorUnionMembers(
      candidate.declaration,
      localErrors,
    );
    let recursive = recursiveTaggedUnions.get(program);
    if (!recursive) {
      recursive = findRecursiveTaggedUnions(program.body);
      recursiveTaggedUnions.set(program, recursive);
    }
    return Object.assign(
      new Set(
        candidate.declaration.body.variants.map((variant) => variant.name.name),
      ),
      {
        typeParameters: candidate.declaration.typeParams ?? [],
        schemaName: candidate.declaration.id.name,
        sourceFile: file,
        variantFields: new Map(
          (errors ?? candidate.declaration.body.variants).map((variant) => [
            ("id" in variant ? variant.id : variant.name).name,
            variant.fields.map((field) => field.name.name),
          ]),
        ),
        recursiveSchema:
          name === candidate.declaration.id.name && recursive.has(name),
      },
    );
  };
  const resolveIdentityExport = (
    file: string,
    name: string,
    seen: Set<string>,
  ): boolean => {
    const key = `${file}\0${name}`;
    if (seen.has(key)) return false;
    const program = programAt(file);
    if (!program) return false;
    const next = new Set(seen).add(key);
    const candidates: Array<
      | {
          kind: "schema";
          declaration: import("../../ast/types.js").SchemaDeclaration;
        }
      | {
          kind: "reexport";
          declaration: ExportFromDeclaration;
          spec: import("../../ast/types.js").ImportSpecifier;
        }
      | { kind: "other" }
    > = [];
    for (const item of program.body) {
      if (
        item.kind === "ExportDeclaration" &&
        item.declaration.kind === "SchemaDeclaration" &&
        item.declaration.id.name === name
      ) {
        candidates.push({ kind: "schema", declaration: item.declaration });
      } else if (
        item.kind === "ExportDeclaration" &&
        item.declaration.kind === "BindingDeclaration" &&
        "name" in item.declaration.id &&
        item.declaration.id.name === name
      ) {
        candidates.push({ kind: "other" });
      } else if (item.kind === "ExportFromDeclaration") {
        for (const spec of item.specifiers)
          if (spec.local.name === name)
            candidates.push({ kind: "reexport", declaration: item, spec });
      }
    }
    if (candidates.length !== 1) return false;
    const candidate = candidates[0];
    if (candidate.kind === "schema")
      return isIdentityRecord(program, candidate.declaration);
    if (candidate.kind === "other") return false;
    if (candidate.declaration.isTypeOnly || candidate.spec.isTypeOnly)
      return false;
    const target = targetOf(candidate.declaration, file);
    return (
      target !== undefined &&
      resolveIdentityExport(target, candidate.spec.imported.name, next)
    );
  };

  // Concrete codecs are verified independently of the stricter identity-codec
  // check used for callback adapters: optional fields can transform safely here.
  const dataDeclaration = (
    program: Program,
    file: string,
    decl: import("../../ast/types.js").SchemaDeclaration,
    seen: Set<string>,
  ): boolean => {
    if (
      (decl.body.kind !== "RecordSchema" &&
        decl.body.kind !== "StructuralUnionSchema" &&
        decl.body.kind !== "RefinementSchema") ||
      decl.typeParams?.length
    )
      return false;
    const declarations = program.body.map((item) =>
      item.kind === "ExportDeclaration" ? item.declaration : item,
    );
    const shadowed = new Set(
      declarations.flatMap((item) =>
        item.kind === "SchemaDeclaration" ||
        item.kind === "ErrorDeclaration" ||
        item.kind === "ServiceDeclaration"
          ? [item.id.name]
          : [],
      ),
    );
    if (
      shadowed.has("Schema") ||
      declarations.some(
        (item) =>
          (item.kind === "BindingDeclaration" &&
            "name" in item.id &&
            item.id.name === "Schema") ||
          (item.kind === "ImportDeclaration" &&
            (item.specifiers.some((spec) => spec.local.name === "Schema") ||
              item.defaultBinding?.name === "Schema" ||
              item.namespaceBinding?.name === "Schema")),
      )
    )
      return false;
    const supports = (type: TypeNode): boolean => {
      if (type.kind === "ParenthesizedTypeNode") return supports(type.typeNode);
      if (type.kind === "LiteralTypeNode") return true;
      if (type.kind === "ArrayTypeNode") return supports(type.elementType);
      if (type.kind === "UnionTypeNode") return type.types.every(supports);
      if (type.kind === "RecordTypeNode")
        return type.fields.every(
          (field) =>
            field.name.name !== "__proto__" &&
            !field.defaultValue &&
            supports(field.typeAnnotation),
        );
      if (type.kind !== "TypeReferenceNode") return false;
      const name = type.name.name;
      if (["String", "Number", "Boolean"].includes(name))
        return !type.typeArgs?.length && !shadowed.has(name);
      if (name === "Array" || name === "Option")
        return type.typeArgs?.length === 1 && supports(type.typeArgs[0]);
      if (name === "Record")
        return (
          type.typeArgs?.length === 2 &&
          supports(type.typeArgs[0]) &&
          supports(type.typeArgs[1])
        );
      return (
        !type.typeArgs?.length &&
        resolveDataLocal(program, file, name, seen, decl)
      );
    };
    if (decl.body.kind === "RefinementSchema")
      return supports(decl.body.baseType);
    if (decl.body.kind === "RecordSchema") {
      return decl.body.fields.every(
        (field) =>
          field.name.name !== "__proto__" &&
          !field.defaultValue &&
          supports(field.typeAnnotation),
      );
    }
    return decl.body.members.every(supports);
  };
  const resolveDataLocal = (
    program: Program,
    file: string,
    name: string,
    seen: Set<string>,
    eagerOwner?: import("../../ast/types.js").SchemaDeclaration,
  ): boolean => {
    const declarations = program.body.map((item) =>
      item.kind === "ExportDeclaration" ? item.declaration : item,
    );
    const locals = declarations.filter(
      (item) => item.kind === "SchemaDeclaration" && item.id.name === name,
    );
    const imports = program.body.flatMap((item) =>
      item.kind === "ImportDeclaration" && !item.isTypeOnly
        ? item.specifiers
            .filter((spec) => !spec.isTypeOnly && spec.local.name === name)
            .map((spec) => ({ item, spec }))
        : [],
    );
    if (locals.length + imports.length !== 1) return false;
    if (locals.length) {
      const local = locals[0];
      if (local.kind !== "SchemaDeclaration") return false;
      // Concrete records are initialized eagerly, so forward local references
      // would hit the JavaScript temporal dead zone.
      if (
        eagerOwner &&
        declarations.indexOf(local) >= declarations.indexOf(eagerOwner)
      )
        return false;
      const key = `${file}\0data-local\0${name}`;
      if (seen.has(key)) return false;
      return dataDeclaration(program, file, local, new Set(seen).add(key));
    }
    const target = targetOf(imports[0].item, file);
    return (
      target !== undefined &&
      resolveDataExport(target, imports[0].spec.imported.name, seen)
    );
  };
  const resolveDataExport = (
    file: string,
    name: string,
    seen: Set<string>,
  ): boolean => {
    const key = `${file}\0data-export\0${name}`;
    if (seen.has(key)) return false;
    const program = programAt(file);
    if (!program) return false;
    const candidates: Array<
      | {
          kind: "schema";
          declaration: import("../../ast/types.js").SchemaDeclaration;
        }
      | {
          kind: "reexport";
          declaration: ExportFromDeclaration;
          spec: import("../../ast/types.js").ImportSpecifier;
        }
      | { kind: "other" }
    > = [];
    for (const item of program.body) {
      if (
        item.kind === "ExportDeclaration" &&
        item.declaration.kind === "SchemaDeclaration" &&
        item.declaration.id.name === name
      )
        candidates.push({ kind: "schema", declaration: item.declaration });
      else if (
        item.kind === "ExportDeclaration" &&
        item.declaration.kind === "BindingDeclaration" &&
        "name" in item.declaration.id &&
        item.declaration.id.name === name
      )
        candidates.push({ kind: "other" });
      else if (item.kind === "ExportFromDeclaration")
        for (const spec of item.specifiers)
          if (spec.local.name === name)
            candidates.push({ kind: "reexport", declaration: item, spec });
    }
    if (candidates.length !== 1) return false;
    const candidate = candidates[0];
    const next = new Set(seen).add(key);
    if (candidate.kind === "schema")
      return dataDeclaration(program, file, candidate.declaration, next);
    if (
      candidate.kind === "other" ||
      candidate.declaration.isTypeOnly ||
      candidate.spec.isTypeOnly
    )
      return false;
    const target = targetOf(candidate.declaration, file);
    return (
      target !== undefined &&
      resolveDataExport(target, candidate.spec.imported.name, next)
    );
  };

  // Follow only verifiable generic factories and reject cycles and ambiguous exports.
  const genericArity = (
    program: Program,
    file: string,
    decl: import("../../ast/types.js").SchemaDeclaration,
    seen: Set<string>,
  ): number | undefined => {
    if (
      (decl.body.kind !== "RecordSchema" &&
        decl.body.kind !== "StructuralUnionSchema" &&
        decl.body.kind !== "TaggedUnionSchema") ||
      !decl.typeParams?.length
    )
      return undefined;
    const names = new Set(decl.typeParams.map((p) => p.name.name));
    if (!genericSchemaParametersAreSupported(decl)) return undefined;
    const declarations = program.body.map((item) =>
      item.kind === "ExportDeclaration" ? item.declaration : item,
    );
    if (
      declarations.some(
        (item) =>
          (item.kind === "SchemaDeclaration" && item.id.name === "Schema") ||
          (item.kind === "BindingDeclaration" &&
            "name" in item.id &&
            item.id.name === "Schema") ||
          (item.kind === "ImportDeclaration" &&
            (item.specifiers.some((spec) => spec.local.name === "Schema") ||
              item.defaultBinding?.name === "Schema" ||
              item.namespaceBinding?.name === "Schema")),
      )
    )
      return undefined;
    const shadowed = new Set(
      declarations.flatMap((item) =>
        item.kind === "SchemaDeclaration" ||
        item.kind === "ErrorDeclaration" ||
        item.kind === "ServiceDeclaration"
          ? [item.id.name]
          : [],
      ),
    );
    const factoryArity = (name: string): number | undefined => {
      const locals = declarations.filter(
        (item) => item.kind === "SchemaDeclaration" && item.id.name === name,
      );
      const imports = program.body.flatMap((item) =>
        item.kind === "ImportDeclaration" && !item.isTypeOnly
          ? item.specifiers
              .filter((spec) => !spec.isTypeOnly && spec.local.name === name)
              .map((spec) => ({ item, spec }))
          : [],
      );
      if (locals.length + imports.length !== 1) return undefined;
      if (locals.length) {
        const local = locals[0];
        if (local.kind !== "SchemaDeclaration") return undefined;
        const key = `${file}\0local\0${name}`;
        if (seen.has(key)) return undefined;
        return genericArity(program, file, local, new Set(seen).add(key));
      }
      const target = targetOf(imports[0].item, file);
      return target
        ? resolveGenericExport(target, imports[0].spec.imported.name, seen)
        : undefined;
    };
    const supportsReference = (
      type: TypeReferenceNode,
      supportsNested: (type: TypeNode) => boolean,
    ): boolean => {
      const name = type.name.name;
      if (names.has(name)) return !type.typeArgs?.length;
      if (["String", "Number", "Boolean"].includes(name))
        return !type.typeArgs?.length && !shadowed.has(name);
      if (name === "Array" || name === "Option")
        return type.typeArgs?.length === 1 && supportsNested(type.typeArgs[0]);
      if (!type.typeArgs?.length)
        return resolveDataLocal(program, file, name, seen);
      const arity = factoryArity(name);
      return (
        arity !== undefined &&
        type.typeArgs.length === arity &&
        type.typeArgs.every(supportsArgument)
      );
    };
    const supportsArgument = (type: TypeNode): boolean => {
      if (type.kind === "ParenthesizedTypeNode")
        return supportsArgument(type.typeNode);
      return (
        type.kind === "TypeReferenceNode" &&
        supportsReference(type, supportsArgument)
      );
    };
    const supports = (type: TypeNode): boolean => {
      if (type.kind === "ParenthesizedTypeNode") return supports(type.typeNode);
      if (type.kind === "LiteralTypeNode") return true;
      if (type.kind === "ArrayTypeNode") return supports(type.elementType);
      if (type.kind === "UnionTypeNode") return type.types.every(supports);
      if (type.kind === "RecordTypeNode")
        return type.fields.every(
          (field) =>
            field.name.name !== "__proto__" &&
            !field.optional &&
            supports(field.typeAnnotation),
        );
      return (
        type.kind === "TypeReferenceNode" && supportsReference(type, supports)
      );
    };
    if (decl.body.kind === "RecordSchema") {
      return decl.body.fields.every(
        (field) =>
          field.name.name !== "__proto__" && supports(field.typeAnnotation),
      )
        ? decl.typeParams.length
        : undefined;
    }
    if (decl.body.kind === "TaggedUnionSchema") {
      return decl.body.variants.every((variant) =>
        variant.fields.every(
          (field) =>
            field.name.name !== "__proto__" && supports(field.typeAnnotation),
        ),
      )
        ? decl.typeParams.length
        : undefined;
    }
    return decl.body.members.every(supports)
      ? decl.typeParams.length
      : undefined;
  };
  const resolveGenericExport = (
    file: string,
    name: string,
    seen: Set<string>,
  ): number | undefined => {
    const key = `${file}\0${name}`;
    if (seen.has(key)) return undefined;
    const program = programAt(file);
    if (!program) return undefined;
    const candidates: Array<
      | {
          kind: "schema";
          declaration: import("../../ast/types.js").SchemaDeclaration;
        }
      | {
          kind: "reexport";
          declaration: ExportFromDeclaration;
          spec: import("../../ast/types.js").ImportSpecifier;
        }
      | { kind: "other" }
    > = [];
    for (const item of program.body) {
      if (
        item.kind === "ExportDeclaration" &&
        item.declaration.kind === "SchemaDeclaration" &&
        item.declaration.id.name === name
      )
        candidates.push({ kind: "schema", declaration: item.declaration });
      else if (
        item.kind === "ExportDeclaration" &&
        item.declaration.kind === "BindingDeclaration" &&
        "name" in item.declaration.id &&
        item.declaration.id.name === name
      )
        candidates.push({ kind: "other" });
      else if (item.kind === "ExportFromDeclaration")
        for (const spec of item.specifiers)
          if (spec.local.name === name)
            candidates.push({ kind: "reexport", declaration: item, spec });
    }
    if (candidates.length !== 1) return undefined;
    const candidate = candidates[0];
    if (candidate.kind === "schema")
      return genericArity(
        program,
        file,
        candidate.declaration,
        new Set(seen).add(key),
      );
    if (
      candidate.kind === "other" ||
      candidate.declaration.isTypeOnly ||
      candidate.spec.isTypeOnly
    )
      return undefined;
    const target = targetOf(candidate.declaration, file);
    return target
      ? resolveGenericExport(
          target,
          candidate.spec.imported.name,
          new Set(seen).add(key),
        )
      : undefined;
  };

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
    for (const item of program.body) {
      const declaration =
        item.kind === "ExportDeclaration" ? item.declaration : item;
      if (
        declaration.kind === "SchemaDeclaration" &&
        declaration.id.name === name &&
        declaration.body.kind === "RecordSchema" &&
        isRecordContract(declaration.body)
      )
        return recordContractType(declaration.body);
    }
    for (const item of program.body) {
      if (item.kind !== "ImportDeclaration") continue;
      const spec = item.specifiers.find((part) => part.local.name === name);
      if (!spec) continue;
      const target = targetOf(item, file);
      const imported = target ? programAt(target) : undefined;
      const entry = imported?.body.find(
        (part) =>
          part.kind === "ExportDeclaration" &&
          part.declaration.kind === "SchemaDeclaration" &&
          part.declaration.id.name === spec.imported.name,
      );
      if (
        entry?.kind === "ExportDeclaration" &&
        entry.declaration.kind === "SchemaDeclaration" &&
        entry.declaration.body.kind === "RecordSchema" &&
        isRecordContract(entry.declaration.body)
      )
        return recordContractType(entry.declaration.body);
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

  const resolveRecordSchemaExport = (
    file: string,
    name: string,
    seen: Set<string>,
  ): import("../../ast/types.js").SchemaDeclaration | undefined => {
    const key = `${file}\0record-schema\0${name}`;
    if (seen.has(key)) return undefined;
    const program = programAt(file);
    if (!program) return undefined;
    const next = new Set(seen).add(key);
    const candidates: Array<
      | {
          kind: "schema";
          declaration: import("../../ast/types.js").SchemaDeclaration;
        }
      | {
          kind: "reexport";
          declaration: ExportFromDeclaration;
          spec: import("../../ast/types.js").ImportSpecifier;
        }
    > = [];
    for (const item of program.body) {
      if (
        item.kind === "ExportDeclaration" &&
        item.declaration.kind === "SchemaDeclaration" &&
        item.declaration.id.name === name
      )
        candidates.push({ kind: "schema", declaration: item.declaration });
      else if (item.kind === "ExportFromDeclaration")
        for (const spec of item.specifiers)
          if (spec.local.name === name)
            candidates.push({ kind: "reexport", declaration: item, spec });
    }
    if (candidates.length !== 1) return undefined;
    const candidate = candidates[0];
    if (candidate.kind === "schema") return candidate.declaration;
    if (candidate.declaration.isTypeOnly || candidate.spec.isTypeOnly)
      return resolveRecordSchemaExport(
        targetOf(candidate.declaration, file) ?? "",
        candidate.spec.imported.name,
        next,
      );
    const target = targetOf(candidate.declaration, file);
    return target
      ? resolveRecordSchemaExport(target, candidate.spec.imported.name, next)
      : undefined;
  };

  for (const item of ast.body) {
    if (item.kind !== "ImportDeclaration") continue;
    const target = targetOf(item, filename);
    if (!target) continue;
    for (const spec of item.specifiers) {
      if (importedNullishSchemas) {
        const record = resolveNullishRecord(target, spec.imported.name);
        if (record?.kind === "RecordTypeNode")
          importedNullishSchemas.set(
            spec.local.name,
            new Map(
              record.fields.map((field) => [
                field.name.name,
                field.typeAnnotation,
              ]),
            ),
          );
      }
      const imported = programAt(target);
      const entry = imported?.body.find(
        (part) =>
          part.kind === "ExportDeclaration" &&
          part.declaration.kind === "SchemaDeclaration" &&
          part.declaration.id.name === spec.imported.name,
      );
      if (
        entry?.kind === "ExportDeclaration" &&
        entry.declaration.kind === "SchemaDeclaration" &&
        entry.declaration.body.kind === "RecordSchema" &&
        isRecordContract(entry.declaration.body)
      )
        importedContracts?.set(
          spec.local.name,
          recordContractType(entry.declaration.body),
        );
      if (
        !item.isTypeOnly &&
        !spec.isTypeOnly &&
        resolveIdentityExport(target, spec.imported.name, new Set())
      )
        importedIdentitySchemas?.add(spec.local.name);
      const taggedVariants = resolveTaggedUnionExport(
        target,
        spec.imported.name,
        new Set(),
      );
      if (taggedVariants) {
        if (taggedVariants.recursiveSchema)
          importedTaggedUnionVariants?.set(spec.local.name, taggedVariants);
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
          importedTaggedUnionVariants?.set(spec.local.name, taggedVariants);
          const parent = Object.assign(new Set(taggedVariants), {
            typeParameters: taggedVariants.typeParameters,
            schemaName: taggedVariants.schemaName,
            sourceFile: taggedVariants.sourceFile,
            variantFields: taggedVariants.variantFields,
          });
          importedTaggedUnionVariants?.set(localName, parent);
        } else {
          importedTaggedUnionVariants?.set(localName, taggedVariants);
        }
      }
      const recordSchema = resolveRecordSchemaExport(
        target,
        spec.imported.name,
        new Set(),
      );
      if (
        recordSchema?.body.kind === "RecordSchema" &&
        recordSchema.typeParams?.length &&
        isRecordContract(recordSchema.body)
      )
        importedGenericContracts?.add(spec.local.name);
      if (
        recordSchema?.body.kind === "RecordSchema" &&
        !recordSchema.typeParams?.length
      )
        importedSchemaFields?.set(spec.local.name, recordSchema.body.fields);
      if (item.isTypeOnly || spec.isTypeOnly) continue;
      if (resolveDataExport(target, spec.imported.name, new Set()))
        importedDataSchemas?.add(spec.local.name);
      const arity = resolveGenericExport(target, spec.imported.name, new Set());
      if (arity !== undefined)
        importedGenericDataSchemas?.set(spec.local.name, arity);
      const positions = resolveExport(target, spec.imported.name, new Set());
      if (positions) result.set(spec.local.name, positions);
    }
    if (!item.isTypeOnly && item.defaultBinding) {
      const positions = resolveExport(target, "default", new Set());
      if (positions) result.set(item.defaultBinding.name, positions);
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
          result.set(`${item.namespaceBinding.name}.${name}`, positions);
      }
    }
  }
  return result;
}
