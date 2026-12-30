import type {
  ASTNode,
  Expression,
  FunctionBody,
  MatchExpression,
  RecordSchema,
  SchemaDeclaration,
} from "../../ast/types.js";
import type { AuthoringReport } from "./authoring-report.js";
import type { resolveRuleSettings } from "../rule-settings.js";

type Settings = ReturnType<typeof resolveRuleSettings>;

// Restrict comparison to data-only declarations in the same lexical module.
// Defaults, refinements and generic parameters can change a record's contract.
function recordKey(schema: SchemaDeclaration, record: RecordSchema) {
  if (
    schema.typeParams?.length ||
    record.fields.length < 2 ||
    record.fields.some((field) => field.refinement || field.defaultValue)
  )
    return;
  const fields = record.fields
    .map(
      (field) =>
        [
          field.name.name,
          Boolean(field.optional),
          field.typeAnnotation,
        ] as const,
    )
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return JSON.stringify(fields, (key, value: unknown) =>
    key === "span" ? undefined : value,
  );
}

const lifecycleFlags = [
  ["loading", "loaded", "failed", "error", "success", "ready"],
  ["signedIn", "signedOut"],
  ["loggedIn", "loggedOut"],
  ["authenticated", "anonymous"],
] as const;

function checkFlags(record: RecordSchema, report: AuthoringReport) {
  const groups = lifecycleFlags.map((): RecordSchema["fields"] => []);
  for (const field of record.fields) {
    const type = field.typeAnnotation;
    if (type.kind !== "TypeReferenceNode" || type.name.name !== "Boolean")
      continue;
    const key = field.name.name.replace(/^is([A-Z])/u, (_, initial: string) =>
      initial.toLowerCase(),
    );
    const index = lifecycleFlags.findIndex((group) =>
      group.some((flag) => flag === key),
    );
    if (index >= 0) groups[index]?.push(field);
  }
  for (const group of groups) {
    if (group.length > 1 && group[1])
      report(
        "noInvalidState",
        group[1].name.span,
        `Check whether flags ${group.map((field) => field.name.name).join(", ")} can be true together.`,
      );
  }
}

function isEmptyText(value: FunctionBody) {
  return (
    value.kind === "StringLiteral" &&
    value.parts.every(
      (part) => part.kind === "StringRawPart" && part.value === "",
    )
  );
}

function checkSentinel(node: MatchExpression, report: AuthoringReport) {
  if (node.arms.length !== 2 || node.arms.some((arm) => arm.guard)) return;
  const some = node.arms.find(
    (arm) =>
      arm.pattern.kind === "ConstructorPattern" &&
      arm.pattern.constructorName.name === "Some",
  );
  const none = node.arms.find(
    (arm) =>
      arm.pattern.kind === "ConstructorPattern" &&
      arm.pattern.constructorName.name === "None",
  );
  if (!some || !none || some.pattern.kind !== "ConstructorPattern") return;
  const bound = some.pattern.args[0];
  if (bound?.kind !== "VariablePattern") return;
  const value = some.body;
  const name =
    value.kind === "MemberExpression" &&
    value.object.kind === "Identifier" &&
    value.object.name === bound.name.name
      ? value.property.name
      : value.kind === "Identifier" && value.name === bound.name.name
        ? value.name
        : undefined;
  if (!name || !/^(?:id|.+(?:Id|ID|_id))$/u.test(name)) return;
  if (
    (none.body.kind === "NumberLiteral" && none.body.value === 0) ||
    isEmptyText(none.body)
  )
    report(
      "noSentinelValue",
      none.body.span,
      `Missing '${name}' is replaced with a placeholder.`,
    );
}

function isEmptyData(value: FunctionBody): boolean {
  if (value.kind === "ArrayExpression") return value.elements.length === 0;
  if (value.kind === "RecordExpression")
    return value.entries.every(
      (entry) => entry.kind === "FieldEntry" && isEmptyData(entry.value),
    );
  return (
    isEmptyText(value) || (value.kind === "NumberLiteral" && value.value === 0)
  );
}

type Resolve = (name: string) => Expression | undefined;

function isOperation(
  expr: Expression,
  module: string,
  method: string,
  bare: boolean,
) {
  return (
    (expr.kind === "MemberExpression" &&
      expr.object.kind === "UpperIdentifier" &&
      expr.object.name === module &&
      expr.property.name === method) ||
    (bare && expr.kind === "Identifier" && expr.name === method)
  );
}

function isDecoder(expr: Expression | undefined, pipe = false) {
  return (
    expr?.kind === "CallExpression" &&
    isOperation(expr.callee, "Schema", "decodeUnknownOption", pipe)
  );
}

function isDecode(expr: FunctionBody, resolve?: Resolve): boolean {
  if (expr.kind === "PipelineExpression") return isDecoder(expr.right, true);
  if (expr.kind === "Identifier" && resolve) {
    const init = resolve(expr.name);
    return !!init && isDecode(init);
  }
  if (expr.kind !== "CallExpression") return false;
  if (isDecoder(expr.callee)) return true;
  if (expr.callee.kind !== "Identifier" || !resolve) return false;
  // Follow one local binding only. Do not infer decoding from a function name.
  const init = resolve(expr.callee.name);
  return (
    isDecoder(init) ||
    (init?.kind === "FunctionExpression" && isDecode(init.body))
  );
}

function checkFallback(
  node: ASTNode,
  report: AuthoringReport,
  resolve: Resolve,
) {
  if (node.kind === "MatchExpression" && node.scrutinee) {
    const none = node.arms.find(
      (arm) =>
        !arm.guard &&
        arm.pattern.kind === "ConstructorPattern" &&
        arm.pattern.constructorName.name === "None",
    );
    if (none && isEmptyData(none.body) && isDecode(node.scrutinee, resolve))
      report("noLossyFallback", none.body.span);
    return;
  }
  const pipe = node.kind === "PipelineExpression";
  const call = pipe ? node.right : node;
  if (
    call.kind !== "CallExpression" ||
    call.args.length !== (pipe ? 1 : 2) ||
    !isOperation(call.callee, "Option", "getOrElse", pipe)
  )
    return;
  const input = pipe ? node.left : call.args[0];
  const fallback = call.args.at(-1);
  if (
    !input ||
    fallback?.kind !== "FunctionExpression" ||
    !isEmptyData(fallback.body)
  )
    return;
  if (isDecode(input, resolve)) report("noLossyFallback", fallback.body.span);
}

export function createDomainModelRule(
  settings: Settings,
  report: AuthoringReport,
) {
  const duplicate = settings.noDuplicateSchema.severity !== "off";
  const state = settings.noInvalidState.severity !== "off";
  const sentinel = settings.noSentinelValue.severity !== "off";
  const lossy = settings.noLossyFallback.severity !== "off";
  if (!duplicate && !state && !sentinel && !lossy) return;
  const seen = new Map<string, string>();
  return (node: ASTNode, resolve: Resolve) => {
    if (
      node.kind === "SchemaDeclaration" &&
      node.body.kind === "RecordSchema"
    ) {
      if (state) checkFlags(node.body, report);
      if (duplicate) {
        const key = recordKey(node, node.body);
        if (!key) return;
        const previous = seen.get(key);
        if (previous)
          report(
            "noDuplicateSchema",
            node.id.span,
            `Schema '${node.id.name}' has the same fields as '${previous}'.`,
          );
        else seen.set(key, node.id.name);
      }
    }
    if (sentinel && node.kind === "MatchExpression")
      checkSentinel(node, report);
    if (lossy) checkFallback(node, report, resolve);
  };
}
