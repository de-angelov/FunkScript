import type {
  BindingDeclaration,
  ExportFromDeclaration,
  ImportSpecifier,
  Program,
  SchemaDeclaration,
  TypeParameter,
} from "../../ast/types.js";
import { findRecursiveTaggedUnions } from "../../semantic/recursive-unions.js";
import {
  declaredErrorUnionMembers,
  localErrorDeclarations,
} from "../../semantic/error-unions.js";
import type { SchemaModules } from "./schema-modules.js";

/** Variant providers can export a variant name instead of its parent schema. */
export function taggedExportResolver({
  targetOf,
  programAt,
  schemaExport,
}: SchemaModules) {
  const recursiveTaggedUnions = new WeakMap<Program, Set<string>>();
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
    const localErrors = localErrorDeclarations(program.body, (payload) => {
      for (const item of program.body) {
        if (item.kind !== "ImportDeclaration" || item.isTypeOnly) continue;
        const spec = item.specifiers.find(
          (spec) => !spec.isTypeOnly && spec.local.name === payload,
        );
        if (!spec) continue;
        const target = targetOf(item, file);
        const schema =
          target &&
          schemaExport(target, spec.imported.name, "type")?.declaration;
        if (schema && schema.body.kind === "RecordSchema")
          return schema.body.fields;
      }
    });
    const found: Array<
      | {
          kind: "schema";
          declaration: SchemaDeclaration;
        }
      | {
          kind: "reexport";
          declaration: ExportFromDeclaration;
          spec: ImportSpecifier;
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
    if (!candidate || candidate.kind === "other") return undefined;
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

  return resolveTaggedUnionExport;
}
