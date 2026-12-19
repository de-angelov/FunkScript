import type { ASTNode, TypeNode } from "../../ast/types.js";
import type { AuthoringReport } from "./authoring-report.js";

function checkError(type: TypeNode, report: AuthoringReport): void {
  if (type.kind === "ParenthesizedTypeNode")
    return checkError(type.typeNode, report);
  if (type.kind === "UnionTypeNode") {
    for (const member of type.types) checkError(member, report);
  } else if (
    type.kind === "TypeReferenceNode" &&
    [
      "Unknown",
      "unknown",
      "String",
      "string",
      "Number",
      "number",
      "Boolean",
      "boolean",
    ].includes(type.name.name)
  ) {
    report("requireTypedErrors", type.span);
  }
}
export function checkAuthoringTypes(node: ASTNode, report: AuthoringReport) {
  if (
    node.kind === "TypeReferenceNode" &&
    ["JSNullish", "JSOptional"].includes(node.name.name)
  )
    report("preferOption", node.span);
  if (node.kind === "EffectTypeNode" && node.error)
    checkError(node.error, report);
  if (
    node.kind === "QualifiedTypeReferenceNode" &&
    node.parts.map((p) => p.name).join(".") === "Effect.Effect" &&
    node.typeArgs?.[1]
  )
    checkError(node.typeArgs[1], report);
}
