import type {
  ArrayPattern,
  BindingDeclaration,
  BindingTarget,
  ErrorDeclaration,
  Expression,
  FunctionExpression,
  Identifier,
  Pattern,
  RecordPattern,
  RecordTypeNode,
  SchemaDeclaration,
  ServiceDeclaration,
  Statement,
  TopLevelDeclaration,
  TypeNode,
  TypeParameter,
  WhenStatement,
} from "../ast/types.js";
import { emitAssemblyScript } from "./assemblyscript.js";
import { renderExportFrom, renderImport } from "./imports.js";
import type { RecordFieldInfo } from "./match.js";
import type { SchemaTypeFieldOptions } from "./schema-type-field.js";
import { GenericErrorSchemaError } from "../errors.js";

export interface DeclarationEmitterContext {
  emitExpression(expr: Expression): string;
  emitBindingValue(expr: Expression, contextual: boolean): string;
  requireWithDefault(): void;
  emitNamedEffectFunction(expr: FunctionExpression, name: string): string;
  emitStatement(stmt: Statement): string;
  emitTypeNode(typeNode: TypeNode): string;
  emitTypeParameters(
    typeParams?: TypeParameter[],
    forArrowExpression?: boolean,
  ): string;
  emitSchemaTypeField(
    typeNode: TypeNode,
    options?: SchemaTypeFieldOptions,
  ): string;
  emitBindingTarget(target: BindingTarget | Pattern): string;
  emitSchemaDeclaration(decl: SchemaDeclaration, isExport: boolean): string;
  emitWhenStatement(stmt: WhenStatement): string;
  addEffectImport(name: string): void;
  recordContracts: Map<string, TypeNode>;
  parameterScopes: Array<Map<string, boolean>>;
  variableTypeScopes: Array<Map<string, TypeNode | undefined>>;
  recordScopes: Array<Map<string, Map<string, RecordFieldInfo> | undefined>>;
  primitiveIdentifiers: Set<string>;
  isOptionalValue(expr: Expression): boolean;
  recordFields(name: string): Map<string, RecordFieldInfo> | undefined;
  recordField?(expr: Expression): RecordFieldInfo | undefined;
  isPrimitive(expr: Expression): boolean;
  adapterSchemaNames: ReadonlySet<string>;
  modularEffectImports?: boolean;
  preserveFunImports?: boolean;
  getRecordTypeNode?(name: string): RecordTypeNode | undefined;
  getTypeNodeForExpression?(expr: Expression): TypeNode | undefined;
  trackBindingType(
    target: BindingTarget,
    type: TypeNode | undefined,
    explicit?: boolean,
  ): void;
}

export function isPrimitiveType(type?: TypeNode): boolean {
  if (!type) return false;
  if (type.kind === "TypeReferenceNode") {
    const name = type.name.name.toLowerCase();
    return (
      name === "number" ||
      name === "string" ||
      name === "boolean" ||
      name === "int" ||
      name === "float"
    );
  }
  return false;
}

export function collectBindingNames(target: BindingTarget | Pattern): string[] {
  if (target.kind === "Identifier" || target.kind === "UpperIdentifier")
    return [target.name];
  if (target.kind === "VariablePattern") return [target.name.name];
  if (target.kind === "RestPattern")
    return collectBindingNames(target.argument);
  if (target.kind === "RecordPattern") {
    return target.fields.flatMap((f) =>
      f.pattern ? collectBindingNames(f.pattern) : [f.key.name],
    );
  }
  if (target.kind === "ArrayPattern") {
    return target.elements.flatMap((el) => collectBindingNames(el));
  }
  return [];
}

/** Whether a type annotation refers to one of a declaration's type parameters. */
function typeMentionsNames(
  type: TypeNode,
  names: ReadonlySet<string>,
): boolean {
  switch (type.kind) {
    case "TypeReferenceNode":
      return (
        names.has(type.name.name) ||
        (type.typeArgs?.some((arg) => typeMentionsNames(arg, names)) ?? false)
      );
    case "QualifiedTypeReferenceNode":
      return (
        type.parts.some((part) => names.has(part.name)) ||
        (type.typeArgs?.some((arg) => typeMentionsNames(arg, names)) ?? false)
      );
    case "FunctionTypeNode":
      return (
        (type.typeParams?.some(
          (param) =>
            names.has(param.name.name) ||
            Boolean(
              param.constraint && typeMentionsNames(param.constraint, names),
            ),
        ) ??
          false) ||
        type.params.some(
          (param) =>
            param.typeAnnotation !== undefined &&
            typeMentionsNames(param.typeAnnotation, names),
        ) ||
        typeMentionsNames(type.returnType, names)
      );
    case "EffectTypeNode":
      return [type.success, type.error, type.requirements].some(
        (inner) => inner !== undefined && typeMentionsNames(inner, names),
      );
    case "RecordTypeNode":
      return type.fields.some((field) =>
        typeMentionsNames(field.typeAnnotation, names),
      );
    case "ArrayTypeNode":
      return typeMentionsNames(type.elementType, names);
    case "UnionTypeNode":
    case "IntersectionTypeNode":
      return type.types.some((inner) => typeMentionsNames(inner, names));
    case "ParenthesizedTypeNode":
      return typeMentionsNames(type.typeNode, names);
    case "IndexedAccessTypeNode":
      return (
        typeMentionsNames(type.objectType, names) ||
        typeMentionsNames(type.indexType, names)
      );
    case "LiteralTypeNode":
    case "TsEscapeTypeNode":
    case "TypeQueryNode":
      return false;
  }
}

/**
 * Replace type-parameter references with their constraint type so the runtime
 * schema keeps the field's structure (`Option<T>` becomes `Option<Item>`, not
 * `Item`).
 */
function substituteTypeParameters(
  type: TypeNode,
  constraints: ReadonlyMap<string, TypeNode>,
): TypeNode {
  switch (type.kind) {
    case "TypeReferenceNode": {
      if (type.typeArgs?.length) {
        return {
          ...type,
          typeArgs: type.typeArgs.map((arg) =>
            substituteTypeParameters(arg, constraints),
          ),
        };
      }
      return constraints.get(type.name.name) ?? type;
    }
    case "QualifiedTypeReferenceNode":
      return type.typeArgs?.length
        ? {
            ...type,
            typeArgs: type.typeArgs.map((arg) =>
              substituteTypeParameters(arg, constraints),
            ),
          }
        : type;
    case "FunctionTypeNode":
      return {
        ...type,
        params: type.params.map((param) =>
          param.typeAnnotation
            ? {
                ...param,
                typeAnnotation: substituteTypeParameters(
                  param.typeAnnotation,
                  constraints,
                ),
              }
            : param,
        ),
        returnType: substituteTypeParameters(type.returnType, constraints),
      };
    case "EffectTypeNode":
      return {
        ...type,
        success: substituteTypeParameters(type.success, constraints),
        error: type.error
          ? substituteTypeParameters(type.error, constraints)
          : undefined,
        requirements: type.requirements
          ? substituteTypeParameters(type.requirements, constraints)
          : undefined,
      };
    case "RecordTypeNode":
      return {
        ...type,
        fields: type.fields.map((field) => ({
          ...field,
          typeAnnotation: substituteTypeParameters(
            field.typeAnnotation,
            constraints,
          ),
        })),
      };
    case "ArrayTypeNode":
      return {
        ...type,
        elementType: substituteTypeParameters(type.elementType, constraints),
      };
    case "UnionTypeNode":
    case "IntersectionTypeNode":
      return {
        ...type,
        types: type.types.map((inner) =>
          substituteTypeParameters(inner, constraints),
        ),
      };
    case "ParenthesizedTypeNode":
      return {
        ...type,
        typeNode: substituteTypeParameters(type.typeNode, constraints),
      };
    case "IndexedAccessTypeNode": {
      const objectType = substituteTypeParameters(type.objectType, constraints);
      const indexType = substituteTypeParameters(type.indexType, constraints);
      const record = unwrapParenthesizedType(objectType);
      const key = unwrapParenthesizedType(indexType);
      if (record.kind === "RecordTypeNode" && key.kind === "LiteralTypeNode") {
        const field = record.fields.find(({ name }) => name.name === key.value);
        if (field) return field.typeAnnotation;
      }
      return {
        ...type,
        objectType,
        indexType,
      };
    }
    default:
      return type;
  }
}

function unwrapParenthesizedType(type: TypeNode): TypeNode {
  while (type.kind === "ParenthesizedTypeNode") type = type.typeNode;
  return type;
}

/**
 * Build the runtime schema for a field that mentions a type parameter. The
 * field type is substituted with each parameter's constraint and emitted, so
 * wrappers such as `Option<T>` and `Array<T>` keep their structure.
 */
function genericFieldSchema(
  ctx: DeclarationEmitterContext,
  fieldType: TypeNode,
  constraints: ReadonlyMap<string, TypeNode>,
): string {
  return ctx.emitSchemaTypeField(
    substituteTypeParameters(fieldType, constraints),
    {
      onUnsupported(type) {
        throw new GenericErrorSchemaError(
          `'${ctx.emitTypeNode(type)}' is not a runtime schema-backed type for this generic error field.`,
          fieldType.span,
        );
      },
    },
  );
}

export function emitErrorDeclaration(
  ctx: DeclarationEmitterContext,
  decl: ErrorDeclaration,
  isExport: boolean,
): string {
  ctx.addEffectImport("Schema");
  const name = decl.id.name;
  const exp = isExport ? "export " : "";

  if (decl.typeParams?.length) {
    const className = `${name}$Class`;
    const yieldableErrorType = `${name}$YieldableError`;
    const constraints = new Map<string, TypeNode>();
    for (const param of decl.typeParams) {
      if (!param.constraint) {
        throw new GenericErrorSchemaError(
          `Generic error '${name}' has unconstrained type parameter '${param.name.name}'.`,
          param.span,
        );
      }
      constraints.set(param.name.name, param.constraint);
    }
    const paramNames = new Set(constraints.keys());
    const typeArgs = [...paramNames].join(", ");
    const declaredParams = ctx.emitTypeParameters(decl.typeParams);
    const arrowParams = ctx.emitTypeParameters(decl.typeParams, true);
    const constructorArgs = decl.fields
      .map(
        (f) => `readonly ${f.name.name}: ${ctx.emitTypeNode(f.typeAnnotation)}`,
      )
      .join("; ");
    const classFields = decl.fields
      .map((f) => {
        const schema = typeMentionsNames(f.typeAnnotation, paramNames)
          ? genericFieldSchema(ctx, f.typeAnnotation, constraints)
          : ctx.emitSchemaTypeField(f.typeAnnotation);
        return `  ${f.name.name}: ${schema}`;
      })
      .join(",\n");
    const interfaceFields = decl.fields
      .map(
        (f) =>
          `  readonly ${f.name.name}: ${ctx.emitTypeNode(f.typeAnnotation)};`,
      )
      .join("\n");
    const classBody = classFields ? `{\n${classFields}\n}` : "{}";
    const interfaceBody = interfaceFields
      ? `{\n  readonly _tag: "${name}";\n${interfaceFields}\n}`
      : `{ readonly _tag: "${name}" }`;
    const argsBody = constructorArgs ? `{ ${constructorArgs} }` : "{}";
    return `${exp}class ${className} extends Schema.TaggedError<${className}>()("${name}", ${classBody}) {}\ntype ${yieldableErrorType} = import("effect/Cause").YieldableError;\n${exp}interface ${name}${declaredParams} extends ${yieldableErrorType} ${interfaceBody}\n${exp}const ${name} = ${arrowParams}(args: ${argsBody}): ${name}<${typeArgs}> => new ${className}(args) as unknown as ${name}<${typeArgs}>;`;
  }

  const fields = decl.fields
    .map(
      (f) => `  ${f.name.name}: ${ctx.emitSchemaTypeField(f.typeAnnotation)}`,
    )
    .join(",\n");

  const className = `${name}$Class`;
  const argsType = `${name}$Args`;
  const classBody = fields ? `{\n${fields}\n}` : "{}";
  return `${exp}class ${className} extends Schema.TaggedError<${className}>()("${name}", ${classBody}) {}\n${exp}type ${name} = InstanceType<typeof ${className}>;\ntype ${argsType} = ConstructorParameters<typeof ${className}>[0];\n${exp}const ${name} = function (args: ${argsType}): ${name} {\n  return new ${className}(args);\n} as {\n  (args: ${argsType}): ${name};\n  new (args: ${argsType}): ${name};\n};`;
}

export function emitServiceDeclaration(
  ctx: DeclarationEmitterContext,
  decl: ServiceDeclaration,
  isExport: boolean,
): string {
  ctx.addEffectImport("Context");
  ctx.addEffectImport("Effect");
  const name = decl.id.name;
  const exp = isExport ? "export " : "";
  const tag = decl.customTag ? decl.customTag.raw : `"app/${name}"`;
  const members = decl.members
    .map(
      (m) =>
        `  readonly ${m.name.name}: ${ctx.emitTypeNode(m.typeAnnotation)};`,
    )
    .join("\n");

  if (decl.typeParams?.length) {
    const declaredParams = ctx.emitTypeParameters(decl.typeParams);
    const shapeName = `${name}$Shape`;
    const className = `${name}$Class`;
    const anyArgs = `<${decl.typeParams.map(() => "any").join(", ")}>`;
    const shapeBody = members ? `{\n${members}\n}` : "{}";
    return `${exp}interface ${shapeName}${declaredParams} ${shapeBody}\n${exp}class ${className}${declaredParams} extends Context.Service<${className}${anyArgs}, ${shapeName}${anyArgs}>()(${tag}) {}\n${exp}const ${name} = ${className};\n${exp}namespace ${name} {\n  export type Service = ${shapeName}${anyArgs};\n}\n${exp}type ${name}${declaredParams} = ${shapeName}${declaredParams};`;
  }

  const shapeBody = members ? `{\n${members}\n}` : "{}";
  return `${exp}class ${name} extends Context.Service<${name}, ${shapeBody}>()(${tag}) {}`;
}

let syntheticDestructureId = 0;

export function extractRecordFields(
  typeNode: RecordTypeNode,
  getRecordType?: (name: string) => RecordTypeNode | undefined,
): Map<string, RecordFieldInfo> {
  const result = new Map<string, RecordFieldInfo>();
  for (const field of typeNode.fields) {
    let childNode: RecordTypeNode | undefined;
    if (field.typeAnnotation?.kind === "RecordTypeNode") {
      childNode = field.typeAnnotation;
    } else if (
      field.typeAnnotation?.kind === "TypeReferenceNode" &&
      getRecordType
    ) {
      childNode = getRecordType(field.typeAnnotation.name.name);
    }
    const children = childNode
      ? extractRecordFields(childNode, getRecordType)
      : undefined;
    result.set(field.name.name, {
      optional: Boolean(field.optional),
      fields: children,
    });
  }
  return result;
}

export function patternHasOptionalField(
  pattern: RecordPattern,
  fieldsInfo?: Map<string, RecordFieldInfo>,
): boolean {
  if (!fieldsInfo) return false;
  for (const f of pattern.fields) {
    if (f.isRest) continue;
    const info = fieldsInfo.get(f.key.name);
    if (info?.optional) return true;
    if (f.pattern?.kind === "RecordPattern" && info?.fields) {
      if (patternHasOptionalField(f.pattern, info.fields)) return true;
    }
  }
  return false;
}

export function emitUnpackedRecordPattern(options: {
  pat: RecordPattern;
  basePath: string;
  fieldsMap?: Map<string, RecordFieldInfo>;
  emitBindingTarget: (target: BindingTarget | Pattern) => string;
  addEffectImport: (name: string) => void;
  exp?: string;
  keyword?: string;
  indent?: string;
  onRecordBinding?: (
    varName: string,
    fields: Map<string, RecordFieldInfo>,
  ) => void;
}): string[] {
  const {
    pat,
    basePath,
    fieldsMap,
    emitBindingTarget,
    addEffectImport,
    exp = "",
    keyword = "const",
    indent = "",
    onRecordBinding,
  } = options;
  const lines: string[] = [];

  const unpackOptionalArray = (arrPat: ArrayPattern, optRef: string) => {
    addEffectImport("Option");
    for (let i = 0; i < arrPat.elements.length; i++) {
      const el = arrPat.elements[i];
      if (el.kind === "WildcardPattern" || el.kind === "LiteralPattern") {
        continue;
      }
      if (el.kind === "RestPattern") {
        const arg = emitBindingTarget(el.argument);
        if (arg) {
          lines.push(
            `${indent}${exp}${keyword} ${arg} = Option.map(${optRef}, ($v) => $v.slice(${i}));`,
          );
        }
        continue;
      }
      const elemOpt = `Option.flatMap(${optRef}, ($v) => Option.fromNullishOr($v[${i}]))`;
      if (el.kind === "RecordPattern") {
        const subOpt = `$funkscriptOpt${syntheticDestructureId++}`;
        lines.push(`${indent}const ${subOpt} = ${elemOpt};`);
        unpackOptionalRecord(el, subOpt, undefined);
      } else if (el.kind === "ArrayPattern") {
        const subOpt = `$funkscriptOpt${syntheticDestructureId++}`;
        lines.push(`${indent}const ${subOpt} = ${elemOpt};`);
        unpackOptionalArray(el, subOpt);
      } else {
        const varName = emitBindingTarget(el);
        if (varName) {
          lines.push(`${indent}${exp}${keyword} ${varName} = ${elemOpt};`);
        }
      }
    }
  };

  const unpackOptionalRecord = (
    recPat: RecordPattern,
    optRef: string,
    subFieldsMap?: Map<string, RecordFieldInfo>,
  ) => {
    addEffectImport("Option");
    const restField = recPat.fields.find((f) => f.isRest);
    if (restField) {
      const nonRest = recPat.fields.filter((f) => !f.isRest);
      lines.push(
        `${indent}${exp}${keyword} ${restField.key.name} = Option.map(${optRef}, ({ ${nonRest.map((f) => `${f.key.name}: _${f.key.name}`).join(", ")}, ...$funkscriptRest }) => $funkscriptRest);`,
      );
    }
    for (const f of recPat.fields) {
      if (f.isRest) continue;
      if (
        f.pattern?.kind === "WildcardPattern" ||
        f.pattern?.kind === "LiteralPattern"
      ) {
        continue;
      }
      const info = subFieldsMap?.get(f.key.name);
      const isOpt = info?.optional === true;
      const mappedOpt = isOpt
        ? `Option.flatMap(${optRef}, ($v) => Option.fromNullishOr($v.${f.key.name}))`
        : `Option.map(${optRef}, ($v) => $v.${f.key.name})`;
      if (f.pattern?.kind === "RecordPattern") {
        const subOpt = `$funkscriptOpt${syntheticDestructureId++}`;
        lines.push(`${indent}const ${subOpt} = ${mappedOpt};`);
        unpackOptionalRecord(f.pattern, subOpt, info?.fields);
      } else if (f.pattern?.kind === "ArrayPattern") {
        const subOpt = `$funkscriptOpt${syntheticDestructureId++}`;
        lines.push(`${indent}const ${subOpt} = ${mappedOpt};`);
        unpackOptionalArray(f.pattern, subOpt);
      } else {
        const varName = f.pattern ? emitBindingTarget(f.pattern) : f.key.name;
        if (varName) {
          lines.push(`${indent}${exp}${keyword} ${varName} = ${mappedOpt};`);
        }
      }
    }
  };

  const unpackRecord = (
    recPat: RecordPattern,
    currentPath: string,
    subFieldsMap?: Map<string, RecordFieldInfo>,
  ) => {
    const restField = recPat.fields.find((f) => f.isRest);
    if (restField) {
      const nonRest = recPat.fields.filter((f) => !f.isRest);
      const restTemp = `$funkscriptRest${syntheticDestructureId++}`;
      lines.push(
        `${indent}const { ${nonRest.map((f) => `${f.key.name}: _${f.key.name}`).join(", ")}, ...${restTemp} } = ${currentPath};`,
      );
      lines.push(
        `${indent}${exp}${keyword} ${restField.key.name} = ${restTemp};`,
      );
    }
    for (const f of recPat.fields) {
      if (f.isRest) continue;
      if (
        f.pattern?.kind === "WildcardPattern" ||
        f.pattern?.kind === "LiteralPattern"
      ) {
        continue;
      }
      const info = subFieldsMap?.get(f.key.name);
      const isOpt = info?.optional === true;
      const fieldPath = `${currentPath}.${f.key.name}`;
      if (f.pattern?.kind === "RecordPattern") {
        if (isOpt) {
          const optTemp = `$funkscriptOpt${syntheticDestructureId++}`;
          addEffectImport("Option");
          lines.push(
            `${indent}const ${optTemp} = Option.fromNullishOr(${fieldPath});`,
          );
          unpackOptionalRecord(f.pattern, optTemp, info?.fields);
        } else {
          unpackRecord(f.pattern, fieldPath, info?.fields);
        }
      } else if (f.pattern?.kind === "ArrayPattern") {
        if (isOpt) {
          const optTemp = `$funkscriptOpt${syntheticDestructureId++}`;
          addEffectImport("Option");
          lines.push(
            `${indent}const ${optTemp} = Option.fromNullishOr(${fieldPath});`,
          );
          unpackOptionalArray(f.pattern, optTemp);
        } else {
          const varName = emitBindingTarget(f.pattern);
          if (varName) {
            lines.push(`${indent}${exp}${keyword} ${varName} = ${fieldPath};`);
          }
        }
      } else {
        const varName = f.pattern ? emitBindingTarget(f.pattern) : f.key.name;
        if (!varName) continue;
        if (isOpt) {
          addEffectImport("Option");
          lines.push(
            `${indent}${exp}${keyword} ${varName} = Option.fromNullishOr(${fieldPath});`,
          );
        } else {
          lines.push(`${indent}${exp}${keyword} ${varName} = ${fieldPath};`);
          if (info?.fields) {
            onRecordBinding?.(varName, info.fields);
          }
        }
      }
    }
  };

  unpackRecord(pat, basePath, fieldsMap);
  return lines;
}

function lookupRecordType(
  ctx: DeclarationEmitterContext,
  name: string,
): RecordTypeNode | undefined {
  const res = ctx.getRecordTypeNode?.(name) ?? ctx.recordContracts.get(name);
  return res?.kind === "RecordTypeNode" ? res : undefined;
}

function resolveRecordFieldsForType(
  ctx: DeclarationEmitterContext,
  typeNode: TypeNode | undefined,
): {
  recordType: RecordTypeNode | undefined;
  fields: Map<string, RecordFieldInfo> | undefined;
} {
  let resolved: TypeNode | undefined = typeNode;
  if (resolved?.kind === "TypeReferenceNode") {
    resolved = lookupRecordType(ctx, resolved.name.name);
  }
  const recordType = resolved?.kind === "RecordTypeNode" ? resolved : undefined;
  const fields = recordType
    ? extractRecordFields(recordType, (name) => lookupRecordType(ctx, name))
    : undefined;
  return { recordType, fields };
}

function emitParamSchemaDecode(
  ctx: DeclarationEmitterContext,
  typeAnn: TypeNode,
  argExpr: string,
): string {
  if (
    typeAnn.kind === "TypeReferenceNode" &&
    ctx.recordContracts.has(typeAnn.name.name)
  ) {
    return `${typeAnn.name.name}DecodeChecked(${argExpr})`;
  }
  return `Schema.decodeUnknownSync(${ctx.emitSchemaTypeField(typeAnn)})(${argExpr})`;
}

function getRecordFieldInfoForBinding(
  ctx: DeclarationEmitterContext,
  decl: BindingDeclaration,
): Map<string, RecordFieldInfo> | undefined {
  if (decl.typeAnnotation) {
    const resolved = resolveRecordFieldsForType(ctx, decl.typeAnnotation);
    if (resolved.fields) return resolved.fields;
  }
  if (decl.init.kind === "Identifier") {
    const fields = ctx.recordFields(decl.init.name);
    if (fields) return fields;
    const resolved = resolveRecordFieldsForType(
      ctx,
      ctx.getTypeNodeForExpression?.(decl.init),
    );
    if (resolved.fields) return resolved.fields;
  }
  if (decl.init.kind === "MemberExpression") {
    const field = ctx.recordField?.(decl.init);
    if (field?.fields) return field.fields;
    const resolved = resolveRecordFieldsForType(
      ctx,
      ctx.getTypeNodeForExpression?.(decl.init),
    );
    if (resolved.fields) return resolved.fields;
  }
  if (decl.init.kind === "RecordExpression") {
    return extractRecordFieldsForBinding(ctx, decl);
  }
  return undefined;
}

function extractRecordFieldsForBinding(
  ctx: DeclarationEmitterContext,
  decl: BindingDeclaration,
): Map<string, RecordFieldInfo> | undefined {
  if (decl.isMut) return undefined;
  if (decl.typeAnnotation) {
    const resolved = resolveRecordFieldsForType(ctx, decl.typeAnnotation);
    if (resolved.fields) return resolved.fields;
  }
  if (decl.init.kind === "Identifier") {
    return ctx.recordFields(decl.init.name);
  }
  if (decl.init.kind === "RecordExpression") {
    const fields = new Map<string, RecordFieldInfo>();
    let hasTracked = false;
    for (const prop of decl.init.entries) {
      if (prop.kind === "SpreadEntry") {
        if (prop.argument.kind === "Identifier") {
          const spreadFields = ctx.recordFields(prop.argument.name);
          if (spreadFields) {
            for (const [key, info] of spreadFields) {
              if (info.optional) hasTracked = true;
              fields.set(key, {
                optional: info.optional,
                defaultBinding: undefined,
                fields: info.fields,
              });
            }
          }
        }
      } else if (prop.kind === "FieldEntry" || prop.kind === "ShorthandEntry") {
        const keyName = prop.key.name;
        if (keyName) {
          const isOpt =
            prop.kind === "FieldEntry"
              ? ctx.isOptionalValue(prop.value)
              : ctx.isOptionalValue(prop.key);
          if (isOpt) hasTracked = true;
          fields.set(keyName, {
            optional: isOpt,
            defaultBinding: undefined,
            fields: undefined,
          });
        }
      }
    }
    if (hasTracked) return fields;
  }
  return undefined;
}

export function emitBindingDeclaration(
  ctx: DeclarationEmitterContext,
  decl: BindingDeclaration,
  isExport = false,
): string {
  const scope = ctx.parameterScopes.at(-1);
  const idName =
    decl.id.kind === "Identifier" || decl.id.kind === "UpperIdentifier"
      ? decl.id.name
      : undefined;
  if (idName) {
    if (scope) scope.set(idName, ctx.isOptionalValue(decl.init));
    const aliasedFields = extractRecordFieldsForBinding(ctx, decl);
    ctx.recordScopes.at(-1)?.set(idName, aliasedFields);
    if (isPrimitiveType(decl.typeAnnotation) || ctx.isPrimitive(decl.init)) {
      ctx.primitiveIdentifiers.add(idName);
    } else {
      ctx.primitiveIdentifiers.delete(idName);
    }
  }

  const fieldsInfo =
    decl.id.kind === "RecordPattern"
      ? getRecordFieldInfoForBinding(ctx, decl)
      : undefined;

  if (decl.id.kind === "RecordPattern" && fieldsInfo) {
    for (const f of decl.id.fields) {
      if (f.isRest) continue;
      const varName =
        f.pattern?.kind === "VariablePattern"
          ? f.pattern.name.name
          : f.key.name;
      const info = fieldsInfo.get(f.key.name);
      const isOpt = Boolean(info?.optional);
      if (scope) scope.set(varName, isOpt);
      if (info?.fields) {
        ctx.recordScopes.at(-1)?.set(varName, info.fields);
      }
    }
  }

  if (ctx.variableTypeScopes.length) {
    const inferred =
      decl.typeAnnotation ??
      (decl.isMut || decl.isJs
        ? undefined
        : ctx.getTypeNodeForExpression?.(decl.init));
    ctx.trackBindingType(decl.id, inferred, Boolean(decl.typeAnnotation));
  }

  const bindingNames = collectBindingNames(decl.id);
  const exp = isExport && bindingNames.length > 0 ? "export " : "";
  const keyword = decl.isMut ? "let" : "const";
  const typeAnn = decl.typeAnnotation
    ? `: ${ctx.emitTypeNode(decl.typeAnnotation)}`
    : "";

  if (
    decl.id.kind === "RecordPattern" &&
    fieldsInfo &&
    patternHasOptionalField(decl.id, fieldsInfo)
  ) {
    ctx.addEffectImport("Option");
    const boundNames = collectBindingNames(decl.id);
    const canUseDirectInit =
      decl.init.kind === "Identifier" &&
      !boundNames.includes(decl.init.name) &&
      !decl.typeAnnotation &&
      !decl.isJs;
    let sourceRef = "";
    let initStatement = "";
    const initExpr = decl.isJs
      ? `Effect.runPromise(${ctx.emitExpression(decl.init)})`
      : ctx.emitBindingValue(decl.init, Boolean(decl.typeAnnotation));

    if (canUseDirectInit) {
      sourceRef = (decl.init as Identifier).name;
    } else {
      sourceRef = `$funkscriptDestructure${syntheticDestructureId++}`;
      initStatement = `const ${sourceRef}${typeAnn} = ${initExpr};\n`;
    }

    const lines = emitUnpackedRecordPattern({
      pat: decl.id,
      basePath: sourceRef,
      fieldsMap: fieldsInfo,
      emitBindingTarget: (target) => ctx.emitBindingTarget(target),
      addEffectImport: (name) => ctx.addEffectImport(name),
      exp,
      keyword,
    });

    return `${initStatement}${lines.join("\n")}`;
  }

  const target = ctx.emitBindingTarget(decl.id);

  if (decl.isJs) {
    ctx.addEffectImport("Effect");
    if (decl.init.kind === "FunctionExpression") {
      const fn = decl.init;
      const validations = fn.params
        .flatMap((p, index) => {
          if (p.name.kind === "Identifier") {
            if (!p.typeAnnotation) return [];
            const paramName = p.name.name;
            return [
              `  ${paramName} = ${emitParamSchemaDecode(ctx, p.typeAnnotation, paramName)};`,
            ];
          }
          if (p.name.kind === "RecordPattern") {
            const rawParam = `$funkscriptParam${index}`;
            if (!p.typeAnnotation) {
              return [
                `  const ${ctx.emitBindingTarget(p.name)} = ${rawParam};`,
              ];
            }
            const typeAnn = p.typeAnnotation;
            const decodedVar = `$funkscriptDecoded${index}`;
            const decodeStmt = `  const ${decodedVar} = ${emitParamSchemaDecode(ctx, typeAnn, rawParam)};`;
            const { fields: recFields } = resolveRecordFieldsForType(
              ctx,
              typeAnn,
            );
            if (patternHasOptionalField(p.name, recFields)) {
              return [decodeStmt];
            }
            return [
              decodeStmt,
              `  const ${ctx.emitBindingTarget(p.name)} = ${decodedVar};`,
            ];
          }
          return [];
        })
        .join("\n");
      const optionalBindings = fn.params.flatMap((p, index) => {
        if (p.name.kind === "RecordPattern") {
          const { fields: recFields } = resolveRecordFieldsForType(
            ctx,
            p.typeAnnotation,
          );
          if (patternHasOptionalField(p.name, recFields)) {
            ctx.addEffectImport("Option");
            const sourceRef = p.typeAnnotation
              ? `$funkscriptDecoded${index}`
              : `$funkscriptParam${index}`;
            return emitUnpackedRecordPattern({
              pat: p.name,
              basePath: sourceRef,
              fieldsMap: recFields,
              emitBindingTarget: (target) => ctx.emitBindingTarget(target),
              addEffectImport: (name) => ctx.addEffectImport(name),
              indent: "  ",
            });
          }
        }
        return [];
      });
      if (validations || optionalBindings.length > 0)
        ctx.addEffectImport("Schema");
      const prevPrimitiveIdentifiers = new Set(ctx.primitiveIdentifiers);
      for (const p of fn.params) {
        const isPrim = isPrimitiveType(p.typeAnnotation);
        for (const n of collectBindingNames(p.name)) {
          if (isPrim) {
            ctx.primitiveIdentifiers.add(n);
          } else {
            ctx.primitiveIdentifiers.delete(n);
          }
        }
      }
      const params = fn.params
        .map((p, index) => {
          const rest = p.isRest ? "..." : "";
          let name = ctx.emitBindingTarget(p.name);
          if (p.name.kind === "RecordPattern") {
            name = `$funkscriptParam${index}`;
          }
          const t = p.typeAnnotation
            ? `: ${ctx.emitTypeNode(p.typeAnnotation)}`
            : "";
          const def = p.defaultValue
            ? ` = ${ctx.emitExpression(p.defaultValue)}`
            : "";
          return `${rest}${name}${t}${def}`;
        })
        .join(", ");
      const paramScopeEntries: [string, boolean][] = [];
      const varTypeEntries: [string, TypeNode | undefined][] = [];
      const recordDefaults: string[] = [];
      const recordScope = new Map<
        string,
        Map<string, RecordFieldInfo> | undefined
      >();
      for (let paramIndex = 0; paramIndex < fn.params.length; paramIndex++) {
        const p = fn.params[paramIndex];
        if (p.name.kind === "Identifier") {
          const paramName = p.name.name;
          paramScopeEntries.push([paramName, false]);
          if (p.typeAnnotation?.kind === "RecordTypeNode") {
            const mapped = new Map<string, RecordFieldInfo>();
            p.typeAnnotation.fields.forEach((field) => {
              const binding = field.defaultValue
                ? `${paramName}$${field.name.name}`
                : undefined;
              if (field.defaultValue) {
                ctx.requireWithDefault();
                recordDefaults.push(
                  `  const ${binding} = withDefault(${paramName}.${field.name.name}, ${ctx.emitExpression(field.defaultValue)});`,
                );
              }
              const children =
                field.typeAnnotation?.kind === "RecordTypeNode"
                  ? extractRecordFields(field.typeAnnotation)
                  : undefined;
              mapped.set(field.name.name, {
                optional: Boolean(field.optional),
                defaultBinding: binding,
                fields: children,
              });
            });
            recordScope.set(p.name.name, mapped);
          } else if (
            p.typeAnnotation?.kind === "TypeReferenceNode" &&
            ctx.recordContracts.has(p.typeAnnotation.name.name)
          ) {
            const contract = ctx.recordContracts.get(
              p.typeAnnotation.name.name,
            )!;
            if (contract?.kind === "RecordTypeNode") {
              recordScope.set(p.name.name, extractRecordFields(contract));
            }
          }
        } else if (p.name.kind === "RecordPattern") {
          const { recordType: recType, fields: recFields } =
            resolveRecordFieldsForType(ctx, p.typeAnnotation);
          if (patternHasOptionalField(p.name, recFields)) {
            const collectParamsFromPattern = (
              pat: RecordPattern,
              fieldsMap?: Map<string, RecordFieldInfo>,
              typeNode?: TypeNode,
              parentIsOpt = false,
            ) => {
              for (const f of pat.fields) {
                if (f.isRest) {
                  paramScopeEntries.push([f.key.name, parentIsOpt]);
                  varTypeEntries.push([f.key.name, undefined]);
                  continue;
                }
                const info = fieldsMap?.get(f.key.name);
                const isOpt = parentIsOpt || info?.optional === true;
                const matchingFieldType =
                  typeNode?.kind === "RecordTypeNode"
                    ? typeNode.fields.find((tf) => tf.name.name === f.key.name)
                        ?.typeAnnotation
                    : undefined;
                if (f.pattern?.kind === "RecordPattern") {
                  const subType = resolveRecordFieldsForType(
                    ctx,
                    matchingFieldType,
                  ).recordType;
                  collectParamsFromPattern(
                    f.pattern,
                    info?.fields,
                    subType,
                    isOpt,
                  );
                } else if (f.pattern?.kind === "ArrayPattern") {
                  const elemType =
                    matchingFieldType?.kind === "ArrayTypeNode"
                      ? matchingFieldType.elementType
                      : undefined;
                  for (const el of f.pattern.elements) {
                    for (const n of collectBindingNames(el)) {
                      paramScopeEntries.push([n, isOpt]);
                      varTypeEntries.push([n, elemType]);
                    }
                  }
                } else {
                  const varName = f.pattern
                    ? f.pattern.kind === "VariablePattern"
                      ? f.pattern.name.name
                      : ctx.emitBindingTarget(f.pattern)
                    : f.key.name;
                  paramScopeEntries.push([varName, isOpt]);
                  if (!isOpt && info?.fields) {
                    recordScope.set(varName, info.fields);
                  }
                  if (matchingFieldType) {
                    varTypeEntries.push([varName, matchingFieldType]);
                  }
                }
              }
            };
            collectParamsFromPattern(p.name, recFields, recType);
            continue;
          }
        }
        for (const n of collectBindingNames(p.name)) {
          varTypeEntries.push([n, p.typeAnnotation]);
        }
      }
      ctx.parameterScopes.push(new Map(paramScopeEntries));
      ctx.variableTypeScopes.push(new Map(varTypeEntries));
      ctx.recordScopes.push(recordScope);
      const headerStatements = [
        validations,
        ...recordDefaults,
        ...optionalBindings,
      ]
        .filter(Boolean)
        .join("\n");
      const prefix = headerStatements ? `${headerStatements}\n` : "";
      try {
        if (fn.body.kind === "BlockStatement") {
          const retExpr = fn.body.finalExpression
            ? ctx.emitExpression(fn.body.finalExpression)
            : "undefined";
          if (fn.body.statements.length === 0) {
            return `${exp}${keyword} ${target} = async (${params}) => {\n${prefix}  return Effect.runPromise(${retExpr});\n};`;
          }
          const stmts = fn.body.statements
            .map((s) => "    " + ctx.emitStatement(s))
            .join("\n");
          return `${exp}${keyword} ${target} = async (${params}) => {\n${prefix}  return Effect.runPromise(Effect.gen(function* () {\n${stmts}\n    return ${retExpr};\n  }));\n};`;
        }
        return `${exp}${keyword} ${target} = async (${params}) => {\n${prefix}  return Effect.runPromise(${ctx.emitExpression(fn.body)});\n};`;
      } finally {
        ctx.primitiveIdentifiers = prevPrimitiveIdentifiers;
        ctx.recordScopes.pop();
        ctx.parameterScopes.pop();
        ctx.variableTypeScopes.pop();
      }
    }
    return `${exp}${keyword} ${target}${typeAnn} = Effect.runPromise(${ctx.emitExpression(decl.init)});`;
  }

  const bindingName =
    decl.id.kind === "Identifier" || decl.id.kind === "UpperIdentifier"
      ? decl.id.name
      : undefined;
  const fnBody =
    decl.init.kind === "FunctionExpression" ? decl.init.body : undefined;
  const finalExpr =
    fnBody?.kind === "BlockStatement" ? fnBody.finalExpression : fnBody;
  const returnsEffectCall =
    finalExpr?.kind === "CallExpression" &&
    finalExpr.callee.kind === "MemberExpression" &&
    finalExpr.callee.object.kind === "UpperIdentifier" &&
    finalExpr.callee.object.name === "Effect";
  const isEffectFunction =
    bindingName !== undefined &&
    decl.init.kind === "FunctionExpression" &&
    (decl.init.returnType?.kind === "EffectTypeNode" ||
      decl.init.body.kind === "EffectBlockExpression" ||
      (decl.init.body.kind === "BlockStatement" &&
        decl.init.body.finalExpression?.kind === "EffectBlockExpression") ||
      returnsEffectCall);
  let initExpr: string;
  if (
    isEffectFunction &&
    decl.init.kind === "FunctionExpression" &&
    bindingName
  ) {
    ctx.addEffectImport("Effect");
    initExpr = ctx.emitNamedEffectFunction(decl.init, bindingName);
  } else {
    initExpr = ctx.emitBindingValue(decl.init, Boolean(decl.typeAnnotation));
  }
  return `${exp}${keyword} ${target}${typeAnn} = ${initExpr};`;
}

export function emitTopLevelDeclaration(
  ctx: DeclarationEmitterContext,
  decl: TopLevelDeclaration,
  isExport = false,
): string {
  switch (decl.kind) {
    case "ImportDeclaration":
      return renderImport(
        decl,
        ctx.preserveFunImports ? decl.source.raw : undefined,
        ctx.modularEffectImports,
        (name) => ctx.emitBindingTarget(name),
      );
    case "ExportFromDeclaration":
      return renderExportFrom(
        decl,
        ctx.preserveFunImports ? decl.source.raw : undefined,
      );
    case "ExportDeclaration":
      return emitTopLevelDeclaration(ctx, decl.declaration, true);
    case "ExportDefaultDeclaration":
      return `export default ${ctx.emitExpression(decl.expression)};`;
    case "SchemaDeclaration":
      return ctx.emitSchemaDeclaration(decl, isExport);
    case "ErrorDeclaration":
      return emitErrorDeclaration(ctx, decl, isExport);
    case "ServiceDeclaration":
      return emitServiceDeclaration(ctx, decl, isExport);
    case "BindingDeclaration": {
      const binding = emitBindingDeclaration(ctx, decl, isExport);
      if (
        decl.id.kind !== "UpperIdentifier" ||
        !ctx.adapterSchemaNames.has(decl.id.name)
      )
        return binding;
      const name = decl.id.name;
      return `${binding}\n${isExport ? "export " : ""}type ${name} = typeof ${name}.Type;`;
    }
    case "WhenStatement":
      return ctx.emitWhenStatement(decl);
    case "TsEscapeDeclaration":
      return decl.code + "\n";
    case "AsDeclaration":
      ctx.addEffectImport("Effect");
      ctx.addEffectImport("Scope");
      return emitAssemblyScript(decl);
  }
}
