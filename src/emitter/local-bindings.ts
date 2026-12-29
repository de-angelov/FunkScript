import type { Expression, Statement, EffectStatement } from "../ast/types.js";

export function collectLocalBindings(
  statements: readonly (Statement | EffectStatement)[],
): Map<string, { init: Expression; isMut: boolean }> {
  const bindings = new Map<string, { init: Expression; isMut: boolean }>();
  for (const statement of statements) {
    if (statement.kind === "BindingDeclaration" && "name" in statement.id) {
      bindings.set(statement.id.name, statement);
    }
    if (
      statement.kind === "EffectBindStatement" &&
      statement.id.kind === "Identifier" &&
      statement.effect.kind === "CallExpression"
    ) {
      const { callee, args } = statement.effect;
      if (
        callee.kind === "MemberExpression" &&
        callee.object.kind === "UpperIdentifier" &&
        callee.object.name === "Effect"
      ) {
        let value: Expression | undefined;
        if (callee.property.name === "succeed") value = args[0];
        if (
          callee.property.name === "sync" &&
          args[0]?.kind === "FunctionExpression" &&
          args[0].params.length === 0
        ) {
          value =
            args[0].body.kind === "BlockStatement"
              ? args[0].body.finalExpression
              : args[0].body;
        }
        if (value)
          bindings.set(statement.id.name, { init: value, isMut: false });
      }
    }
  }
  return bindings;
}

/** Generated callback parameters must leave outer references and local declarations visible. */
export function callbackParameter(
  base: string,
  body: readonly string[],
  bindings: readonly string[] = [],
): string {
  let name = base;
  let suffix = 0;
  while (bindings.includes(name) || body.some((text) => text.includes(name)))
    name = base + ++suffix;
  return name;
}
