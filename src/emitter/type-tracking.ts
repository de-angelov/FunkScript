import type {
  BindingTarget,
  Expression,
  Pattern,
  TypeNode,
} from "../ast/types.js";
import type { ImmutableProgramFacts } from "../semantic/checked-program.js";
import type { NativeCategory } from "../semantic/native-categories.js";
import type { EmitterOptions } from "./emitter-options.js";
import type { RecordFieldInfo } from "./match.js";

export interface TypeTrackingHost {
  readonly facts: ImmutableProgramFacts;
  readonly options: EmitterOptions;
  readonly parameterScopes: Array<Map<string, boolean>>;
  readonly variableTypeScopes: Array<Map<string, TypeNode | undefined>>;
  readonly recordScopes: Array<
    Map<string, Map<string, RecordFieldInfo> | undefined>
  >;
  readonly primitiveIdentifiers: Set<string>;
  readonly bindings: ImmutableProgramFacts["bindings"];
  readonly declaredTypeNames: ImmutableProgramFacts["declaredTypeNames"];
  readonly recordContracts: ImmutableProgramFacts["recordContracts"];
  collectBindingNames(target: BindingTarget | Pattern): string[];
  isUserBinding(name: string, siteOffset?: number): boolean;
  isEffectModuleBinding(name: string, siteOffset?: number): boolean;
}

export function isPrimitiveExpr(
  host: TypeTrackingHost,
  expr: Expression,
): boolean {
  if (
    expr.kind === "NumberLiteral" ||
    expr.kind === "StringLiteral" ||
    expr.kind === "BooleanLiteral" ||
    expr.kind === "UnaryExpression" ||
    expr.kind === "BinaryExpression"
  ) {
    return true;
  }
  return expr.kind === "Identifier" && host.primitiveIdentifiers.has(expr.name);
}

function isOptionalParameter(host: TypeTrackingHost, name: string): boolean {
  return (
    [...host.parameterScopes]
      .reverse()
      .find((scope) => scope.has(name))
      ?.get(name) ?? false
  );
}

export function lookupRecordFields(
  host: TypeTrackingHost,
  name: string,
): Map<string, RecordFieldInfo> | undefined {
  for (let i = host.recordScopes.length - 1; i >= 0; i--) {
    const scope = host.recordScopes[i];
    if (scope?.has(name)) return scope.get(name);
  }
  return undefined;
}

export function lookupRecordField(
  host: TypeTrackingHost,
  expr: Expression,
): RecordFieldInfo | undefined {
  if (expr.kind === "IndexExpression" && expr.index.kind === "StringLiteral") {
    const propName = expr.index.parts
      .map((p) => ("value" in p ? String(p.value) : ""))
      .join("");
    const fields =
      expr.object.kind === "Identifier"
        ? lookupRecordFields(host, expr.object.name)
        : lookupRecordField(host, expr.object)?.fields;
    return fields?.get(propName);
  }
  if (expr.kind !== "MemberExpression") return undefined;
  const fields =
    expr.object.kind === "Identifier"
      ? lookupRecordFields(host, expr.object.name)
      : lookupRecordField(host, expr.object)?.fields;
  return fields?.get(expr.property.name);
}

export function getTypeNodeForIdentifier(
  host: TypeTrackingHost,
  name: string,
): TypeNode | undefined {
  for (let i = host.variableTypeScopes.length - 1; i >= 0; i--) {
    const scope = host.variableTypeScopes[i];
    if (scope?.has(name)) {
      return scope.get(name);
    }
  }
  return host.bindings.get(name)?.typeAnnotation;
}

function resolveExpressionTypeNode(
  host: TypeTrackingHost,
  expr: Expression,
  visited: Set<string>,
): TypeNode | undefined {
  if (expr.kind === "Identifier") {
    for (let i = host.variableTypeScopes.length - 1; i >= 0; i--) {
      const scope = host.variableTypeScopes[i];
      if (scope?.has(expr.name)) return scope.get(expr.name);
    }
    if (visited.has(expr.name)) return undefined;
    const binding = host.bindings.get(expr.name);
    if (!binding) return undefined;
    if (binding.typeAnnotation) return binding.typeAnnotation;
    visited.add(expr.name);
    return resolveExpressionTypeNode(host, binding.init, visited);
  }
  if (expr.kind === "FunctionExpression" && expr.returnType) {
    return {
      kind: "FunctionTypeNode",
      params: expr.params,
      ...(expr.typeParams !== undefined ? { typeParams: expr.typeParams } : {}),
      returnType: expr.returnType,
      span: expr.span,
    };
  }
  if (expr.kind === "CallExpression") {
    const callee = resolveExpressionTypeNode(host, expr.callee, visited);
    if (callee?.kind === "FunctionTypeNode") return callee.returnType;
  }
  if (expr.kind === "MemberExpression") {
    return resolveFieldType(
      host,
      resolveExpressionTypeNode(host, expr.object, visited),
      expr.property.name,
    );
  }
  return undefined;
}

export function getTypeNodeForExpression(
  host: TypeTrackingHost,
  expr: Expression,
): TypeNode | undefined {
  return host.facts.unwrapTypeAlias(
    resolveExpressionTypeNode(host, expr, new Set()),
  );
}

export function isRecordTypeNode(
  host: TypeTrackingHost,
  type: TypeNode | undefined,
): boolean {
  return (
    type?.kind === "RecordTypeNode" ||
    (type?.kind === "TypeReferenceNode" &&
      (host.facts.nullishSchemaFields.has(type.name.name) ||
        host.facts.schemaRecordFields.has(type.name.name) ||
        host.recordContracts.has(type.name.name)))
  );
}

export function resolveFieldType(
  host: TypeTrackingHost,
  object: TypeNode | undefined,
  key: string,
): TypeNode | undefined {
  let record = host.facts.unwrapTypeAlias(object);
  if (record?.kind === "TypeReferenceNode") {
    const name = record.name.name;
    const known = host.facts.nullishSchemaFields.get(name)?.get(key);
    if (known) return known;
    // Only resolve local names in this module. Imported field paths are
    // resolved in the module that owns the schema.
    if (host.declaredTypeNames.has(name)) {
      const field = host.facts.schemaRecordFields
        .get(name)
        ?.find((f) => f.name.name === key);
      const child = host.facts.unwrapTypeAlias(field?.typeAnnotation);
      if (isRecordTypeNode(host, child)) return child;
    }
    record =
      name === "Option" && record.typeArgs?.length === 1
        ? record.typeArgs[0]
        : host.recordContracts.get(name);
  }
  if (record?.kind === "RecordTypeNode") {
    return record.fields.find((f) => f.name.name === key)?.typeAnnotation;
  }
  return undefined;
}

export function trackBindingType(
  host: TypeTrackingHost,
  target: BindingTarget | Pattern,
  type: TypeNode | undefined,
  explicit = false,
): void {
  const scope = host.variableTypeScopes.at(-1);
  if (!scope) return;
  if (target.kind === "RecordPattern") {
    for (const field of target.fields) {
      trackBindingType(
        host,
        field.pattern ?? field.key,
        field.isRest ? undefined : resolveFieldType(host, type, field.key.name),
      );
    }
    return;
  }
  const resolved = host.facts.unwrapTypeAlias(type);
  const result =
    resolved?.kind === "FunctionTypeNode" ? resolved.returnType : resolved;
  const retain =
    explicit ||
    isRecordTypeNode(host, resolved) ||
    (result?.kind === "TypeReferenceNode" && result.name.name === "JSNullish");
  for (const name of host.collectBindingNames(target)) {
    scope.set(
      name,
      retain && target.kind !== "ArrayPattern" ? type : undefined,
    );
  }
}

export function trackEffectBinding(
  host: TypeTrackingHost,
  target: BindingTarget,
  effect: Expression,
): void {
  const type = getTypeNodeForExpression(host, effect);
  let success = type?.kind === "EffectTypeNode" ? type.success : undefined;
  if (
    effect.kind === "CallExpression" &&
    effect.callee.kind === "MemberExpression" &&
    effect.callee.object.kind === "UpperIdentifier" &&
    effect.callee.object.name === "Effect" &&
    (!host.isUserBinding("Effect", effect.callee.object.span.start.offset) ||
      host.isEffectModuleBinding(
        "Effect",
        effect.callee.object.span.start.offset,
      )) &&
    effect.callee.property.name === "succeed" &&
    effect.args.length === 1 &&
    effect.args[0] !== undefined
  ) {
    success = getTypeNodeForExpression(host, effect.args[0]);
  }
  trackBindingType(host, target, success);
}

export function isTargetNativeCategory(
  host: TypeTrackingHost,
  expr: Expression,
  category: string,
  prop: string,
  visitedBindings: Set<string> = new Set(),
): boolean {
  if (category === "array" && expr.kind === "ArrayExpression") return true;
  if (
    category === "string" &&
    (expr.kind === "StringLiteral" || expr.kind === "TemplateLiteral")
  ) {
    return true;
  }
  if (expr.kind === "CallExpression") {
    const callee = expr.callee;
    if (callee.kind === "Identifier" || callee.kind === "UpperIdentifier") {
      if (category === "array" && callee.name === "Array") return true;
      if (
        category === "collection" &&
        (callee.name === "Map" ||
          callee.name === "Set" ||
          callee.name === "WeakMap" ||
          callee.name === "WeakSet")
      ) {
        return true;
      }
      if (category === "date" && callee.name === "Date") return true;
    }
  }

  const typeNode = getTypeNodeForExpression(host, expr);
  if (typeNode) {
    if (typeNode.kind === "ArrayTypeNode") return category === "array";
    if (typeNode.kind === "TypeReferenceNode") {
      const typeName = typeNode.name.name;
      if (typeName === "Array" || typeName === "ReadonlyArray") {
        return category === "array";
      }
      if (typeName === "String" || typeName === "string") {
        return category === "string";
      }
      if (
        typeName === "Map" ||
        typeName === "Set" ||
        typeName === "WeakMap" ||
        typeName === "WeakSet"
      ) {
        return category === "collection";
      }
      if (typeName === "Date") return category === "date";
      return false;
    }
    if (
      typeNode.kind === "RecordTypeNode" ||
      typeNode.kind === "FunctionTypeNode"
    ) {
      return false;
    }
  }

  if (expr.kind === "Identifier") {
    const binding = host.bindings.get(expr.name);
    if (binding && !visitedBindings.has(expr.name)) {
      visitedBindings.add(expr.name);
      if (
        isTargetNativeCategory(
          host,
          binding.init,
          category,
          prop,
          visitedBindings,
        )
      ) {
        return true;
      }
    }
    // Pre-probed native categories for unannotated identifiers, ts escapes, and external imports.
    const categories = host.options.nativeCategories?.get(expr.name);
    if (categories) return categories.has(category as NativeCategory);
  }

  return false;
}

export function isOptionalValue(
  host: TypeTrackingHost,
  expr: Expression,
): boolean {
  if (expr.kind === "Identifier") return isOptionalParameter(host, expr.name);
  if (expr.kind === "MemberExpression") {
    return lookupRecordField(host, expr)?.optional ?? false;
  }
  if (expr.kind === "IndexExpression") return true;
  return false;
}
