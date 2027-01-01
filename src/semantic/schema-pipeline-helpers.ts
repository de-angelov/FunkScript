import type { Expression, MemberExpression } from "../ast/types.js";

export const SCHEMA_UPPER_STAGES = new Set([
  "NullOr",
  "NullishOr",
  "UndefinedOr",
]);

export const SCHEMA_STANDALONE_STAGES = new Set([
  "optionalKey",
  "requiredKey",
  "NullOr",
  "NullishOr",
  "UndefinedOr",
]);

function schemaMember(
  method: string,
  span: Expression["span"],
): MemberExpression {
  return {
    kind: "MemberExpression",
    object: { kind: "UpperIdentifier", name: "Schema", span },
    property: { kind: "Identifier", name: method, span },
    span,
  };
}

/**
 * Qualifies unbound Effect `Schema` check helpers (e.g. `makeFilter(...)`,
 * `isPattern(...)`, `makeFilterGroup([...])`) inside a resolved `Schema.check`
 * pipeline stage.
 */
export function qualifySchemaCheckArg(
  arg: Expression,
  isUserBinding: (name: string, siteOffset?: number) => boolean,
  addSchemaImport: () => void,
): Expression {
  if (arg.kind !== "CallExpression") return arg;
  const qualifyChildren = (args: readonly Expression[]): Expression[] =>
    args.map((child) =>
      child.kind === "ArrayExpression"
        ? {
            ...child,
            elements: child.elements.map((el) =>
              qualifySchemaCheckArg(el, isUserBinding, addSchemaImport),
            ),
          }
        : qualifySchemaCheckArg(child, isUserBinding, addSchemaImport),
    );
  if (
    arg.callee.kind === "Identifier" &&
    !isUserBinding(arg.callee.name, arg.callee.span.start.offset)
  ) {
    addSchemaImport();
    return {
      ...arg,
      callee: schemaMember(arg.callee.name, arg.callee.span),
      args:
        arg.callee.name === "makeFilterGroup"
          ? qualifyChildren(arg.args)
          : arg.args,
    };
  }
  if (
    arg.callee.kind === "MemberExpression" &&
    arg.callee.object.kind === "UpperIdentifier" &&
    arg.callee.object.name === "Schema" &&
    arg.callee.property.name === "makeFilterGroup"
  ) {
    addSchemaImport();
    return { ...arg, args: qualifyChildren(arg.args) };
  }
  return arg;
}
