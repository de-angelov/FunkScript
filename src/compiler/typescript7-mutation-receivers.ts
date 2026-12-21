import * as ts from "typescript71/ast";
import { TypeFlags, type Checker, type Type } from "typescript71/sync";
import type { TraceMap } from "@jridgewell/trace-mapping";
import type { Span } from "../ast/types.js";
import { mapGeneratedDiagnosticLocation } from "./diagnostics.js";

export const INPLACE_MUTATING_METHODS = new Set([
  "push",
  "pop",
  "shift",
  "unshift",
  "splice",
  "sort",
  "reverse",
]);

type ReceiverKind = "array" | "other" | "unknown";

function classifyReceiver(type: Type, checker: Checker): ReceiverKind {
  if (type.flags & (TypeFlags.Any | TypeFlags.Unknown | TypeFlags.Never))
    return "unknown";
  if (type.flags & TypeFlags.TypeParameter) {
    const constraint = checker.getBaseConstraintOfType(type);
    return constraint && constraint.id !== type.id
      ? classifyReceiver(constraint, checker)
      : "unknown";
  }
  if (
    checker.isArrayType(type) ||
    checker.isTupleType(type) ||
    type.getSymbol()?.name === "ReadonlyArray"
  )
    return "array";
  if (type.isUnionType() || type.isIntersectionType()) {
    const members = type
      .getTypes()
      .map((member) => classifyReceiver(member, checker));
    if (members.includes("array")) return "array";
    if (members.includes("unknown")) return "unknown";
  }
  return "other";
}

export function typeScript7MutationReceivers(
  file: ts.SourceFile | undefined,
  checker: Checker,
  funPath: string,
  funSource: string,
  traceMap: TraceMap,
): (span: Span, method: string) => ReceiverKind | undefined {
  const receivers = new Map<string, ReceiverKind>();
  const visit = (node: ts.Node) => {
    if (
      file &&
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression)
    ) {
      const property = node.expression.name;
      if (INPLACE_MUTATING_METHODS.has(property.text)) {
        const start = property.getStart(file);
        const { line, column } = mapGeneratedDiagnosticLocation(
          {
            start,
            length: property.getWidth(file),
            position: file.getLineAndCharacterOfPosition(start),
          },
          funPath,
          funSource,
          traceMap,
          file.text,
        );
        const key = `${line}:${column}:${property.text}`;
        const kind = classifyReceiver(
          checker.getTypeAtLocation(node.expression.expression),
          checker,
        );
        const previous = receivers.get(key);
        receivers.set(
          key,
          previous === undefined || previous === kind ? kind : "unknown",
        );
      }
    }
    node.forEachChild(visit);
  };
  if (
    file &&
    /\b(?:push|pop|shift|unshift|splice|sort|reverse)\s*\(/u.test(file.text)
  )
    visit(file);
  return (span, method) =>
    receivers.get(`${span.start.line}:${span.start.column}:${method}`);
}
