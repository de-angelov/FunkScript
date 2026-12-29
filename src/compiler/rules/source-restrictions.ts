import type { Program, ASTNode } from "../../ast/types.js";
import { walkAst } from "../../ast/walk.js";
import { FunkScriptError } from "../../errors.js";

export function isPropertyName(
  parent: ASTNode | undefined,
  property: string | undefined,
) {
  return (
    (parent?.kind === "MemberExpression" && property === "property") ||
    (parent?.kind === "FieldEntry" && property === "key") ||
    (parent?.kind === "RecordTypeField" && property === "name") ||
    (parent?.kind === "RecordFieldSchema" && property === "name") ||
    (parent?.kind === "RecordPatternField" &&
      property === "key" &&
      Boolean(parent.pattern))
  );
}

export function validateNoTs(ast: Program): void {
  walkAst(ast, (node) => {
    if (
      node.kind === "TsEscapeDeclaration" ||
      node.kind === "TsEscapeExpression" ||
      node.kind === "TsEscapeTypeNode"
    ) {
      throw new FunkScriptError(
        "TypeScript escapes are disabled by --no-ts; write this code in FunkScript",
        node.span,
      );
    }
    if (node.kind === "AsDeclaration") {
      throw new FunkScriptError(
        "AssemblyScript blocks are disabled by --no-ts; write this code in FunkScript",
        node.span,
      );
    }
  });
}

/** Block globalThis references in authored AST, without matching property names or strings. */
export function validateNoGlobalThis(ast: Program): void {
  walkAst(ast, (node, parent, property) => {
    if (
      (node.kind === "MemberExpression" || node.kind === "IndexExpression") &&
      (node.object.kind === "Identifier" ||
        node.object.kind === "UpperIdentifier") &&
      ["window", "self", "global"].includes(node.object.name)
    ) {
      const member =
        node.kind === "MemberExpression"
          ? node.property.name
          : node.index.kind === "StringLiteral"
            ? node.index.parts
                .map((part) =>
                  part.kind === "StringRawPart" ? part.value : "",
                )
                .join("")
            : undefined;
      if (member === "globalThis")
        throw new FunkScriptError(
          "globalThis is disabled by project policy; use explicit FunkScript imports and interop",
          node.span,
        );
    }

    if (
      node.kind === "Identifier" &&
      node.name === "globalThis" &&
      !isPropertyName(parent, property)
    ) {
      throw new FunkScriptError(
        "globalThis is disabled by project policy; use explicit FunkScript imports and interop",
        node.span,
      );
    }
  });
}
