import { temporaryNames } from "./local-bindings.js";
import { EFFECT_BUILTIN_MODULES } from "../effect-modules.js";
import type {
  AssignmentStatement,
  BindingDeclaration,
  BindingTarget,
  BlockStatement,
  EffectBlockExpression,
  Expression,
  FunctionBody,
  Identifier,
  IndexExpression,
  JsExpression,
  MemberExpression,
  MutBlockExpression,
  ParBlockExpression,
  Pattern,
  Statement,
  WhenStatement,
} from "../ast/types.js";
import { isNarrowableLiteral } from "./emitter-helpers.js";
import { indentContinuation } from "./indent.js";

function getAssignmentRootName(
  target: AssignmentStatement["target"],
): string | undefined {
  if (target.kind === "Identifier") return target.name;
  if (target.kind === "DotPathExpression") return target.path[0]?.name;
  let current: Expression = target.object;
  while (
    current.kind === "MemberExpression" ||
    current.kind === "IndexExpression"
  ) {
    current = current.object;
  }
  return current.kind === "Identifier" ? current.name : undefined;
}

export interface StatementEmitterContext {
  emitExpression(expr: Expression): string;
  emitEffectBlockExpression(expr: EffectBlockExpression): string;
  emitParBlockExpression(expr: ParBlockExpression): string;
  trackEffectBinding(target: BindingTarget, effect: Expression): void;
  emitFunctionBody(
    body: FunctionBody,
    preserveReturnLiterals?: boolean,
  ): string;
  emitBindingDeclaration(decl: BindingDeclaration): string;
  emitBindingTarget(target: BindingTarget | Pattern): string;
  collectBindingNames(target: BindingTarget | Pattern): string[];
  emitJsExpression(expr: JsExpression): string;
  emitMemberProperty(expr: MemberExpression): string;
  activeDraftParams: Set<string>;
  requireMutativeCastDraft(): string;
  isPrimitive(expr: Expression): boolean;
  markEffectScopes?: boolean | undefined;
  elidedEffectScopeOffsets?: ReadonlySet<number> | undefined;
  disableEffectScopeElision?: boolean | undefined;
  optimize?: boolean | undefined;
  isEffectModuleBinding(name: string, siteOffset?: number): boolean;
  isImportedNamespace(name: string, siteOffset?: number): boolean;
  isUserBinding(name: string, siteOffset?: number): boolean;
  freshName(name: string): string;
  requireEffect(siteOffset?: number): string;
  addEffectImport(name: string): void;
}

export function emitArrowExpression(
  ctx: StatementEmitterContext,
  expr: Expression,
): string {
  const emitted = ctx.emitExpression(expr);
  return expr.kind === "RecordExpression" ? `(${emitted})` : emitted;
}

export function emitIndexTarget(
  ctx: StatementEmitterContext,
  expr: IndexExpression,
): string {
  return `${ctx.emitExpression(expr.object)}[${ctx.emitExpression(expr.index)}]`;
}

export function emitStatement(
  ctx: StatementEmitterContext,
  stmt: Statement,
  preserveReturnLiterals = false,
): string {
  if (stmt.kind === "BindingDeclaration") {
    return ctx.emitBindingDeclaration(stmt);
  }
  if (stmt.kind === "AssignmentStatement") {
    const target =
      stmt.target.kind === "Identifier"
        ? stmt.target.name
        : stmt.target.kind === "IndexExpression"
          ? emitIndexTarget(ctx, stmt.target)
          : stmt.target.path.map((p) => p.name).join(".");
    const rootName = getAssignmentRootName(stmt.target);
    const isDraftMutation =
      stmt.target.kind !== "Identifier" &&
      rootName !== undefined &&
      ctx.activeDraftParams.has(rootName);
    const valueCode = ctx.emitExpression(stmt.value);
    const rhs =
      isDraftMutation && !ctx.isPrimitive(stmt.value)
        ? `${ctx.requireMutativeCastDraft()}(${valueCode})`
        : valueCode;
    return `${target} = ${rhs};`;
  }
  if (stmt.kind === "ReturnStatement") {
    if (
      (stmt.argument.kind === "Identifier" ||
        stmt.argument.kind === "UpperIdentifier") &&
      stmt.argument.name === "Void"
    ) {
      return "return;";
    }
    const arg = ctx.emitExpression(stmt.argument);
    if (preserveReturnLiterals && isNarrowableLiteral(stmt.argument)) {
      return `return ${arg} as const;`;
    }
    if (
      stmt.argument.kind === "BinaryExpression" ||
      (arg.startsWith("(") && arg.endsWith(")"))
    ) {
      return `return ${arg};`;
    }
    return `return (${arg});`;
  }
  if (stmt.kind === "WhenStatement") {
    return emitWhenStatement(ctx, stmt, false, preserveReturnLiterals);
  }
  return `${ctx.emitExpression(stmt.expression)};`;
}

export function emitWhenStatement(
  ctx: StatementEmitterContext,
  stmt: WhenStatement,
  insideEffect = false,
  preserveReturnLiterals = false,
): string {
  const cond = ctx.emitExpression(stmt.condition);
  if (stmt.isEarlyReturn) {
    const consequence = stmt.consequent as Expression;
    if (
      insideEffect &&
      consequence.kind === "CallExpression" &&
      consequence.callee.kind === "MemberExpression" &&
      consequence.callee.object.kind === "UpperIdentifier" &&
      consequence.callee.object.name === "Effect" &&
      consequence.callee.property.name === "fail"
    ) {
      return `if (${cond}) return yield* ${emitEffectCall(ctx, consequence)};`;
    }
    const emitted = ctx.emitExpression(consequence);
    const rhs =
      !insideEffect &&
      preserveReturnLiterals &&
      isNarrowableLiteral(consequence)
        ? `${emitted} as const`
        : emitted;
    return `if (${cond}) return ${rhs};`;
  }
  const body = stmt.consequent as BlockStatement;
  const stmts = body.statements
    .map((s) => "  " + emitStatement(ctx, s, preserveReturnLiterals))
    .join("\n");
  const ret =
    body.finalExpression &&
    (body.finalExpression.kind !== "Identifier" ||
      body.finalExpression.name !== "_error")
      ? `  ${ctx.emitExpression(body.finalExpression)};`
      : "";
  const allStmts = [stmts, ret].filter(Boolean).join("\n");
  return `if (${cond}) {\n${allStmts}\n}`;
}

export function emitEffectCall(
  ctx: StatementEmitterContext,
  effectExpr: Expression,
): string {
  if (effectExpr.kind === "JsExpression") {
    return ctx.emitJsExpression(effectExpr);
  }
  if (effectExpr.kind === "ParBlockExpression") {
    return ctx.emitParBlockExpression(effectExpr);
  }
  if (effectExpr.kind === "EffectBlockExpression") {
    return ctx.emitEffectBlockExpression(effectExpr);
  }
  // Check if this is a direct service call: Service.method(args)
  if (
    effectExpr.kind === "CallExpression" &&
    effectExpr.callee.kind === "MemberExpression"
  ) {
    const obj = effectExpr.callee.object;
    if (obj.kind === "UpperIdentifier") {
      if (
        (EFFECT_BUILTIN_MODULES.has(obj.name) &&
          !ctx.isUserBinding(obj.name, obj.span.start.offset)) ||
        ctx.isEffectModuleBinding(obj.name, obj.span.start.offset) ||
        ctx.isImportedNamespace(obj.name, obj.span.start.offset) ||
        obj.name === "Promise" ||
        effectExpr.callee.property.name === "use" ||
        effectExpr.callee.property.name === "useSync" ||
        effectExpr.callee.property.name === "of" ||
        effectExpr.callee.property.name === "context" ||
        effectExpr.callee.property.name === "asEffect" ||
        effectExpr.callee.property.name === "pipe"
      ) {
        if (
          EFFECT_BUILTIN_MODULES.has(obj.name) &&
          !ctx.isUserBinding(obj.name, obj.span.start.offset)
        ) {
          ctx.addEffectImport(obj.name);
        }
        return `${obj.name}.${ctx.emitMemberProperty(effectExpr.callee)}(${effectExpr.args.map((a) => ctx.emitExpression(a)).join(", ")})`;
      }
      // Direct Service Call: Service.method(...) => (yield* Service).method(...)
      return `(yield* ${obj.name}).${effectExpr.callee.property.name}(${effectExpr.args.map((a) => ctx.emitExpression(a)).join(", ")})`;
    }
  }
  return ctx.emitExpression(effectExpr);
}

export function emitEffectBlockExpression(
  ctx: StatementEmitterContext,
  expr: EffectBlockExpression,
): string {
  const effect = ctx.requireEffect(expr.span.start.offset);
  const statements = expr.body
    .map((s) => {
      if (s.kind === "EffectBindStatement") {
        const value = emitEffectCall(ctx, s.effect);
        ctx.trackEffectBinding(s.id, s.effect);
        return `  const ${ctx.emitBindingTarget(s.id)} = yield* ${indentContinuation(value, 2)};`;
      }
      if (s.kind === "EffectDiscardStatement") {
        return `  yield* ${indentContinuation(emitEffectCall(ctx, s.effect), 2)};`;
      }
      if (s.kind === "BindingDeclaration") {
        return indentContinuation(`  ${ctx.emitBindingDeclaration(s)}`, 2);
      }
      if (s.kind === "AssignmentStatement") {
        const target =
          s.target.kind === "Identifier"
            ? s.target.name
            : s.target.kind === "IndexExpression"
              ? emitIndexTarget(ctx, s.target)
              : s.target.path.map((p) => p.name).join(".");
        return `  ${target} = ${indentContinuation(ctx.emitExpression(s.value), 2)};`;
      }
      if (s.kind === "WhenStatement") {
        return indentContinuation(`  ${emitWhenStatement(ctx, s, true)}`, 2);
      }
      return "";
    })
    .join("\n");

  const isUnit =
    (expr.finalExpression.kind === "Identifier" ||
      expr.finalExpression.kind === "UpperIdentifier") &&
    expr.finalExpression.name === "Void";
  const ret = isUnit
    ? `  return;`
    : `  return ${indentContinuation(ctx.emitExpression(expr.finalExpression), 2)};`;
  const gen = `${effect}.gen(function* () {\n${statements}\n${ret}\n})`;
  const canElideScope =
    expr.unscoped ||
    (ctx.optimize !== false &&
      !ctx.disableEffectScopeElision &&
      ctx.elidedEffectScopeOffsets?.has(expr.span.start.offset) === true);
  if (canElideScope) {
    return gen;
  }
  if (ctx.markEffectScopes) {
    return `${effect}.scoped(/*@fs-scope:${expr.span.start.offset}*/${gen})`;
  }
  return `${effect}.scoped(${gen})`;
}

export function emitParBlockExpression(
  ctx: StatementEmitterContext,
  expr: ParBlockExpression,
): string {
  const effect = ctx.requireEffect(expr.span.start.offset);
  const locals = expr.body.filter((s) => s.kind === "BindingDeclaration");
  if (!locals.length) return emitParallelTasks(ctx, expr, effect);
  // Evaluate local values once per run, in a scope shared by tasks and the result.
  const declarations = locals.map((s) => ctx.emitBindingDeclaration(s));
  const result = emitParallelTasks(ctx, expr, effect);
  const body = [...declarations, `return ${result};`].join("\n");
  return `${effect}.suspend(() => {\n  ${indentContinuation(body, 2)}\n})`;
}

function emitParallelTasks(
  ctx: StatementEmitterContext,
  expr: ParBlockExpression,
  effect: string,
): string {
  const entries: string[] = [];
  const boundNames: string[] = [];
  const bindings: Array<{
    resultKey: string;
    target: BindingTarget | Pattern;
  }> = [];
  const usedNames = new Set<string>();
  for (const statement of expr.body) {
    if (statement.kind === "EffectBindStatement")
      for (const name of ctx.collectBindingNames(statement.id))
        usedNames.add(name);
  }
  const syntheticKey = temporaryNames("__funkscriptPar", usedNames, {
    numbered: true,
  });
  let needsUnpacking = false;

  for (const s of expr.body) {
    if (s.kind === "EffectBindStatement") {
      // Keep __proto__ out of the task dictionary and restore the binding after Effect.all.
      const directKey = s.id.kind === "Identifier" && s.id.name !== "__proto__";
      needsUnpacking ||= !directKey;
      const key = directKey ? (s.id as Identifier).name : syntheticKey();
      const effectVal = emitEffectCall(ctx, s.effect);
      entries.push(
        `      ${directKey ? key : JSON.stringify(key)}: ${effectVal}`,
      );
      bindings.push({ resultKey: key, target: s.id });
      if (directKey) boundNames.push(key);
    } else if (s.kind === "EffectDiscardStatement") {
      const effectVal = emitEffectCall(ctx, s.effect);
      entries.push(`      ${JSON.stringify(syntheticKey())}: ${effectVal}`);
    }
  }

  const concurrencyArg = expr.concurrency
    ? ctx.emitExpression(expr.concurrency)
    : `"unbounded"`;
  const dict = `{\n${entries.join(",\n")}\n    }`;
  const allCall = `${effect}.all(${dict}, { concurrency: ${concurrencyArg} })`;

  const isExactShorthand =
    entries.length === boundNames.length &&
    (!expr.hasExplicitReturn ||
      (expr.finalExpression.kind === "RecordExpression" &&
        expr.finalExpression.entries.length === boundNames.length &&
        expr.finalExpression.entries.every((e, i) => {
          if (e.kind === "ShorthandEntry") {
            return e.key.name === boundNames[i];
          }
          if (e.kind === "FieldEntry") {
            return (
              e.key.name === boundNames[i] &&
              e.value.kind === "Identifier" &&
              e.value.name === boundNames[i]
            );
          }
          return false;
        })));

  if (isExactShorthand) {
    return allCall;
  }

  const emittedReturn = ctx.emitExpression(expr.finalExpression);
  const retExpr =
    expr.finalExpression.kind === "RecordExpression"
      ? `(${emittedReturn})`
      : emittedReturn;
  if (needsUnpacking) {
    const resultName = ctx.freshName("__funkscriptParResult");
    const declarations = bindings
      .map(
        ({ resultKey, target }) =>
          `  const ${ctx.emitBindingTarget(target)} = ${resultName}[${JSON.stringify(resultKey)}];`,
      )
      .join("\n");
    return `${effect}.map(${allCall}, (${resultName}) => {\n${declarations}\n  return ${retExpr};\n})`;
  }
  return `${effect}.map(${allCall}, ({ ${boundNames.join(", ")} }) => ${retExpr})`;
}

export function emitMutativeRecipe(
  ctx: StatementEmitterContext,
  expr: MutBlockExpression,
): string {
  ctx.activeDraftParams.add(expr.draftParam.name);
  try {
    const recipeBody =
      expr.body.kind === "BlockStatement" &&
      expr.body.finalExpression?.kind === "Identifier" &&
      expr.body.finalExpression.name === expr.draftParam.name
        ? ctx.emitFunctionBody({ ...expr.body, finalExpression: undefined })
        : ctx.emitFunctionBody(expr.body);
    return `(${expr.draftParam.name}) => {\n${recipeBody}\n}`;
  } finally {
    ctx.activeDraftParams.delete(expr.draftParam.name);
  }
}
