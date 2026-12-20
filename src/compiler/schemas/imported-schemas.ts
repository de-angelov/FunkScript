import { existsSync } from "node:fs";
import { isAbsolute } from "node:path";
import * as ts from "typescript71/ast";
import {
  TypeFlags,
  SymbolFlags,
  ElementFlags,
  IndexKind,
  type Type,
  type Checker,
  type TypeReference,
  type TupleTypeReference,
  type Symbol as TypeScriptSymbol,
} from "typescript71/sync";
import { withTypeScript7Probe } from "../typescript7-probe.js";
import {
  type Program,
  type SchemaDeclaration,
  type Span,
  type TypeReferenceNode,
} from "../../ast/types.js";
import { renderImport } from "../../emitter/imports.js";
import { emittedModuleSource } from "../modules/resolution.js";
import {
  emitTypeNode,
  emitTypeParameters,
  type TypeEmitterContext,
} from "../../emitter/types.js";
import { FunkScriptError } from "../../errors.js";
import { type TypeScriptCompilationContext } from "../typescript-context.js";

export class ImportedSchemaError extends FunkScriptError {
  readonly _tag = "ImportedSchemaError";
  readonly code = "FS_IMPORTED_SCHEMA";
  readonly explanation =
    "FunkScript could not derive a runtime schema from the TypeScript type without guessing its validation behavior.";
  readonly suggestedAction: string;
  related?: {
    file: string;
    line: number;
    column: number;
    endLine: number;
    endColumn: number;
  };

  constructor(
    message: string,
    span: Span,
    suggestedAction = "Use an explicit runtime schema for this boundary, or change the TypeScript type to supported data shapes.",
  ) {
    super(`${message} ${suggestedAction}`, span);
    this.suggestedAction = suggestedAction;
  }

  attachDeclaration(declaration: ts.Declaration | undefined): void {
    if (this.related || !declaration) return;
    try {
      const source = declaration.getSourceFile();
      if (!isAbsolute(source.fileName) || !existsSync(source.fileName)) return;
      const name =
        (declaration as ts.Declaration & { name?: ts.Node }).name ??
        declaration;
      const start = source.getLineAndCharacterOfPosition(name.getStart(source));
      const end = source.getLineAndCharacterOfPosition(name.getEnd());
      this.related = {
        file: source.fileName,
        line: start.line,
        column: start.character,
        endLine: end.line,
        endColumn: end.character,
      };
    } catch (error) {
      // Synthetic TypeScript declarations may not have a source location.
      if (!(error instanceof RangeError || error instanceof TypeError)) {
        throw error;
      }
    }
  }
}

function formatPath(path: string[]): string {
  return path.reduce(
    (result, part) =>
      result + (result && !part.startsWith("[") ? "." : "") + part,
    "",
  );
}

const UNSUPPORTED_BUILTINS = new Set([
  "Date",
  "RegExp",
  "Map",
  "Set",
  "WeakMap",
  "WeakSet",
  "Promise",
  "ArrayBuffer",
  "SharedArrayBuffer",
  "DataView",
  "Int8Array",
  "Uint8Array",
  "Uint8ClampedArray",
  "Int16Array",
  "Uint16Array",
  "Int32Array",
  "Uint32Array",
  "Float32Array",
  "Float64Array",
  "BigInt64Array",
  "BigUint64Array",
  "Error",
  "EvalError",
  "RangeError",
  "ReferenceError",
  "SyntaxError",
  "TypeError",
  "URIError",
]);

type Recursion = { root: Type; referenced: boolean };

function isOptionMember(type: Type, checker: Checker): boolean {
  return Boolean(checker.getPropertyOfType(type, "~effect/Option"));
}

function isOptionType(type: Type, checker: Checker): boolean {
  return type.isUnionType()
    ? type.getTypes().length > 0 &&
        type.getTypes().every((member) => isOptionMember(member, checker))
    : isOptionMember(type, checker);
}

function extractOptionInnerType(
  type: Type | undefined,
  members: readonly Type[],
  checker: Checker,
  contextNode: ts.Node,
): Type | undefined {
  const aliasType = type?.getAliasTypeArguments()[0];
  if (aliasType) return aliasType;
  for (const member of members) {
    const valueProp = checker.getPropertyOfType(member, "value");
    if (valueProp) {
      return checker.getTypeOfSymbolAtLocation(valueProp, contextNode);
    }
  }
  if (type) {
    const typeArgs = checker.getTypeArguments(type as TypeReference);
    if (typeArgs.length > 0) return typeArgs[0];
  }
  return undefined;
}

function convertUnionMembers(
  types: readonly Type[],
  checker: Checker,
  contextNode: ts.Node,
  span: Span,
  path: string[],
  visited: Set<Type>,
  recursion: Recursion,
): string {
  const hasNull = types.some((t) => Boolean(t.flags & TypeFlags.Null));
  const hasUndefined = types.some((t) =>
    Boolean(t.flags & TypeFlags.Undefined),
  );
  const nonNullish = types.filter(
    (t) => !(t.flags & (TypeFlags.Null | TypeFlags.Undefined)),
  );

  // Merge boolean literals into boolean
  const hasTrue = nonNullish.some(
    (t) =>
      Boolean(t.flags & TypeFlags.BooleanLiteral) &&
      t.isBooleanLiteralType() &&
      t.value === true,
  );
  const hasFalse = nonNullish.some(
    (t) =>
      Boolean(t.flags & TypeFlags.BooleanLiteral) &&
      t.isBooleanLiteralType() &&
      t.value === false,
  );
  let filteredNonNullish = nonNullish;
  if (hasTrue && hasFalse) {
    filteredNonNullish = [
      checker.getBooleanType(),
      ...nonNullish.filter((t) => !(t.flags & TypeFlags.BooleanLiteral)),
    ];
  }

  let inner: string;
  if (filteredNonNullish.length === 0) {
    if (hasNull && hasUndefined)
      return "Schema.Union([Schema.Null, Schema.Undefined])";
    if (hasNull) return "Schema.Null";
    if (hasUndefined) return "Schema.Undefined";
    throw new ImportedSchemaError(
      `Empty union at '${formatPath(path)}'.`,
      span,
    );
  } else if (
    filteredNonNullish.length > 0 &&
    filteredNonNullish.every((t) => isOptionMember(t, checker))
  ) {
    const innerOpt = extractOptionInnerType(
      undefined,
      filteredNonNullish,
      checker,
      contextNode,
    );
    if (!innerOpt) {
      throw new ImportedSchemaError(
        `Could not determine inner type for Option at '${formatPath(path) || "root"}'.`,
        span,
      );
    }
    inner = `Schema.Option(${convertType(
      innerOpt,
      checker,
      contextNode,
      span,
      path,
      visited,
      recursion,
    )})`;
  } else if (filteredNonNullish.length === 1) {
    inner = convertType(
      filteredNonNullish[0],
      checker,
      contextNode,
      span,
      path,
      visited,
      recursion,
    );
  } else {
    const parts = filteredNonNullish.map((t, i) =>
      convertType(
        t,
        checker,
        contextNode,
        span,
        [...path, `variant${i}`],
        visited,
        recursion,
      ),
    );
    inner = `Schema.Union([${parts.join(", ")}])`;
  }

  if (hasNull && hasUndefined) return `Schema.NullishOr(${inner})`;
  if (hasNull) return `Schema.NullOr(${inner})`;
  if (hasUndefined) return `Schema.UndefinedOr(${inner})`;
  return inner;
}

function convertType(
  type: Type,
  checker: Checker,
  contextNode: ts.Node,
  span: Span,
  path: string[] = [],
  visited: Set<Type> = new Set(),
  recursion: Recursion,
  orderedUnion?: readonly Type[],
): string {
  if (visited.has(type)) {
    if (
      type === recursion.root &&
      Boolean(type.flags & TypeFlags.Object) &&
      !checker.isArrayType(type) &&
      !checker.isTupleType(type)
    ) {
      recursion.referenced = true;
      return "Schema.suspend((): Schema.Codec<__FunkScript_RecursiveType> => __FunkScript_RecursiveSchema)";
    }
    const target =
      path.length > 0 ? formatPath(path) : checker.typeToString(type);
    throw new ImportedSchemaError(
      `Recursive type '${checker.typeToString(type)}' at '${target}' is not supported for schema derivation.`,
      span,
      "For a nested recursive record, derive that record as the schema root, or use an explicit recursive Effect schema.",
    );
  }

  // 1. Rejected types
  if (type.flags & TypeFlags.Any) {
    const target = path.length > 1 ? ` in '${formatPath(path)}'` : "";
    throw new ImportedSchemaError(
      `Type 'any'${target} is not supported for schema derivation. FunkScript does not allow silent widening to Schema.Unknown.`,
      span,
      "Replace 'any' with a concrete data type, or validate that field with an explicit runtime schema.",
    );
  }

  if (type.flags & TypeFlags.Unknown) {
    const target = path.length > 1 ? ` in '${formatPath(path)}'` : "";
    throw new ImportedSchemaError(
      `Type 'unknown'${target} is not supported for schema derivation.`,
      span,
      "Specify the expected data shape, or validate that field with an explicit runtime schema.",
    );
  }

  if (
    type.getCallSignatures().length > 0 ||
    type.getConstructSignatures().length > 0
  ) {
    const target = path.length > 1 ? ` in '${formatPath(path)}'` : "";
    throw new ImportedSchemaError(
      `Function type${target} is not supported for schema derivation.`,
      span,
      "Separate callable contracts from data, and validate callback arguments and results at the boundary.",
    );
  }

  const symbol = type.getSymbol();
  if (symbol && (symbol.flags & SymbolFlags.Class) !== 0) {
    const name = symbol.name || checker.typeToString(type);
    const target = path.length > 1 ? ` in '${formatPath(path)}'` : "";
    throw new ImportedSchemaError(
      `Class '${name}'${target} is not supported for schema derivation.`,
      span,
      "Define a plain data type for the boundary, or provide an explicit schema for this class.",
    );
  }

  if (type.getSymbol() && UNSUPPORTED_BUILTINS.has(type.getSymbol()!.name)) {
    const target = path.length > 1 ? ` in '${formatPath(path)}'` : "";
    throw new ImportedSchemaError(
      `Type '${type.getSymbol()!.name}'${target} is not supported for schema derivation.`,
      span,
      "Provide an explicit runtime schema that defines how this value is validated or decoded.",
    );
  }

  if (type.flags & TypeFlags.Never) {
    const target = path.length > 1 ? ` in '${formatPath(path)}'` : "";
    throw new ImportedSchemaError(
      `Type 'never'${target} is not supported for schema derivation.`,
      span,
    );
  }

  // 2. Primitives and literals
  if (type.flags & TypeFlags.String) return "Schema.String";
  if (type.flags & TypeFlags.Number) return "Schema.Number";
  if (type.flags & TypeFlags.Boolean) return "Schema.Boolean";
  if (type.flags & TypeFlags.BooleanLiteral) {
    return `Schema.Literal(${
      type.isBooleanLiteralType() && type.value === true ? "true" : "false"
    })`;
  }
  if (type.flags & TypeFlags.Null) return "Schema.Null";
  if (type.flags & TypeFlags.Undefined) return "Schema.Undefined";
  if (type.isStringLiteralType())
    return `Schema.Literal(${JSON.stringify(type.value)})`;
  if (type.isNumberLiteralType()) return `Schema.Literal(${type.value})`;

  // 3. Tuples (must precede arrays: TypeScript models tuples as array references).
  if (checker.isTupleType(type)) {
    const reference = type as TupleTypeReference;
    const target = reference.getTarget();
    const args = checker.getTypeArguments(reference);
    const flags = target.elementFlags;
    const restIndex = flags.findIndex((flag) =>
      Boolean(flag & (ElementFlags.Rest | ElementFlags.Variadic)),
    );
    if (restIndex >= 0) {
      throw new ImportedSchemaError(
        `Tuple rest or variadic element at '${formatPath(path) || "root"}' is not supported for schema derivation.`,
        span,
      );
    }
    const nextVisited = new Set(visited).add(type);
    const elements = args.map((element, index) => {
      const elementPath = [...path, `[${index}]`];
      if (flags[index] & ElementFlags.Optional) {
        const inner = element.isUnionType()
          ? convertUnionMembers(
              element
                .getTypes()
                .filter((member) => !(member.flags & TypeFlags.Undefined)),
              checker,
              contextNode,
              span,
              elementPath,
              nextVisited,
              recursion,
            )
          : convertType(
              element,
              checker,
              contextNode,
              span,
              elementPath,
              nextVisited,
              recursion,
            );
        return `Schema.optional(${inner})`;
      }
      return convertType(
        element,
        checker,
        contextNode,
        span,
        elementPath,
        nextVisited,
        recursion,
      );
    });
    return `Schema.Tuple([${elements.join(", ")}])`;
  }

  // 4. Arrays
  if (checker.isArrayType(type) || type.getSymbol()?.name === "ReadonlyArray") {
    let elemType: Type | undefined;
    if (checker.isArrayType(type)) {
      elemType = checker.getTypeArguments(type as TypeReference)[0];
    } else {
      elemType = (checker.getTypeArguments(type as TypeReference) ||
        (type as Type & { typeArguments?: readonly Type[] })
          .typeArguments)?.[0];
    }
    if (!elemType) {
      throw new ImportedSchemaError(
        `Could not determine element type for array '${formatPath(path)}'.`,
        span,
      );
    }
    const nextVisited = new Set(visited).add(type);
    const elemSchema = convertType(
      elemType,
      checker,
      contextNode,
      span,
      [...path, "[]"],
      nextVisited,
      recursion,
    );
    return `Schema.Array(${elemSchema})`;
  }

  // 4b. Option<T> (~effect/Option)
  if (isOptionType(type, checker)) {
    const innerOpt = extractOptionInnerType(
      type,
      type.isUnionType() ? type.getTypes() : [type],
      checker,
      contextNode,
    );
    if (!innerOpt) {
      throw new ImportedSchemaError(
        `Could not determine inner type for Option at '${formatPath(path) || "root"}'.`,
        span,
      );
    }
    const nextVisited = new Set(visited).add(type);
    return `Schema.Option(${convertType(
      innerOpt,
      checker,
      contextNode,
      span,
      path,
      nextVisited,
      recursion,
    )})`;
  }

  // 5. Unions
  if (type.isUnionType()) {
    const nextVisited = new Set(visited).add(type);
    return convertUnionMembers(
      orderedUnion ?? type.getTypes(),
      checker,
      contextNode,
      span,
      path,
      nextVisited,
      recursion,
    );
  }

  // 6. Records with string index signatures
  const stringIndex = checker.getIndexInfoOfType(type, IndexKind.String);
  if (stringIndex && type.getProperties().length === 0) {
    const nextVisited = new Set(visited).add(type);
    const valSchema = convertType(
      stringIndex.valueType,
      checker,
      contextNode,
      span,
      [...path, "[key: string]"],
      nextVisited,
      recursion,
    );
    return `Schema.Record(Schema.String, ${valSchema})`;
  }

  // 7. Structs / Object Types
  if (type.flags & TypeFlags.Object) {
    const nextVisited = new Set(visited).add(type);
    const props = type.getProperties();
    if (props.length === 0) {
      return "Schema.Struct({})";
    }
    const fields: string[] = [];
    for (const p of props) {
      try {
        const pName = p.name;
        const isOptional = Boolean(p.flags & SymbolFlags.Optional);
        const propType = checker.getTypeOfSymbolAtLocation(p, contextNode);
        const orderedUnion = propType.isUnionType()
          ? orderUnionByDeclaration(propType.getTypes(), p, checker)
          : undefined;
        if (propType.getCallSignatures().length > 0) {
          throw new ImportedSchemaError(
            `Method '${formatPath([...path, pName])}' is not supported for schema derivation.`,
            span,
            "Separate callable contracts from data, and validate callback arguments and results at the boundary.",
          );
        }
        const propPath = [...path, pName];
        const key = /^[\p{ID_Start}_$][\p{ID_Continue}$]*$/u.test(pName)
          ? pName
          : JSON.stringify(pName);
        if (isOptional) {
          let innerSchema: string;
          if (propType.isUnionType()) {
            const nonUndef = orderedUnion!.filter(
              (t) => !(t.flags & TypeFlags.Undefined),
            );
            innerSchema = convertUnionMembers(
              nonUndef,
              checker,
              contextNode,
              span,
              propPath,
              nextVisited,
              recursion,
            );
          } else {
            innerSchema = convertType(
              propType,
              checker,
              contextNode,
              span,
              propPath,
              nextVisited,
              recursion,
            );
          }
          fields.push(`  ${key}: Schema.optional(${innerSchema})`);
        } else {
          const fieldSchema = convertType(
            propType,
            checker,
            contextNode,
            span,
            propPath,
            nextVisited,
            recursion,
            orderedUnion,
          );
          fields.push(`  ${key}: ${fieldSchema}`);
        }
      } catch (error) {
        if (error instanceof ImportedSchemaError)
          error.attachDeclaration(
            (p.valueDeclaration ?? p.declarations[0])?.resolve(),
          );
        throw error;
      }
    }
    return `Schema.Struct({\n${fields.join(",\n")}\n})`;
  }

  throw new ImportedSchemaError(
    `Unsupported type '${checker.typeToString(type)}' at '${formatPath(path) || "root"}' for schema derivation.`,
    span,
  );
}

/** Preserve explicit property-union order when TS7 canonicalizes literal types. */
function orderUnionByDeclaration(
  members: readonly Type[],
  property: TypeScriptSymbol,
  checker: Checker,
): readonly Type[] {
  const declaration = (
    property.valueDeclaration ?? property.declarations[0]
  )?.resolve();
  const node = (declaration as ts.Declaration & { type?: ts.TypeNode })?.type;
  if (!node || !ts.isUnionTypeNode(node)) return members;
  const positions = new Map(
    node.types.map((part, index) => [
      checker.getTypeFromTypeNode(part).id,
      index,
    ]),
  );
  return [...members].sort(
    (a, b) =>
      (positions.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
      (positions.get(b.id) ?? Number.MAX_SAFE_INTEGER),
  );
}

export function resolveImportedSchemas(
  ast: Program,
  context: TypeScriptCompilationContext,
): ReadonlyMap<string, string> {
  const tsSchemas: Array<{ decl: SchemaDeclaration; rhsName: string }> = [];
  const localContractNames = new Set<string>();
  const importedLocals = new Set<string>();
  for (const item of ast.body) {
    if (item.kind === "ImportDeclaration") {
      for (const spec of item.specifiers) importedLocals.add(spec.local.name);
      if (item.defaultBinding) importedLocals.add(item.defaultBinding.name);
      if (item.namespaceBinding) importedLocals.add(item.namespaceBinding.name);
    }
    const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
    if (decl.kind === "SchemaDeclaration") {
      localContractNames.add(decl.id.name);
    }
  }

  const effectImports = new Set<string>();
  const typeCtx: TypeEmitterContext = {
    emitExpression: () => "unknown",
    emitBindingTarget: () => "_",
    emitTypeNode: (n) => emitTypeNode(typeCtx, n),
    emitTypeParameters: (tp, f) => emitTypeParameters(typeCtx, tp, f),
    declaredTypeNames: new Set(),
    recordContracts: { has: () => false },
    isUserBinding: (name) => importedLocals.has(name),
    addEffectImport: (name) => effectImports.add(name),
  };
  const renderProbeRef = (ref: TypeReferenceNode): string =>
    ref.typeArgs?.length ? emitTypeNode(typeCtx, ref) : ref.name.name;

  for (const item of ast.body) {
    if (item.kind === "SchemaDeclaration") {
      if (
        item.isTs &&
        item.body.kind === "TsDerivedSchema" &&
        item.body.targetType.kind === "TypeReferenceNode" &&
        !localContractNames.has(item.body.targetType.name.name)
      ) {
        tsSchemas.push({
          decl: item,
          rhsName: renderProbeRef(item.body.targetType),
        });
      } else if (
        item.body.kind === "ImportedTsSchema" &&
        item.body.typeNode.kind === "TypeReferenceNode"
      ) {
        tsSchemas.push({
          decl: item,
          rhsName: renderProbeRef(item.body.typeNode),
        });
      }
    } else if (
      item.kind === "ExportDeclaration" &&
      item.declaration.kind === "SchemaDeclaration"
    ) {
      const decl = item.declaration;
      if (
        decl.isTs &&
        decl.body.kind === "TsDerivedSchema" &&
        decl.body.targetType.kind === "TypeReferenceNode" &&
        !localContractNames.has(decl.body.targetType.name.name)
      ) {
        tsSchemas.push({
          decl,
          rhsName: renderProbeRef(decl.body.targetType),
        });
      } else if (
        decl.body.kind === "ImportedTsSchema" &&
        decl.body.typeNode.kind === "TypeReferenceNode"
      ) {
        tsSchemas.push({
          decl,
          rhsName: renderProbeRef(decl.body.typeNode),
        });
      }
    }
  }

  if (tsSchemas.length === 0) {
    return new Map();
  }

  // Construct TypeScript probe source:
  const lines: string[] = [];
  if (effectImports.size > 0) {
    lines.push(
      `import { ${[...effectImports].sort().join(", ")} } from "effect";`,
    );
  }

  for (const item of ast.body) {
    if (item.kind === "ImportDeclaration") {
      let importSource = item.source.raw.slice(1, -1);
      if (importSource.startsWith(".")) {
        importSource = emittedModuleSource(item.source.raw).slice(1, -1);
        if (!/\.[a-zA-Z0-9]+$/.test(importSource)) {
          importSource = `${importSource}.js`;
        }
      }
      lines.push(renderImport(item, JSON.stringify(importSource)));
    } else if (item.kind === "TsEscapeDeclaration") {
      lines.push(item.code);
    }
  }

  tsSchemas.forEach((entry, idx) => {
    lines.push(`type __FunkScript_Probe_${idx} = ${entry.rhsName};`);
  });

  const probeCode = lines.join("\n");
  const result = withTypeScript7Probe(
    context,
    probeCode,
    (sourceFile, checker, program) => {
      const diags = program.getSemanticDiagnostics(sourceFile.fileName);

      if (diags.length > 0) {
        for (const d of diags) {
          const message = d.text;
          for (let i = 0; i < tsSchemas.length; i++) {
            const probeName = `__FunkScript_Probe_${i}`;
            if (d.pos >= 0) {
              const diagSlice = probeCode.slice(d.pos, d.end);
              if (
                diagSlice.includes(probeName) ||
                diagSlice.includes(tsSchemas[i].rhsName)
              ) {
                throw new ImportedSchemaError(
                  `Cannot resolve type '${tsSchemas[i].rhsName}': ${message}`,
                  tsSchemas[i].decl.span,
                  "Check the type name, its import path, and the source module's type exports.",
                );
              }
            }
          }
          throw new ImportedSchemaError(
            `Cannot resolve imported schema types: ${message}`,
            tsSchemas[0].decl.span,
            "Check the type name, its import path, and the source module's type exports.",
          );
        }
      }

      const probeNodes = new Map<string, ts.TypeAliasDeclaration>();
      sourceFile.forEachChild((node) => {
        if (
          ts.isTypeAliasDeclaration(node) &&
          node.name.text.startsWith("__FunkScript_Probe_")
        ) {
          probeNodes.set(node.name.text, node);
        }
      });

      const result = new Map<string, string>();

      tsSchemas.forEach((entry, idx) => {
        const probeNode = probeNodes.get(`__FunkScript_Probe_${idx}`);
        if (!probeNode) {
          throw new ImportedSchemaError(
            `Internal error: probe node not found for '${entry.rhsName}'.`,
            entry.decl.span,
          );
        }
        const type = checker.getTypeFromTypeNode(probeNode.type);
        const recursion: Recursion = { root: type, referenced: false };
        const schemaExpr = convertType(
          type,
          checker,
          probeNode,
          entry.decl.span,
          [entry.rhsName],
          new Set(),
          recursion,
        );
        result.set(
          entry.decl.id.name,
          recursion.referenced
            ? `(() => {\n  type __FunkScript_DeepReadonly<T> = T extends readonly unknown[] ? { readonly [K in keyof T]: __FunkScript_DeepReadonly<T[K]> } : T extends object ? { readonly [K in keyof T]: __FunkScript_DeepReadonly<T[K]> | ({} extends Pick<T, K> ? undefined : never) } : T;\n  type __FunkScript_RecursiveType = __FunkScript_DeepReadonly<${entry.rhsName}>;\n  const __FunkScript_RecursiveSchema: Schema.Codec<__FunkScript_RecursiveType> = ${schemaExpr};\n  return __FunkScript_RecursiveSchema;\n})()`
            : schemaExpr,
        );
      });

      return result;
    },
  );
  if (!result)
    throw new ImportedSchemaError(
      "Failed to initialize TypeScript context for schema derivation.",
      tsSchemas[0].decl.span,
    );
  return result;
}
