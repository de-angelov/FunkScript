import type {
  BindingTarget,
  Expression,
  FunctionBody,
  Span,
} from "../ast/types.js";
import { walkAst } from "../ast/walk.js";
import { ParseError } from "./errors.js";

/** Only a direct call whose result is returned unchanged can become a loop back edge. */
export function checkTailrec(id: BindingTarget, init: Expression): void {
  function fail(reason: string, span: Span): never {
    throw new ParseError("Invalid tailrec declaration: " + reason, span);
  }
  if (id.kind !== "Identifier" || init.kind !== "FunctionExpression")
    return fail("Expected a named function.", id.span);
  const name = id.name;
  const arity = init.params.length;
  for (const p of init.params) {
    if (p.name.kind !== "Identifier" || p.isRest || p.defaultValue)
      fail("Use simple parameters without defaults or rest arguments.", p.span);
  }
  if (init.returnType?.kind === "EffectTypeNode")
    fail("Use a synchronous function for tailrec.", init.returnType.span);

  // Discover tail positions first. A separate walk checks all other references,
  // including calls in guards, arguments, nested callbacks and aliases.
  const allowed = new Set<Expression>();
  function visit(body: FunctionBody): void {
    if (body.kind === "BlockStatement") {
      for (const s of body.statements) {
        if (s.kind === "ReturnStatement") visit(s.argument);
        if (s.kind === "WhenStatement" && s.isEarlyReturn) visit(s.consequent);
      }
      if (body.finalExpression) visit(body.finalExpression);
    } else if (
      body.kind === "MatchExpression" &&
      !body.isCatch &&
      !body.isPipeline
    ) {
      const before = allowed.size;
      for (const arm of body.arms) visit(arm.body);
      body.tailrecPosition = allowed.size === before ? "base" : "recursive";
    } else if (
      body.kind === "CallExpression" &&
      body.callee.kind === "Identifier" &&
      body.callee.name === name
    ) {
      if (
        body.args.length !== arity ||
        body.args.some((a) => a.kind === "SpreadElement")
      )
        fail(
          `Expected exactly ${arity} arguments in the recursive call to '${name}'.`,
          body.span,
        );
      allowed.add(body.callee);
      body.isTailCall = true;
    }
  }
  visit(init.body);
  walkAst(init, (node, parent, key) => {
    if (
      node.kind === "EffectBlockExpression" ||
      node.kind === "EffectTypeNode" ||
      node.kind === "ParBlockExpression" ||
      node.kind === "JsExpression" ||
      node.kind === "TsEscapeExpression" ||
      (node.kind === "UpperIdentifier" && node.name === "Effect")
    )
      fail(
        "Effects and foreign code cannot be verified in a tailrec function.",
        node.span,
      );
    if (node.kind !== "Identifier" || node.name !== name || allowed.has(node))
      return;
    if (
      (parent?.kind === "MemberExpression" && key === "property") ||
      (parent?.kind === "FieldEntry" && key === "key")
    )
      return;
    fail(
      `'${name}' must be called directly in tail position. Return the call unchanged, with no pending work or shadowing.`,
      node.span,
    );
  });
  if (!allowed.size) fail(`'${name}' has no direct recursive call.`, id.span);
  init.isTailrec = true;
}
