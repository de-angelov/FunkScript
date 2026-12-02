import ts from "typescript";
import type { TsEscapeRange } from "./ast-info.js";

export type CustomTypeCheckDiagnostic = (
  targetNode: ts.Node,
  code: string,
  customMsg: string,
  explanation?: string,
  suggestedAction?: string,
) => void;

const OPTION_WRAPPERS = new Set([
  "fromNullishOr",
  "fromNullishOrElse",
  "Option.fromNullable",
  "Option.fromNullishOr",
  "Option.fromUndefinedOr",
]);

const SKIPPED_HELPERS = new Set([
  "__funscriptJs",
  "fromNullishOrElse",
  "fromNullishOr",
  "optionTry",
]);

function hasExplicitTypeAnnotation(expr: ts.Node): boolean {
  let curr: ts.Node | undefined = expr;
  while (curr && curr.parent) {
    const p: ts.Node = curr.parent;
    if (ts.isParenthesizedExpression(p)) {
      curr = p;
      continue;
    }
    if (
      (ts.isVariableDeclaration(p) ||
        ts.isParameter(p) ||
        ts.isPropertyDeclaration(p)) &&
      p.initializer === curr &&
      Boolean(p.type)
    ) {
      return true;
    }
    if (
      ts.isAsExpression(p) ||
      ts.isTypeAssertionExpression(p) ||
      ts.isSatisfiesExpression(p)
    ) {
      return true;
    }
    break;
  }
  return false;
}

function isOptionBoundaryAdapter(
  expr: ts.Expression,
  sf: ts.SourceFile,
): boolean {
  if (!ts.isCallExpression(expr)) return false;
  const text = expr.expression.getText(sf);
  return text === "Option.getOrNull" || text === "Option.getOrUndefined";
}

function isFunctionLikeNode(node: ts.Node): node is ts.FunctionLikeDeclaration {
  return (
    ts.isFunctionExpression(node) ||
    ts.isArrowFunction(node) ||
    ts.isFunctionDeclaration(node) ||
    ts.isMethodDeclaration(node) ||
    ts.isGetAccessorDeclaration(node)
  );
}

/** Check TypeScript nullability, Option double-wrapping, nested Effect, and untyped 'any' rules. */
export function checkTypeScriptNullabilityAndAny(options: {
  sf: ts.SourceFile;
  checker: ts.TypeChecker;
  unannotatedBindings: ReadonlySet<string>;
  memberAccesses: ReadonlySet<string>;
  tsEscapeRanges: ReadonlyArray<TsEscapeRange>;
  addCustomDiag: CustomTypeCheckDiagnostic;
}): void {
  const {
    sf,
    checker,
    unannotatedBindings,
    memberAccesses,
    tsEscapeRanges,
    addCustomDiag,
  } = options;

  const isOptionType = (t: ts.Type): boolean =>
    t.isUnion()
      ? t.types.length > 0 &&
        t.types.every((m) =>
          Boolean(checker.getPropertyOfType(m, "~effect/Option")),
        )
      : Boolean(checker.getPropertyOfType(t, "~effect/Option"));

  const isNullishFlag = (t: ts.Type): boolean =>
    Boolean(t.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined));

  const hasDirectNullish = (t: ts.Type): boolean =>
    t.isUnion()
      ? !isOptionType(t) && t.types.some(isNullishFlag)
      : isNullishFlag(t);

  const hasNullishMember = (t: ts.Type): boolean => {
    if (hasDirectNullish(t)) return true;
    const awaited = checker.getAwaitedType(t);
    if (awaited && awaited !== t && hasDirectNullish(awaited)) {
      return true;
    }
    return false;
  };

  const isNodeInTsEscape = (targetNode: ts.Node): boolean => {
    if (tsEscapeRanges.length === 0) return false;
    const pos = targetNode.getStart(sf);
    return tsEscapeRanges.some((r) => pos >= r.start && pos < r.end);
  };

  const isEffectType = (type: ts.Type): boolean => {
    if (!type) return false;
    if (type.isUnion()) return type.types.some((t) => isEffectType(t));
    if (
      type.symbol?.name === "Effect" ||
      type.aliasSymbol?.name === "Effect"
    ) {
      return true;
    }
    if (type.getProperties().some((p) => p.name.includes("effect/Effect"))) {
      return true;
    }
    const str = checker.typeToString(type);
    return str.startsWith("Effect<") || str.includes("Effect.Effect<");
  };

  const reportUnhandledNullishReturn = (expr: ts.Expression): void => {
    let value = expr;
    while (ts.isParenthesizedExpression(value)) value = value.expression;
    // JSX syntax constructs an element even when a framework's broad
    // JSX.Element type also permits null or undefined children.
    if (
      ts.isJsxElement(value) ||
      ts.isJsxSelfClosingElement(value) ||
      ts.isJsxFragment(value)
    ) {
      return;
    }
    const retType = checker.getTypeAtLocation(expr);
    if (hasNullishMember(retType)) {
      addCustomDiag(
        expr,
        "UNHANDLED_NULLISH",
        `Return value has nullable/optional type '${checker.typeToString(retType)}' from JS/TS interop.`,
        "Raw 'null' and 'undefined' values cannot flow out of FunkScript returns; absence must be lifted to Option<T> at the interop edge.",
        `Wrap the returned value at the edge with 'fromNullishOr(...)' or 'fromNullishOrElse(..., fallback)' (or '<- js ...' for Promises).`,
      );
    }
  };

  const reportUnhandledNullishValue = (
    expr: ts.Node,
    type: ts.Type,
    contextDescription: string,
  ): void => {
    addCustomDiag(
      expr,
      "UNHANDLED_NULLISH",
      `${contextDescription} has nullable/optional type '${checker.typeToString(type)}' from JS/TS interop.`,
      "Raw 'null' and 'undefined' values cannot flow through FunkScript values; absence must be lifted to Option<T> at the interop edge.",
      `Wrap the value at the edge with 'fromNullishOr(...)' or 'fromNullishOrElse(..., fallback)' (or '<- js ...' for Promises).`,
    );
  };

  const checkBindingTarget = (
    bindingName: ts.BindingName,
    hasInitializer: boolean,
  ): void => {
    if (ts.isIdentifier(bindingName)) {
      if (unannotatedBindings.has(bindingName.text)) {
        const type = checker.getTypeAtLocation(bindingName);
        if (type.flags & ts.TypeFlags.Any) {
          addCustomDiag(
            bindingName,
            "ANY_BINDING",
            `Cannot infer untyped 'any' for binding '${bindingName.text}'. Values from untyped foreign JavaScript or TypeScript must be explicitly typed as 'Unknown' (e.g. '${bindingName.text}: Unknown = ...') or validated with a schema.`,
          );
        } else if (hasInitializer && hasNullishMember(type)) {
          addCustomDiag(
            bindingName,
            "UNHANDLED_NULLISH",
            `Binding '${bindingName.text}' has nullable/optional type '${checker.typeToString(type)}' from JS/TS interop.`,
            "Raw 'null' and 'undefined' values cannot flow into FunkScript bindings; absence must be lifted to Option<T> at the interop edge.",
            `Wrap the value at the edge with 'fromNullishOr(...)' or 'fromNullishOrElse(..., fallback)' (or '<- js ...' for Promises).`,
          );
        }
      }
      return;
    }
    if (
      ts.isObjectBindingPattern(bindingName) ||
      ts.isArrayBindingPattern(bindingName)
    ) {
      for (const elem of bindingName.elements) {
        if (ts.isBindingElement(elem)) {
          checkBindingTarget(elem.name, hasInitializer);
        }
      }
    }
  };

  const visit = (node: ts.Node): void => {
    if (
      ts.isFunctionDeclaration(node) &&
      node.name?.text &&
      SKIPPED_HELPERS.has(node.name.text)
    ) {
      return;
    }
    if (
      ts.isClassDeclaration(node) &&
      node.name?.text === "JsInteropError"
    ) {
      return;
    }

    if (ts.isCallExpression(node) && node.arguments.length >= 1) {
      const calleeText = node.expression.getText(sf);
      if (OPTION_WRAPPERS.has(calleeText)) {
        const argType = checker.getTypeAtLocation(node.arguments[0]);
        const isOptionValue = isOptionType(argType);
        const argTypeStr = checker.typeToString(argType);
        if (
          isOptionValue ||
          ((!argType.isUnion() || !argType.types.some(isNullishFlag)) &&
            (/^Option</.test(argTypeStr) ||
              /^Option\.Option</.test(argTypeStr)))
        ) {
          addCustomDiag(
            node,
            "REDUNDANT_OPTION_WRAP",
            `Value is already an '${argTypeStr}'; calling '${calleeText}' again double-wraps it into 'Option<Option<...>>'.`,
            "Wrapping an existing Option with fromNullishOr/fromNullishOrElse/Option.fromNullable/Option.fromUndefinedOr creates Option<Option<T>>, which breaks downstream Option.getOrElse and pattern matching.",
            "Use the Option value directly without calling the Option wrapper again.",
          );
        }
      } else if (
        (calleeText === "Option.some" || calleeText === "Effect.succeed") &&
        !isNodeInTsEscape(node) &&
        !hasExplicitTypeAnnotation(node) &&
        !node.typeArguments?.length
      ) {
        const argType = checker.getTypeAtLocation(node.arguments[0]);
        if (hasNullishMember(argType)) {
          reportUnhandledNullishValue(
            node.arguments[0],
            argType,
            `Argument to '${calleeText}'`,
          );
        }
      }
    }

    if (
      ts.isObjectLiteralExpression(node) &&
      !isNodeInTsEscape(node) &&
      !hasExplicitTypeAnnotation(node)
    ) {
      for (const prop of node.properties) {
        if (
          ts.isPropertyAssignment(prop) &&
          !isOptionBoundaryAdapter(prop.initializer, sf)
        ) {
          const valType = checker.getTypeAtLocation(prop.initializer);
          if (hasNullishMember(valType)) {
            reportUnhandledNullishValue(
              prop.initializer,
              valType,
              "Object property value",
            );
          }
        } else if (ts.isShorthandPropertyAssignment(prop)) {
          const valType = checker.getTypeAtLocation(prop.name);
          if (hasNullishMember(valType)) {
            reportUnhandledNullishValue(
              prop.name,
              valType,
              `Object property '${prop.name.text}'`,
            );
          }
        }
      }
    } else if (
      ts.isArrayLiteralExpression(node) &&
      !isNodeInTsEscape(node) &&
      !hasExplicitTypeAnnotation(node)
    ) {
      for (const elem of node.elements) {
        if (!ts.isSpreadElement(elem)) {
          const elemType = checker.getTypeAtLocation(elem);
          if (hasNullishMember(elemType)) {
            reportUnhandledNullishValue(elem, elemType, "Array element");
          }
        }
      }
    }

    if (ts.isReturnStatement(node) && node.expression) {
      let enc: ts.Node | undefined = node.parent;
      while (enc && !isFunctionLikeNode(enc)) {
        enc = enc.parent;
      }
      if (enc && ts.isFunctionExpression(enc) && enc.asteriskToken) {
        const parentCall = enc.parent;
        if (parentCall && ts.isCallExpression(parentCall)) {
          const calleeText = parentCall.expression.getText(sf);
          if (calleeText === "Effect.gen" || calleeText.endsWith(".gen")) {
            const retType = checker.getTypeAtLocation(node.expression);
            if (isEffectType(retType)) {
              addCustomDiag(
                node.expression,
                "NESTED_EFFECT",
                "Returning an Effect from inside an 'effect' block creates a nested 'Effect<Effect<...>>' that will not be executed. Use '<-' to bind and execute the effect (e.g. 'result <- <effect>; => result').",
                "An 'effect' block automatically wraps its final value in an Effect. Returning an Effect without binding it means the inner effect is returned as unexecuted data.",
                "Bind the effect with `<-` before returning it, or return a non-Effect value.",
              );
            }
          }
        }
      }
      const hasExplicitReturnType =
        Boolean(enc && isFunctionLikeNode(enc) && enc.type) ||
        Boolean(
          enc &&
            ts.isFunctionExpression(enc) &&
            enc.asteriskToken &&
            enc.parent &&
            ts.isCallExpression(enc.parent) &&
            enc.parent.parent &&
            isFunctionLikeNode(enc.parent.parent) &&
            enc.parent.parent.type,
        );
      if (enc && !hasExplicitReturnType && !isNodeInTsEscape(node)) {
        reportUnhandledNullishReturn(node.expression);
      }
    } else if (
      ts.isArrowFunction(node) &&
      !ts.isBlock(node.body) &&
      !node.type &&
      !(
        node.parent &&
        ts.isCallExpression(node.parent) &&
        ts.isIdentifier(node.parent.expression) &&
        node.parent.expression.text === "__funscriptJs"
      ) &&
      !isNodeInTsEscape(node.body)
    ) {
      reportUnhandledNullishReturn(node.body);
    } else if (
      ts.isYieldExpression(node) &&
      node.asteriskToken &&
      node.expression
    ) {
      const isJsInterop =
        ts.isCallExpression(node.expression) &&
        ts.isIdentifier(node.expression.expression) &&
        node.expression.expression.text === "__funscriptJs";

      if (!isJsInterop) {
        const type = checker.getTypeAtLocation(node.expression);
        if (type.flags & ts.TypeFlags.Any) {
          addCustomDiag(
            node.expression,
            "ANY_BIND",
            "Cannot bind untyped 'any' expression in effect block. External asynchronous calls must be explicitly lifted using the 'js' operator (e.g. '<- js <expr>') or validated with a schema.",
          );
        }
      }
    } else if (ts.isVariableDeclaration(node) && !node.type) {
      checkBindingTarget(node.name, Boolean(node.initializer));
    } else if (ts.isPropertyAccessExpression(node)) {
      if (memberAccesses.has(node.name.text)) {
        const targetType = checker.getTypeAtLocation(node.expression);
        if (
          targetType.flags & ts.TypeFlags.Any &&
          !ts.isPropertyAccessExpression(node.expression) &&
          !ts.isElementAccessExpression(node.expression)
        ) {
          addCustomDiag(
            node.name,
            "ANY_ACCESS",
            `Cannot access property '${node.name.text}' on untyped 'any' value. External values must be typed as 'Unknown' and validated with a schema before accessing properties.`,
          );
        }
      }
    } else if (ts.isElementAccessExpression(node)) {
      const targetType = checker.getTypeAtLocation(node.expression);
      if (
        targetType.flags & ts.TypeFlags.Any &&
        !ts.isPropertyAccessExpression(node.expression) &&
        !ts.isElementAccessExpression(node.expression)
      ) {
        addCustomDiag(
          node.argumentExpression,
          "ANY_ACCESS",
          "Cannot access index on untyped 'any' value. External values must be typed as 'Unknown' and validated with a schema.",
        );
      }
    } else if (ts.isCallExpression(node)) {
      const calleeType = checker.getTypeAtLocation(node.expression);
      if (
        calleeType.flags & ts.TypeFlags.Any &&
        !ts.isPropertyAccessExpression(node.expression) &&
        !ts.isElementAccessExpression(node.expression)
      ) {
        addCustomDiag(
          node.expression,
          "ANY_CALL",
          "Cannot call untyped 'any' value as a function. External functions must have typed signatures or be adapted with an explicit signature.",
        );
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(sf);
}
