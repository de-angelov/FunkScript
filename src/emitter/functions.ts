import { emitTailLoop } from "./tailrec.js";
import { collectLocalBindings } from "./local-bindings.js";
import { indentContinuation } from "./indent.js";
import {
  type Expression,
  type FunctionExpression,
  type RecordPattern,
  type TypeNode,
  type Span,
} from "../ast/types.js";
import { FunkScriptError } from "../errors.js";
import {
  emitUnpackedRecordPattern,
  extractRecordFields,
  patternHasOptionalField,
} from "./declarations.js";
import { type RecordFieldInfo } from "./match.js";
import type { Emitter } from "./emitter.js";
import type { ExpressionTools } from "./context.js";
type Context = Pick<
  Emitter,
  | "collectBindingNames"
  | "emitArrowExpression"
  | "emitBindingTarget"
  | "emitExpression"
  | "emitFunctionBody"
  | "emitStatement"
  | "emitTypeNode"
  | "emitTypeParameters"
  | "getRecordTypeNode"
  | "isPrimitiveType"
  | "parameterScopes"
  | "primitiveIdentifiers"
  | "recordScopes"
  | "requireWithDefault"
  | "variableTypeScopes"
>;
type Tools = Pick<
  ExpressionTools,
  | "effectImports"
  | "fieldType"
  | "isRecordType"
  | "localBindingScopes"
  | "propsRecordType"
  | "serviceParameterTypes"
  | "state"
  | "withEmitContext"
>;
function isHtmlPropsType(type?: TypeNode): boolean {
  if (!type) return false;
  if (type.kind === "TypeReferenceNode" && type.name.name === "HtmlProps")
    return true;
  if (type.kind === "IntersectionTypeNode") {
    return type.types.some((t) => isHtmlPropsType(t));
  }
  return false;
}

function validateRecordDefault(
  value: Expression,
  currentParamNames: Set<string>,
  subsequentParamNames: Set<string>,
): void {
  const visit = (
    item: unknown,
    parent?: Record<string, unknown>,
    key?: string,
  ): void => {
    if (!item || typeof item !== "object") return;
    if (Array.isArray(item)) {
      for (const child of item) visit(child, parent, key);
      return;
    }
    const node = item as Record<string, unknown>;
    if (node.kind === "Identifier" && typeof node.name === "string") {
      if (
        (parent?.kind === "MemberExpression" && key === "property") ||
        (parent?.kind === "FieldEntry" && key === "key")
      )
        return;
      if (currentParamNames.has(node.name)) {
        throw new FunkScriptError(
          `Defaulted record field cannot reference its own record parameter '${node.name}'`,
          node.span as Span | undefined,
        );
      }
      if (subsequentParamNames.has(node.name)) {
        throw new FunkScriptError(
          `Parameter '${node.name}' cannot be referenced in a default value before its declaration`,
          node.span as Span | undefined,
        );
      }
    }
    for (const [childKey, child] of Object.entries(node)) {
      if (
        childKey !== "span" &&
        childKey !== "typeAnnotation" &&
        childKey !== "returnType"
      )
        visit(child, node, childKey);
    }
  };
  visit(value);
}

export function emitFunctionExpression(
  ctx: Context,
  tools: Tools,
  expr: FunctionExpression,
  traceName?: string,
): string {
  const isTryThunk = tools.state().pendingTryThunk;
  const prevPrimitiveIdentifiers = new Set(ctx.primitiveIdentifiers);
  try {
    return tools.withEmitContext(
      {
        pendingTryThunk: false,
        inTryContext: isTryThunk,
        inPipelineStage: false,
        currentPlaceholderParam: null,
        contextualRecord: false,
      },
      () => {
        for (const p of expr.params) {
          const isPrim = ctx.isPrimitiveType(p.typeAnnotation);
          for (const n of ctx.collectBindingNames(p.name)) {
            if (isPrim) {
              ctx.primitiveIdentifiers.add(n);
            } else {
              ctx.primitiveIdentifiers.delete(n);
            }
          }
        }
        const params = expr.params
          .map((p, index) => {
            const rest = p.isRest ? "..." : "";
            let name = ctx.emitBindingTarget(p.name);
            if (p.name.kind === "RecordPattern") {
              let recType: TypeNode | undefined = p.typeAnnotation;
              if (recType?.kind === "TypeReferenceNode") {
                recType = ctx.getRecordTypeNode(recType.name.name);
              }
              const recFields =
                recType?.kind === "RecordTypeNode"
                  ? extractRecordFields(recType, (name) =>
                      ctx.getRecordTypeNode(name),
                    )
                  : undefined;
              if (patternHasOptionalField(p.name, recFields)) {
                name = `$funkscriptParam${index}`;
              }
            }
            let typeAnn = "";
            if (p.typeAnnotation) {
              const base = ctx.emitTypeNode(p.typeAnnotation);
              typeAnn = `: ${base}`;
            }
            const defaultValue = p.defaultValue
              ? ` = ${ctx.emitExpression(p.defaultValue)}`
              : "";
            return `${rest}${name}${typeAnn}${defaultValue}`;
          })
          .join(", ");
        const typeParams = ctx.emitTypeParameters(expr.typeParams, true);
        const retType = expr.returnType
          ? `: ${ctx.emitTypeNode(expr.returnType)}`
          : "";

        const records = new Map<
          string,
          Map<string, RecordFieldInfo> | undefined
        >();
        const recordDefaults: string[] = [];
        expr.params.forEach((param, paramIndex) => {
          if (param.name.kind === "RecordPattern") {
            let recType: TypeNode | undefined = param.typeAnnotation;
            if (recType?.kind === "TypeReferenceNode") {
              recType = ctx.getRecordTypeNode(recType.name.name) ?? recType;
            }
            const recFields =
              recType?.kind === "RecordTypeNode"
                ? extractRecordFields(recType, (name) =>
                    ctx.getRecordTypeNode(name),
                  )
                : undefined;
            if (patternHasOptionalField(param.name, recFields)) {
              recordDefaults.push(
                ...emitUnpackedRecordPattern({
                  pat: param.name,
                  basePath: `$funkscriptParam${paramIndex}`,
                  fieldsMap: recFields,
                  emitBindingTarget: (target) => ctx.emitBindingTarget(target),
                  addEffectImport: (name) => tools.effectImports.add(name),
                  indent: "  ",
                  onRecordBinding: (varName, fields) => {
                    records.set(varName, fields);
                  },
                }),
              );
            }
            return;
          }
          if (param.name.kind !== "Identifier") return;
          const paramName = param.name.name;
          const declared = param.typeAnnotation;
          if (isHtmlPropsType(declared)) {
            records.set(paramName, undefined);
            return;
          }
          let recordType: TypeNode | undefined =
            declared?.kind === "TypeReferenceNode"
              ? ctx.getRecordTypeNode(declared.name.name)
              : declared;
          recordType ??= tools.propsRecordType(declared);
          if (recordType?.kind !== "RecordTypeNode") {
            records.set(paramName, undefined);
            return;
          }
          const fields = recordType.fields;
          const nestedFields = (
            type: TypeNode,
          ): Map<string, RecordFieldInfo> | undefined => {
            if (type.kind !== "RecordTypeNode") {
              return undefined;
            }
            const result = new Map<string, RecordFieldInfo>();
            for (const field of type.fields) {
              const children = nestedFields(field.typeAnnotation);
              result.set(field.name.name, {
                optional: Boolean(field.optional),
                fields: children,
              });
            }
            return [...result.values()].some(
              (field) => field.optional || field.fields,
            )
              ? result
              : undefined;
          };
          if (
            !fields.some(
              (field) =>
                field.optional ||
                field.defaultValue ||
                nestedFields(field.typeAnnotation),
            )
          ) {
            records.set(paramName, undefined);
            return;
          }
          const mapped = new Map<string, RecordFieldInfo>();
          fields.forEach((field) => {
            const binding = field.defaultValue
              ? `${paramName}$${field.name.name}`
              : undefined;
            if (field.defaultValue) {
              const currentParamNames = new Set(
                ctx.collectBindingNames(expr.params[paramIndex].name),
              );
              const subsequentParamNames = new Set(
                expr.params
                  .slice(paramIndex + 1)
                  .flatMap((p) => ctx.collectBindingNames(p.name)),
              );
              validateRecordDefault(
                field.defaultValue,
                currentParamNames,
                subsequentParamNames,
              );
              ctx.requireWithDefault();
              recordDefaults.push(
                `  const ${binding} = withDefault(${paramName}.${field.name.name}, ${ctx.emitExpression(field.defaultValue)});`,
              );
            }
            const children = nestedFields(field.typeAnnotation);
            mapped.set(field.name.name, {
              optional: Boolean(field.optional),
              defaultBinding: binding,
              fields: children,
            });
          });
          records.set(paramName, mapped);
        });
        if (expr.body.kind === "BlockStatement") {
          for (const stmt of expr.body.statements) {
            if (
              stmt.kind !== "BindingDeclaration" ||
              stmt.isMut ||
              stmt.isJs ||
              !("name" in stmt.id) ||
              records.has(stmt.id.name)
            )
              continue;
            if (stmt.init.kind === "Identifier") {
              const fields = records.get(stmt.init.name);
              if (
                !fields ||
                [...fields.values()].some((field) => field.defaultBinding)
              )
                continue;
              records.set(stmt.id.name, fields);
            } else if (stmt.init.kind === "RecordExpression") {
              const fields = new Map<string, RecordFieldInfo>();
              let hasTracked = false;
              for (const prop of stmt.init.entries) {
                if (prop.kind === "SpreadEntry") {
                  if (prop.argument.kind === "Identifier") {
                    const spreadFields = records.get(prop.argument.name);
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
                } else if (
                  prop.kind === "FieldEntry" ||
                  prop.kind === "ShorthandEntry"
                ) {
                  const keyName = prop.key.name;
                  if (keyName) {
                    fields.set(keyName, {
                      optional: false,
                      defaultBinding: undefined,
                      fields: undefined,
                    });
                  }
                }
              }
              if (hasTracked) {
                records.set(stmt.id.name, fields);
              }
            }
          }
        }
        const paramScopeEntries: [string, boolean][] = [];
        const varTypeEntries: [string, TypeNode | undefined][] = [];
        for (const p of expr.params) {
          if (p.name.kind === "RecordPattern") {
            let recType: TypeNode | undefined =
              p.typeAnnotation ?? tools.serviceParameterTypes.get(p);
            if (recType?.kind === "TypeReferenceNode") {
              recType = ctx.getRecordTypeNode(recType.name.name) ?? recType;
            }
            const recFields =
              recType?.kind === "RecordTypeNode"
                ? extractRecordFields(recType, (name) =>
                    ctx.getRecordTypeNode(name),
                  )
                : undefined;
            if (
              tools.isRecordType(recType) ||
              patternHasOptionalField(p.name, recFields)
            ) {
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
                  const matchingFieldType = tools.fieldType(
                    typeNode,
                    f.key.name,
                  );
                  if (f.pattern?.kind === "RecordPattern") {
                    collectParamsFromPattern(
                      f.pattern,
                      info?.fields,
                      matchingFieldType,
                      isOpt,
                    );
                  } else if (f.pattern?.kind === "ArrayPattern") {
                    const elemType =
                      matchingFieldType?.kind === "ArrayTypeNode"
                        ? matchingFieldType.elementType
                        : undefined;
                    for (const el of f.pattern.elements) {
                      for (const n of ctx.collectBindingNames(el)) {
                        paramScopeEntries.push([n, isOpt]);
                        varTypeEntries.push([n, elemType]);
                      }
                    }
                  } else {
                    const varName =
                      f.pattern?.kind === "VariablePattern"
                        ? f.pattern.name.name
                        : f.key.name;
                    paramScopeEntries.push([varName, isOpt]);
                    varTypeEntries.push([varName, matchingFieldType]);
                  }
                }
              };
              collectParamsFromPattern(p.name, recFields, recType);
              continue;
            }
          }
          for (const n of ctx.collectBindingNames(p.name)) {
            paramScopeEntries.push([n, false]);
            varTypeEntries.push([
              n,
              p.typeAnnotation ?? tools.serviceParameterTypes.get(p),
            ]);
          }
        }
        ctx.parameterScopes.push(new Map(paramScopeEntries));
        ctx.variableTypeScopes.push(new Map(varTypeEntries));
        ctx.recordScopes.push(records);
        tools.localBindingScopes.push(
          collectLocalBindings(
            expr.body.kind === "BlockStatement" ? expr.body.statements : [],
          ),
        );
        try {
          if (expr.isTailrec)
            return `${typeParams}(${params})${retType} => {\n${emitTailLoop(ctx, expr)}\n}`;
          if (
            traceName &&
            (expr.params.some((p) => p.defaultValue) ||
              recordDefaults.length > 0)
          ) {
            const body = ctx.emitFunctionBody(expr.body);
            const defaults = recordDefaults.length
              ? `${recordDefaults.join("\n")}\n`
              : "";
            return `${typeParams}(${params})${retType} => {\n${defaults}  return Effect.fn(${JSON.stringify(traceName)})(() => {\n  ${indentContinuation(body, 2)}\n  })();\n}`;
          }
          let result: string;
          if (expr.body.kind === "BlockStatement" || recordDefaults.length) {
            const body = ctx.emitFunctionBody(expr.body);
            result = `${typeParams}(${params})${retType} => {\n${[...recordDefaults, body].filter(Boolean).join("\n")}\n}`;
          } else {
            result = `${typeParams}(${params})${retType} => ${ctx.emitArrowExpression(expr.body)}`;
          }
          return traceName
            ? `Effect.fn(${JSON.stringify(traceName)})(${result})`
            : result;
        } finally {
          tools.localBindingScopes.pop();
          ctx.recordScopes.pop();
          ctx.parameterScopes.pop();
          ctx.variableTypeScopes.pop();
        }
      },
    );
  } finally {
    ctx.primitiveIdentifiers = prevPrimitiveIdentifiers;
  }
}
