import { walkAst } from "../ast/walk.js";
import type { Program } from "../ast/types.js";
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
  bindings?: ReadonlySet<string>,
): string {
  let name = base;
  let suffix = 0;
  while (bindings?.has(name) || body.some((text) => text.includes(name)))
    name = base + ++suffix;
  return name;
}

// Source-map emission visits individual declarations with the same module context.
const moduleNames = new WeakMap<Program, ReadonlySet<string>>();
export function sourceNames(program: Program | undefined): ReadonlySet<string> {
  if (!program) return new Set();
  const cached = moduleNames.get(program);
  if (cached) return cached;
  const names = new Set<string>();
  walkAst(program, (node) => {
    if (node.kind === "Identifier" || node.kind === "UpperIdentifier")
      names.add(node.name);
    if ("code" in node)
      for (const match of node.code.matchAll(
        /[$_\p{ID_Start}][$\p{ID_Continue}]*/gu,
      ))
        names.add(match[0]);
  });
  moduleNames.set(program, names);
  return names;
}
