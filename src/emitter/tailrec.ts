import type {
  CallExpression,
  FunctionBody,
  FunctionExpression,
} from "../ast/types.js";
import type { Emitter } from "./emitter.js";
import { indentContinuation } from "./indent.js";

function indent(code: string): string {
  return "  " + indentContinuation(code, 2);
}

export function tailArguments(
  ctx: Pick<Emitter, "emitExpression">,
  call: CallExpression,
): string {
  return `[${call.args.map((arg) => ctx.emitExpression(arg)).join(", ")}]`;
}

/** Lower checked tail positions directly. Pattern callbacks return a private
 * step object because a continue cannot cross a JavaScript function boundary. */
export function emitTailLoop(
  ctx: Pick<
    Emitter,
    | "emitExpression"
    | "emitBindingTarget"
    | "emitStatement"
    | "emitFunctionBody"
  >,
  fn: FunctionExpression,
): string {
  const names = fn.params.map((p) => ctx.emitBindingTarget(p.name));
  const slots = names.map((_, i) => `$tail${i}`);
  const initial = names
    .map((n, i) => `let ${slots[i]}: $TailArgs[${i}] = ${n};`)
    .join("\n");
  const snapshots = names
    .map((n, i) => `const ${n}: $TailArgs[${i}] = ${slots[i]};`)
    .join("\n");
  const types = `[${names.map((n) => "typeof " + n).join(", ")}]`;
  let usesPattern = false;
  function emit(body: FunctionBody): string {
    if (body.kind === "BlockStatement") {
      const lines = body.statements.map((s) => {
        if (s.kind === "ReturnStatement") return emit(s.argument);
        if (s.kind === "WhenStatement" && s.isEarlyReturn)
          return `if (${ctx.emitExpression(s.condition)}) {\n${indent(emit(s.consequent))}\n}`;
        return ctx.emitStatement(s);
      });
      if (body.finalExpression) lines.push(emit(body.finalExpression));
      else if (body.statements.at(-1)?.kind !== "ReturnStatement")
        lines.push("return;");
      return lines.join("\n");
    }
    if (body.kind === "CallExpression" && body.isTailCall) {
      // Evaluate all arguments against the old bindings, in source order.
      // Temporary scalars keep the common path free of per-step allocations.
      const values = body.args.map(
        (arg, i) =>
          `const $next${i}: $TailArgs[${i}] = ${ctx.emitExpression(arg)};`,
      );
      const updates = slots.map((slot, i) => `${slot} = $next${i};`);
      return [...values, ...updates, "continue;"].join("\n");
    }
    if (body.kind === "MatchExpression" && !body.isCatch && !body.isPipeline) {
      if (!body.scrutinee) {
        const lines: string[] = [];
        for (const arm of body.arms) {
          const pat = arm.pattern;
          const condition =
            pat.kind === "LiteralPattern" &&
            pat.literal.kind === "BooleanLiteral"
              ? pat.literal.rawExpr
              : undefined;
          if (!condition) {
            lines.push(`{\n${indent(emit(arm.body))}\n}`);
            return lines.join("\n");
          }
          lines.push(
            `if (${ctx.emitExpression(condition)}) {\n${indent(emit(arm.body))}\n}`,
          );
        }
        lines.push('throw new Error("Non-exhaustive match");');
        return lines.join("\n");
      }
      if (body.tailrecPosition === "base")
        return ctx.emitFunctionBody(body).trimStart();
      usesPattern = true;
      return `const $tailResult = ${ctx.emitExpression(body)};
if ($tailResult instanceof $TailNext) {
  [${slots.join(", ")}] = $tailResult.args;
  continue;
}
return $tailResult;`;
    }
    return ctx.emitFunctionBody(body).trimStart();
  }

  const body = emit(fn.body);
  const marker = usesPattern
    ? "class $TailNext { readonly args: $TailArgs; constructor(args: $TailArgs) { this.args = args; } }\n"
    : "";
  // Fresh lexical bindings preserve values captured by escaping closures.
  return indent(`type $TailArgs = ${types};
${marker}${initial}
while (true) {
${indent(snapshots)}
${indent(body)}
}`);
}
