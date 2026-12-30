import { jsInteropReference } from "./js-interop-nullability.js";
import { collectBindingNames } from "../ast/bindings.js";
import * as ts7 from "typescript71/ast";
import { TypeFlags, type Checker, type Type } from "typescript71/sync";
import { AUTHORING_RULES } from "./rules/authoring-report.js";
import type { RuleSeverity } from "./rule-settings.js";
import { walkAst } from "../ast/walk.js";

/** Recognize type-aware rules in generated Effect blocks using the native checker. */
export function checkTypeScript7EffectRules(
  file: ts7.SourceFile,
  checker: Checker,
  funkAst: unknown,
  report: (
    node: ts7.Node,
    code: string,
    message: string,
    explanation?: string,
    suggestedAction?: string,
    category?: "warning" | "error",
  ) => void,
  brandSeverity: RuleSeverity = "off",
): void {
  const isInteropReference = jsInteropReference(file, checker);
  const unannotatedBindings = new Set<string>();
  const memberAccesses = new Set<string>();
  const tsEscapeRanges: Array<{ start: number; end: number }> = [];
  let escapeSearchFrom = 0;
  walkAst(funkAst, (node) => {
    if (
      node.kind === "TsEscapeDeclaration" ||
      node.kind === "TsEscapeExpression"
    ) {
      if (typeof node.code === "string") {
        const index = file.text.indexOf(node.code, escapeSearchFrom);
        if (index >= 0) {
          tsEscapeRanges.push({ start: index, end: index + node.code.length });
          escapeSearchFrom = index + node.code.length;
        }
      }
      return false;
    }
    if (node.kind === "BindingDeclaration" && !node.typeAnnotation)
      for (const name of collectBindingNames(node.id))
        unannotatedBindings.add(name);
    if (
      node.kind === "MemberExpression" &&
      node.property &&
      typeof node.property === "object"
    ) {
      const property = node.property as { name?: unknown };
      if (typeof property.name === "string") memberAccesses.add(property.name);
    }
  });
  const isNodeInTsEscape = (node: ts7.Node) => {
    const position = node.getStart(file);
    return tsEscapeRanges.some(
      (range) => position >= range.start && position < range.end,
    );
  };
  const unwrapParentheses = (node: ts7.Node): ts7.Node => {
    let value = node;
    while (ts7.isParenthesizedExpression(value)) value = value.expression;
    return value;
  };
  const isBareUndefined = (node: ts7.Node): boolean => {
    const value = unwrapParentheses(node);
    return ts7.isIdentifier(value) && value.text === "undefined";
  };
  const isGeneratedMatchChain = (node: ts7.Node): boolean => {
    let value = unwrapParentheses(node);
    let sawMatchCall = false;
    while (
      ts7.isCallExpression(value) &&
      ts7.isPropertyAccessExpression(value.expression)
    ) {
      const method = value.expression.name.text;
      if (
        method !== "with" &&
        method !== "otherwise" &&
        method !== "exhaustive" &&
        method !== "when"
      )
        return false;
      sawMatchCall = true;
      value = unwrapParentheses(value.expression.expression);
    }
    return (
      sawMatchCall &&
      ts7.isCallExpression(value) &&
      ts7.isIdentifier(value.expression) &&
      value.expression.text === "match"
    );
  };
  const callbackReturnsIntentionalUnit = (node: ts7.Node): boolean => {
    const value = unwrapParentheses(node);
    if (!ts7.isArrowFunction(value) && !ts7.isFunctionExpression(value))
      return false;
    if (!ts7.isBlock(value.body)) return isIntentionalUnit(value.body);
    let found = false;
    const visitReturns = (child: ts7.Node): void => {
      if (found) return;
      if (
        ts7.isReturnStatement(child) &&
        child.expression &&
        isIntentionalUnit(child.expression)
      ) {
        found = true;
        return;
      }
      child.forEachChild(visitReturns);
    };
    value.body.forEachChild(visitReturns);
    return found;
  };
  const hasIntentionalUnitMatchArm = (node: ts7.Node): boolean => {
    let value = unwrapParentheses(node);
    while (
      ts7.isCallExpression(value) &&
      ts7.isPropertyAccessExpression(value.expression)
    ) {
      const method = value.expression.name.text;
      if (method === "with" || method === "otherwise") {
        if (
          value.arguments.some((argument) =>
            callbackReturnsIntentionalUnit(argument),
          )
        )
          return true;
      }
      value = unwrapParentheses(value.expression.expression);
    }
    return false;
  };
  function isIntentionalUnit(node: ts7.Node): boolean {
    const value = unwrapParentheses(node);
    if (isBareUndefined(value)) return true;
    return isGeneratedMatchChain(value) && hasIntentionalUnitMatchArm(value);
  }
  const isAny = (node: ts7.Node) =>
    Boolean(checker.getTypeAtLocation(node).flags & TypeFlags.Any);
  const isOptionType = (type: Type): boolean =>
    type.isUnionType()
      ? type.getTypes().length > 0 &&
        type
          .getTypes()
          .every((member) => Boolean(member.getProperty("~effect/Option")))
      : Boolean(type.getProperty("~effect/Option"));
  const isNullish = (type: Type) =>
    Boolean(type.flags & (TypeFlags.Null | TypeFlags.Undefined));
  const hasDirectNullish = (type: Type) =>
    type.isUnionType()
      ? !isOptionType(type) && type.getTypes().some(isNullish)
      : isNullish(type);
  const hasNullishMember = (type: Type) => {
    if (hasDirectNullish(type)) return true;
    const awaited = checker.getAwaitedType(type);
    return Boolean(
      awaited && awaited.id !== type.id && hasDirectNullish(awaited),
    );
  };
  const isEffectType = (type: Type): boolean => {
    if (type.isUnionType()) return type.getTypes().some(isEffectType);
    if (
      type.getSymbol()?.name === "Effect" ||
      type.getAliasSymbol()?.name === "Effect"
    )
      return true;
    if (
      type
        .getProperties()
        .some((property) => property.name.includes("effect/Effect"))
    )
      return true;
    const text = checker.typeToString(type);
    return text.startsWith("Effect<") || text.includes("Effect.Effect<");
  };
  const reportNullishReturn = (expression: ts7.Expression): void => {
    let value = expression;
    while (ts7.isParenthesizedExpression(value)) value = value.expression;
    if (
      ts7.isJsxElement(value) ||
      ts7.isJsxSelfClosingElement(value) ||
      ts7.isJsxFragment(value)
    )
      return;
    if (isIntentionalUnit(value) || isOptionBoundaryAdapter(value)) return;
    const type = checker.getTypeAtLocation(expression);
    if (hasNullishMember(type))
      report(
        expression,
        "UNHANDLED_NULLISH",
        `Return value has nullable/optional type '${checker.typeToString(type)}' from JS/TS interop.`,
        "Raw 'null' and 'undefined' values cannot flow out of FunkScript returns; absence must be lifted to Option<T> at the interop edge.",
        "Wrap the returned value at the edge with 'fromNullishOr(...)' or 'fromNullishOrElse(..., fallback)' (or '<- js ...' for Promises).",
      );
  };
  const reportNullishValue = (
    expression: ts7.Node,
    type: Type,
    context: string,
  ): void => {
    if (isIntentionalUnit(expression)) return;
    report(
      expression,
      "UNHANDLED_NULLISH",
      `${context} has nullable/optional type '${checker.typeToString(type)}' from JS/TS interop.`,
      "Raw 'null' and 'undefined' values cannot flow through FunkScript values; absence must be lifted to Option<T> at the interop edge.",
      "Wrap the value at the edge with 'fromNullishOr(...)' or 'fromNullishOrElse(..., fallback)' (or '<- js ...' for Promises).",
    );
  };
  const hasExplicitTypeAnnotation = (expression: ts7.Node): boolean => {
    let current = expression;
    while (current.parent) {
      const parent = current.parent;
      if (ts7.isParenthesizedExpression(parent)) {
        current = parent;
        continue;
      }
      if (
        (ts7.isVariableDeclaration(parent) ||
          ts7.isParameterDeclaration(parent) ||
          ts7.isPropertyDeclaration(parent)) &&
        parent.initializer === current &&
        parent.type
      )
        return true;
      if (
        ts7.isAsExpression(parent) ||
        ts7.isTypeAssertion(parent) ||
        ts7.isSatisfiesExpression(parent)
      )
        return true;
      break;
    }
    return false;
  };
  const isOptionBoundaryAdapter = (expression: ts7.Node): boolean => {
    const value = unwrapParentheses(expression);
    if (!ts7.isCallExpression(value)) return false;
    const callee = value.expression.getText(file);
    const adapter =
      callee === "pipe" ? value.arguments.at(-1)?.getText(file) : callee;
    return (
      adapter === "Option.getOrNull" || adapter === "Option.getOrUndefined"
    );
  };
  const isWireProperty = (expression: ts7.Expression): boolean => {
    const value = unwrapParentheses(expression);
    if (isOptionBoundaryAdapter(value)) return true;
    if (!ts7.isCallExpression(value)) return false;
    const declaration = checker
      .getResolvedSignature(value)
      ?.declaration?.resolve();
    return Boolean(
      declaration &&
      declaration.getSourceFile().fileName === file.fileName &&
      ts7.isArrowFunction(declaration) &&
      !ts7.isBlock(declaration.body) &&
      isOptionBoundaryAdapter(declaration.body),
    );
  };
  // A raw JSNullish match captures its input once. Resolve that reference
  // to the actual binding so a same-named local elsewhere is still checked.
  const matchedNullish = new Set<number>();
  if (file.text.includes("$jsNullish")) {
    const collect = (node: ts7.Node): void => {
      if (
        ts7.isVariableDeclaration(node) &&
        ts7.isIdentifier(node.name) &&
        node.name.text === "$jsNullish" &&
        node.initializer &&
        ts7.isIdentifier(node.initializer) &&
        !isNodeInTsEscape(node)
      ) {
        const symbol = checker.getSymbolAtLocation(node.initializer);
        if (symbol) matchedNullish.add(symbol.id);
      }
      node.forEachChild(collect);
    };
    collect(file);
  }
  const isMatched = (name: ts7.BindingName): boolean => {
    if (!matchedNullish.size || !ts7.isIdentifier(name)) return false;
    const symbol = checker.getSymbolAtLocation(name);
    return !!symbol && matchedNullish.has(symbol.id);
  };
  const checkBinding = (
    binding: ts7.BindingName,
    initializer: ts7.Expression | undefined,
  ): void => {
    if (ts7.isIdentifier(binding)) {
      if (unannotatedBindings.has(binding.text)) {
        const type = checker.getTypeAtLocation(binding);
        if (type.flags & TypeFlags.Any)
          report(
            binding,
            "ANY_BINDING",
            `Cannot infer untyped 'any' for binding '${binding.text}'. Values from untyped foreign JavaScript or TypeScript must be explicitly typed as 'Unknown' (e.g. '${binding.text}: Unknown = ...') or validated with a schema.`,
          );
        else if (
          initializer &&
          hasNullishMember(type) &&
          !isIntentionalUnit(initializer) &&
          !isMatched(binding)
        )
          report(
            binding,
            "UNHANDLED_NULLISH",
            `Binding '${binding.text}' has nullable/optional type '${checker.typeToString(type)}' from JS/TS interop.`,
            "Raw 'null' and 'undefined' values cannot flow into FunkScript bindings; absence must be lifted to Option<T> at the interop edge.",
            "Wrap the value at the edge with 'fromNullishOr(...)' or 'fromNullishOrElse(..., fallback)' (or '<- js ...' for Promises).",
          );
      }
      return;
    }
    if (
      ts7.isObjectBindingPattern(binding) ||
      ts7.isArrayBindingPattern(binding)
    )
      for (const element of binding.elements)
        if (ts7.isBindingElement(element) && element.name)
          checkBinding(element.name, initializer);
  };
  // Check the value before contextual typing erases its brand. Restrict this
  // to storage and return sites, since primitive operations consume brands routinely.
  const checkBrand = (value: ts7.Expression): void => {
    if (brandSeverity === "off" || isNodeInTsEscape(value)) return;
    const target = checker.getContextualType(value);
    if (
      !target ||
      !(
        target.flags &
        (TypeFlags.Number |
          TypeFlags.String |
          TypeFlags.BigInt |
          TypeFlags.Boolean)
      )
    )
      return;
    const actual = checker.getTypeAtLocation(value);
    if (
      !actual.isIntersectionType() ||
      !checker.getPropertyOfType(actual, "~effect/Brand") ||
      !checker.isTypeAssignableTo(actual, target)
    )
      return;
    const rule = AUTHORING_RULES.noBrandWidening;
    report(
      value,
      rule.code.slice(3),
      `Branded value '${checker.typeToString(actual)}' widens to '${checker.typeToString(target)}'.`,
      rule.explanation,
      rule.suggestedAction,
      brandSeverity,
    );
  };
  const visit = (node: ts7.Node): void => {
    if (
      ts7.isFunctionDeclaration(node) &&
      (node.name?.text === "fromNullishOrElse" ||
        node.name?.text === "fromNullishOr" ||
        node.name?.text === "optionTry")
    )
      return;
    if (ts7.isClassDeclaration(node) && node.name?.text === "JsInteropError")
      return;
    if (brandSeverity !== "off") {
      if (ts7.isVariableDeclaration(node) && node.type && node.initializer)
        checkBrand(node.initializer);
      else if (ts7.isPropertyAssignment(node)) checkBrand(node.initializer);
      else if (
        ts7.isArrowFunction(node) &&
        node.type &&
        !ts7.isBlock(node.body)
      )
        checkBrand(node.body);
    }
    if (ts7.isCallExpression(node) && node.arguments.length >= 1) {
      const callee = node.expression.getText(file);
      if (
        [
          "fromNullishOr",
          "fromNullishOrElse",
          "Option.fromNullable",
          "Option.fromNullishOr",
          "Option.fromUndefinedOr",
        ].includes(callee)
      ) {
        const firstArg = node.arguments[0];
        if (!firstArg) return;
        const type = checker.getTypeAtLocation(firstArg);
        const text = checker.typeToString(type);
        if (
          isOptionType(type) ||
          ((!type.isUnionType() || !type.getTypes().some(isNullish)) &&
            (/^Option</.test(text) || /^Option\.Option</.test(text)))
        )
          report(
            node,
            "REDUNDANT_OPTION_WRAP",
            `Value is already an '${text}'; calling '${callee}' again double-wraps it into 'Option<Option<...>>'.`,
            "Wrapping an existing Option with fromNullishOr/fromNullishOrElse/Option.fromNullable/Option.fromUndefinedOr creates Option<Option<T>>, which breaks downstream Option.getOrElse and pattern matching.",
            "Use the Option value directly without calling the Option wrapper again.",
          );
      } else if (
        (callee === "Option.some" || callee === "Effect.succeed") &&
        !isNodeInTsEscape(node) &&
        !hasExplicitTypeAnnotation(node) &&
        !node.typeArguments?.length
      ) {
        const firstArg = node.arguments[0];
        if (!firstArg) return;
        const type = checker.getTypeAtLocation(firstArg);
        const handled =
          callee === "Effect.succeed" &&
          ts7.isYieldExpression(node.parent) &&
          node.parent.asteriskToken &&
          ts7.isVariableDeclaration(node.parent.parent) &&
          isMatched(node.parent.parent.name);
        if (!handled && hasNullishMember(type))
          reportNullishValue(firstArg, type, `Argument to '${callee}'`);
      }
    }
    if (
      ts7.isObjectLiteralExpression(node) &&
      !isNodeInTsEscape(node) &&
      !hasExplicitTypeAnnotation(node)
    ) {
      for (const property of node.properties) {
        if (
          ts7.isPropertyAssignment(property) &&
          !isWireProperty(property.initializer)
        ) {
          const type = checker.getTypeAtLocation(property.initializer);
          if (hasNullishMember(type))
            reportNullishValue(
              property.initializer,
              type,
              "Object property value",
            );
        } else if (ts7.isShorthandPropertyAssignment(property)) {
          const type = checker.getTypeAtLocation(property.name);
          if (hasNullishMember(type))
            reportNullishValue(
              property.name,
              type,
              `Object property '${property.name.getText(file)}'`,
            );
        }
      }
    } else if (
      ts7.isArrayLiteralExpression(node) &&
      !isNodeInTsEscape(node) &&
      !hasExplicitTypeAnnotation(node)
    ) {
      for (const element of node.elements)
        if (!ts7.isSpreadElement(element)) {
          const type = checker.getTypeAtLocation(element);
          if (hasNullishMember(type))
            reportNullishValue(element, type, "Array element");
        }
    }
    if (ts7.isYieldExpression(node) && node.asteriskToken && node.expression) {
      const expression = node.expression;
      const isInterop =
        ts7.isCallExpression(expression) &&
        isInteropReference(expression.expression);
      if (
        !isInterop &&
        checker.getTypeAtLocation(expression).flags & TypeFlags.Any
      ) {
        report(
          expression,
          "ANY_BIND",
          "Cannot bind untyped 'any' expression in effect block. External asynchronous calls must be explicitly lifted using the 'js' operator (e.g. '<- js <expr>') or validated with a schema.",
        );
      }
    }
    if (ts7.isReturnStatement(node) && node.expression) {
      let enclosing: ts7.Node | undefined = node.parent;
      while (
        enclosing &&
        !ts7.isFunctionExpression(enclosing) &&
        !ts7.isArrowFunction(enclosing) &&
        !ts7.isFunctionDeclaration(enclosing) &&
        !ts7.isMethodDeclaration(enclosing) &&
        !ts7.isGetAccessorDeclaration(enclosing)
      )
        enclosing = enclosing.parent;
      if (
        enclosing &&
        ts7.isFunctionExpression(enclosing) &&
        enclosing.asteriskToken &&
        ts7.isCallExpression(enclosing.parent)
      ) {
        const callee = enclosing.parent.expression.getText(file);
        if (callee === "Effect.gen" || callee.endsWith(".gen")) {
          const type = checker.getTypeAtLocation(node.expression);
          if (isEffectType(type)) {
            report(
              node.expression,
              "NESTED_EFFECT",
              "Returning an Effect from inside an 'effect' block creates a nested 'Effect<Effect<...>>' that will not be executed. Use '<-' to bind and execute the effect (e.g. 'result <- <effect>; => result').",
              "An 'effect' block automatically wraps its final value in an Effect. Returning an Effect without binding it means the inner effect is returned as unexecuted data.",
              "Bind the effect with `<-` before returning it, or return a non-Effect value.",
            );
          }
        }
      }
      const explicitReturnType =
        Boolean(enclosing && "type" in enclosing && enclosing.type) ||
        Boolean(
          enclosing &&
          ts7.isFunctionExpression(enclosing) &&
          enclosing.asteriskToken &&
          ts7.isCallExpression(enclosing.parent) &&
          enclosing.parent.parent &&
          (ts7.isArrowFunction(enclosing.parent.parent) ||
            ts7.isFunctionExpression(enclosing.parent.parent) ||
            ts7.isFunctionDeclaration(enclosing.parent.parent) ||
            ts7.isMethodDeclaration(enclosing.parent.parent) ||
            ts7.isGetAccessorDeclaration(enclosing.parent.parent)) &&
          enclosing.parent.parent.type,
        );
      if (explicitReturnType) checkBrand(node.expression);
      if (enclosing && !explicitReturnType && !isNodeInTsEscape(node))
        reportNullishReturn(node.expression);
    } else if (
      ts7.isArrowFunction(node) &&
      !ts7.isBlock(node.body) &&
      !node.type &&
      !(
        node.parent &&
        ts7.isCallExpression(node.parent) &&
        isInteropReference(node.parent.expression)
      ) &&
      !isNodeInTsEscape(node.body)
    ) {
      reportNullishReturn(node.body);
    }
    if (ts7.isVariableDeclaration(node) && !node.type)
      checkBinding(node.name, node.initializer);
    else if (
      ts7.isPropertyAccessExpression(node) &&
      memberAccesses.has(node.name.text) &&
      !ts7.isPropertyAccessExpression(node.expression) &&
      !ts7.isElementAccessExpression(node.expression) &&
      isAny(node.expression)
    )
      report(
        node.name,
        "ANY_ACCESS",
        `Cannot access property '${node.name.text}' on untyped 'any' value. External values must be typed as 'Unknown' and validated with a schema before accessing properties.`,
      );
    else if (
      ts7.isElementAccessExpression(node) &&
      !ts7.isPropertyAccessExpression(node.expression) &&
      !ts7.isElementAccessExpression(node.expression) &&
      isAny(node.expression)
    )
      report(
        node.argumentExpression,
        "ANY_ACCESS",
        "Cannot access index on untyped 'any' value. External values must be typed as 'Unknown' and validated with a schema.",
      );
    else if (
      ts7.isCallExpression(node) &&
      !ts7.isPropertyAccessExpression(node.expression) &&
      !ts7.isElementAccessExpression(node.expression) &&
      isAny(node.expression)
    )
      report(
        node.expression,
        "ANY_CALL",
        "Cannot call untyped 'any' value as a function. External functions must have typed signatures or be adapted with an explicit signature.",
      );
    node.forEachChild((child) => {
      visit(child);
    });
  };
  visit(file);
}
