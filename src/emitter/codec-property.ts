import type {
  CallExpression,
  Expression,
  Identifier,
  IndexExpression,
  MemberExpression,
  TypeNode,
  UpperIdentifier,
} from "../ast/types.js";
import { FunkScriptError } from "../errors.js";
import type { ImmutableProgramFacts } from "../semantic/checked-program.js";
import { codecMethods } from "../semantic/pipeline-catalog.js";
import type { EmitContext } from "./context.js";
import type { EmitterOptions } from "./emitter-options.js";
import type { RecordFieldInfo } from "./match.js";

export interface CodecPropertyHost {
  readonly facts: ImmutableProgramFacts;
  readonly options: EmitterOptions;
  readonly effectImports: Set<string>;
  readonly parameterScopes: Array<Map<string, boolean>>;
  readonly localBindingScopes: Array<
    Map<string, { init: Expression; isMut: boolean }>
  >;
  readonly bindings: ImmutableProgramFacts["bindings"];
  readonly declaredTypeNames: ImmutableProgramFacts["declaredTypeNames"];
  readonly runtimeSchemaNames: ImmutableProgramFacts["runtimeSchemaNames"];
  readonly unsafeSchemaBinding: ImmutableProgramFacts["unsafeSchemaBinding"];
  readonly recordContracts: ImmutableProgramFacts["recordContracts"];
  withEmitContext<T>(patch: Partial<EmitContext>, fn: () => T): T;
  emitExpression(expr: Expression): string;
  emitIdentifier(identifier: Identifier | UpperIdentifier): string;
  recordField(expr: Expression): RecordFieldInfo | undefined;
  getTypeNodeForIdentifier(name: string): TypeNode | undefined;
  isUserBinding(name: string, siteOffset?: number): boolean;
  markNeedsFromNullishOr(): void;
}

function isSchemaReceiver(
  host: CodecPropertyHost,
  member: MemberExpression,
): boolean {
  if (host.options.schemaCodecMembers?.has(member.property.span.start.offset)) {
    return true;
  }
  const receiver = member.object;
  // Keep built-in Schema.String etc. available in the checker-free playground.
  const root =
    receiver.kind === "MemberExpression" ? receiver.object : receiver;
  if (root.kind !== "UpperIdentifier" && root.kind !== "Identifier") {
    return false;
  }
  const name = root.name;
  if (
    host.parameterScopes.some((scope) => scope.has(name)) ||
    host.localBindingScopes.some((scope) => scope.has(name))
  ) {
    return false;
  }
  if (receiver.kind === "MemberExpression") {
    return (
      name === "Schema" &&
      !host.unsafeSchemaBinding &&
      !host.bindings.has(name) &&
      !host.declaredTypeNames.has(name) &&
      /^[A-Z]/.test(receiver.property.name)
    );
  }
  return (
    host.runtimeSchemaNames.has(name) ||
    host.options.importedDataSchemas?.has(name) === true
  );
}

function emitCodec(
  host: CodecPropertyHost,
  name: string,
  schema: Expression,
  input?: Expression,
): string {
  host.effectImports.add("Schema");
  const target = host.emitExpression(schema);
  const codec =
    name === "decodeSync" ? target : `Schema.fromJsonString(${target})`;
  const fn = `Schema.${codecMethods.get(name)}(${codec})`;
  return input ? `${fn}(${host.emitExpression(input)})` : fn;
}

export function checkRepeatedDecode(
  host: CodecPropertyHost,
  input: Expression,
  stage: Expression,
): void {
  if (input.kind !== "Identifier") return;
  const type = host.getTypeNodeForIdentifier(input.name);
  if (
    type?.kind !== "TypeReferenceNode" ||
    type.typeArgs?.length ||
    !host.facts.decodedJsParameters.has(type) ||
    host.recordContracts.has(type.name.name)
  ) {
    return;
  }
  const name = type.name.name;
  if (
    stage.kind !== "CallExpression" ||
    stage.args.length !== 1 ||
    stage.args[0]?.kind !== "UpperIdentifier" ||
    stage.args[0].name !== name
  ) {
    return;
  }
  const callee = stage.callee;
  if (callee.kind === "Identifier") {
    if (
      !["decode", "decodeSync"].includes(callee.name) ||
      host.isUserBinding(callee.name, callee.span.start.offset)
    ) {
      return;
    }
  } else if (
    callee.kind !== "MemberExpression" ||
    callee.object.kind !== "UpperIdentifier" ||
    callee.object.name !== "Schema" ||
    host.unsafeSchemaBinding ||
    !["decodeUnknownEffect", "decodeUnknownSync"].includes(callee.property.name)
  ) {
    return;
  }
  throw new FunkScriptError(
    `The js parameter '${input.name}' is already decoded as ${name}. Use '${input.name}' directly or annotate it as Unknown to decode explicitly.`,
    stage.span,
  );
}

export function emitCodecCall(
  host: CodecPropertyHost,
  expr: CallExpression,
  piped: boolean,
): string | undefined {
  const { callee, args } = expr;
  const member = callee.kind === "MemberExpression";
  if (!member && callee.kind !== "Identifier") return undefined;
  const name = member ? callee.property.name : callee.name;
  if (
    !codecMethods.has(name) ||
    (member
      ? name === "decodeSync" || !isSchemaReceiver(host, callee)
      : host.isUserBinding(name, callee.span.start.offset))
  ) {
    return undefined;
  }

  // Normalize schema.method(input) and method(schema, input) before checking arity.
  const schema = member ? callee.object : args[0];
  const inputs = member ? args : args.slice(1);
  if (!schema || inputs.length > (piped ? 0 : 1)) {
    const expected = piped
      ? "its input from the pipeline"
      : member
        ? "at most one input"
        : "a schema and optionally an input";
    throw new FunkScriptError(`${name} expects ${expected}.`, expr.span);
  }
  const firstInput = inputs[0];
  if (name === "decodeSync" && firstInput) {
    checkRepeatedDecode(host, firstInput, { ...expr, args: [schema] });
  }
  return emitCodec(host, name, schema, firstInput);
}

export function emitMemberProperty(
  host: CodecPropertyHost,
  expr: MemberExpression,
): string {
  if (expr.object.kind === "UpperIdentifier" && expr.object.name === "Effect") {
    const replacement =
      expr.property.name === "catchAll"
        ? "catch"
        : expr.property.name === "fork"
          ? "forkChild"
          : undefined;
    if (replacement) {
      throw new FunkScriptError(
        `Effect.${expr.property.name} was removed; use Effect.${replacement} instead.`,
        expr.span,
      );
    }
  }
  return host.emitIdentifier(expr.property);
}

export function emitPropertyAccess(
  host: CodecPropertyHost,
  expr: MemberExpression | IndexExpression,
): string {
  const codec =
    expr.kind === "MemberExpression" &&
    expr.property.name !== "decodeSync" &&
    codecMethods.has(expr.property.name);
  if (codec && isSchemaReceiver(host, expr)) {
    return emitCodec(host, expr.property.name, expr.object);
  }
  const field = host.recordField(expr);
  if (field?.defaultBinding) return field.defaultBinding;
  const object = host.withEmitContext({ suppressRecordDefaults: true }, () =>
    host.emitExpression(expr.object),
  );
  let receiver =
    expr.object.kind === "BinaryExpression" ||
    expr.object.kind === "UnaryExpression"
      ? `(${object})`
      : object;
  if (codec && host.options.markCallCallees) {
    receiver = `__funkscriptCodecReceiver(${expr.property.span.start.offset}, ${receiver})`;
  }
  const raw =
    expr.kind === "MemberExpression"
      ? `${receiver}.${emitMemberProperty(host, expr)}`
      : `${receiver}[${host.emitExpression(expr.index)}]`;
  if (field?.optional) {
    host.effectImports.add("Option");
    return `Option.fromNullishOr(${raw})`;
  }
  if (expr.kind === "IndexExpression" && expr.index.kind !== "StringLiteral") {
    host.markNeedsFromNullishOr();
    return `fromNullishOr(${raw})`;
  }
  return raw;
}
