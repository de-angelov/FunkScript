import type {
  BindingTarget,
  Expression,
  FunctionBody,
  Identifier,
  Pattern,
  RecordExpression,
  ServiceDeclaration,
  TypeNode,
  UpperIdentifier,
} from "../ast/types.js";
import type { EmitContext } from "./context.js";
import type { EmitterOptions } from "./emitter-options.js";
import { indentContinuation } from "./indent.js";
import { emitRecordExpression } from "./records.js";

export interface EmitterHelperHost {
  readonly options: EmitterOptions;
  readonly emitCtx: EmitContext;
  readonly serviceParameterTypes: WeakMap<object, TypeNode>;
  withEmitContext<T>(patch: Partial<EmitContext>, fn: () => T): T;
  emitExpression(expr: Expression): string;
  emitInTryContext(expr: Expression): string;
  emitStatement(stmt: import("../ast/types.js").Statement): string;
  emitIdentifier(identifier: Identifier | UpperIdentifier): string;
  freshName(name: string): string;
  generatedReference(name: string, siteOffset?: number): string;
  requireMutative(): string;
  addEffectImport(name: string): void;
  requireOptionalProperty(): void;
  markDebugConsole(logger: string): void;
}

export function emitBindingTargetCode(
  emitIdentifier: (id: Identifier | UpperIdentifier) => string,
  target: BindingTarget | Pattern,
): string {
  if (target.kind === "Identifier" || target.kind === "UpperIdentifier") {
    return emitIdentifier(target);
  }
  if (target.kind === "VariablePattern") {
    return emitIdentifier(target.name);
  }
  if (target.kind === "WildcardPattern" || target.kind === "LiteralPattern") {
    return "";
  }
  if (target.kind === "RestPattern") {
    const arg = emitBindingTargetCode(emitIdentifier, target.argument);
    return arg ? `...${arg}` : "";
  }
  if (target.kind === "RecordPattern") {
    const fields = target.fields.map((f) => {
      if (f.isRest) return `...${emitIdentifier(f.key)}`;
      if (
        !f.pattern ||
        (f.pattern.kind === "VariablePattern" &&
          f.pattern.name.name === f.key.name)
      ) {
        return emitIdentifier(f.key);
      }
      return `${emitIdentifier(f.key)}: ${emitBindingTargetCode(emitIdentifier, f.pattern)}`;
    });
    return `{ ${fields.join(", ")} }`;
  }
  if (target.kind === "ArrayPattern") {
    const elements = target.elements.map((el) =>
      emitBindingTargetCode(emitIdentifier, el),
    );
    while (elements.length > 0 && elements[elements.length - 1] === "") {
      elements.pop();
    }
    return `[${elements.join(", ")}]`;
  }
  return "_";
}

export function emitFunctionBodyCode(
  host: EmitterHelperHost,
  body: FunctionBody,
): string {
  const indentReturned = (expr: Expression) =>
    indentContinuation(host.emitExpression(expr), 2);
  if (body.kind === "BlockStatement") {
    const stmts = body.statements
      .map((s) => indentContinuation(`  ${host.emitStatement(s)}`, 2))
      .join("\n");
    const isUnit =
      body.finalExpression &&
      (body.finalExpression.kind === "Identifier" ||
        body.finalExpression.kind === "UpperIdentifier") &&
      body.finalExpression.name === "Void";
    const ret = isUnit
      ? "  return;"
      : body.finalExpression
        ? `  return ${indentReturned(body.finalExpression)};`
        : "";
    if (stmts && ret) return `${stmts}\n${ret}`;
    if (stmts) return stmts;
    if (ret) return ret;
    return "";
  }
  const isUnit =
    (body.kind === "Identifier" || body.kind === "UpperIdentifier") &&
    body.name === "Void";
  return isUnit ? "  return;" : `  return ${indentReturned(body)};`;
}

export function emitDbgCode(
  host: EmitterHelperHost,
  args?: Expression[],
  isPipeline = false,
  siteOffset?: number,
): string {
  const logger = host.generatedReference("console", siteOffset);
  if (logger !== "console") host.markDebugConsole(logger);
  if (!args?.length) {
    const param = isPipeline ? "__v" : "__v: any";
    return `((${param}) => { ${logger}.log(__v); return __v; })`;
  }
  const firstArg = args[0]!;
  const label =
    isPipeline || args.length > 1 ? host.emitExpression(firstArg) : undefined;
  const param = label === undefined ? "__v" : host.freshName("__v");
  const logged = label === undefined ? param : `${label}, ${param}`;
  const tap = `((${param}) => { ${logger}.log(${logged}); return ${param}; })`;
  if (isPipeline) return tap;
  const valueExpr = args.length === 1 ? firstArg : args[1]!;
  return `${tap}(${host.emitExpression(valueExpr)})`;
}

// Match lowering needs the contextual type before TypeScript sees the
// layer. Key by the parameter node so nested callbacks keep their own scope.
export function trackServiceParametersCode(
  serviceParameterTypes: WeakMap<object, TypeNode>,
  service: ServiceDeclaration,
  record: RecordExpression,
): void {
  for (const entry of record.entries) {
    if (
      entry.kind !== "FieldEntry" ||
      entry.value.kind !== "FunctionExpression"
    ) {
      continue;
    }
    const member = service.members.find((m) => m.name.name === entry.key.name);
    if (!member) continue;
    entry.value.params.forEach((param, index) => {
      if (
        param.typeAnnotation ||
        param.isRest ||
        (param.name.kind !== "Identifier" &&
          param.name.kind !== "RecordPattern")
      ) {
        return;
      }
      const expected = member.typeAnnotation.params[index];
      if (expected?.typeAnnotation && !expected.isRest) {
        serviceParameterTypes.set(param, expected.typeAnnotation);
      }
    });
  }
}

export function emitRecordExpressionWithHost(
  host: EmitterHelperHost,
  expr: RecordExpression,
): string {
  return emitRecordExpression(
    {
      pendingTryRecord: Boolean(host.emitCtx.pendingTryRecord),
      contextualRecord: Boolean(host.emitCtx.contextualRecord),
      markCallArguments: host.options.markCallArguments,
      forwardNullProperties: host.options.forwardNullProperties,
      forwardOptionalProperties: host.options.forwardOptionalProperties,
      withClearPendingTryRecord: (fn) =>
        host.withEmitContext({ pendingTryRecord: false }, fn),
      requireMutative: () => host.requireMutative(),
      emitExpression: (expression) => host.emitExpression(expression),
      emitInTryContext: (expression) => host.emitInTryContext(expression),
      emitIdentifier: (identifier) => host.emitIdentifier(identifier),
      freshName: (base) => host.freshName(base),
      addEffectImport: (name) => host.addEffectImport(name),
      requireOptionalProperty: () => host.requireOptionalProperty(),
    },
    expr,
  );
}
