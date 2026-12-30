import { hasModuleBinding } from "./bindings.js";
import type {
  DeclaredField,
  ErrorDeclaration,
  Expression,
  TopLevelDeclaration,
  TypeReferenceNode,
  RecordFieldSchema,
  RecordSchema,
  ServiceDeclaration,
  ServiceMember,
  TypeNode,
} from "./types.js";

/**
 * Every body produced by `schema`, `error`, and `service` is a list of named
 * fields. Tools that only need `name` and `typeAnnotation` should use
 * `declarationFields` instead of switching on the three declaration kinds.
 */
export type FieldBearingDeclaration =
  RecordSchema | ErrorDeclaration | ServiceDeclaration;

export type BodyField = RecordFieldSchema | ServiceMember | DeclaredField;

export function declarationFields(
  decl: FieldBearingDeclaration,
): readonly BodyField[] | undefined {
  switch (decl.kind) {
    case "RecordSchema":
      return decl.fields;
    case "ErrorDeclaration":
      return decl.fields;
    case "ServiceDeclaration":
      return decl.members;
    default:
      return undefined;
  }
}

/** A direct JSNullish field can be omitted. Containers and parameters keep their own presence rules. */
export function isJSNullishType(type: TypeNode): boolean {
  while (type.kind === "ParenthesizedTypeNode") type = type.typeNode;
  return type.kind === "TypeReferenceNode" && type.name.name === "JSNullish";
}

/** Matching metadata only. NullishOr changes the value but leaves the key required. */
export function nullishRefinementType(
  type: TypeNode,
  refinement: Expression | undefined,
  body: readonly TopLevelDeclaration[],
): TypeReferenceNode | undefined {
  let stage = refinement;
  while (stage?.kind === "PipelineExpression") stage = stage.right;
  if (!stage) return;
  if (stage.kind === "MemberExpression" && stage.property.name !== "NullishOr")
    return;
  const qualified = stage.kind === "MemberExpression";
  const ref = stage.kind === "MemberExpression" ? stage.object : stage;
  if (ref.kind !== "UpperIdentifier" && ref.kind !== "Identifier") return;
  const standardName = qualified ? "Schema" : "NullishOr";
  if (ref.name !== standardName || hasModuleBinding(body, ref.name)) {
    const fromEffect = body.some((decl) => {
      if (decl.kind !== "ImportDeclaration" || decl.source.parts.length !== 1)
        return false;
      const source = decl.source.parts[0];
      if (!source || source.kind !== "StringRawPart") return false;
      if (source.value === "effect/Schema" && qualified)
        return decl.namespaceBinding?.name === ref.name;
      if (source.value !== (qualified ? "effect" : "effect/Schema"))
        return false;
      return decl.specifiers.some(
        (spec) =>
          spec.local.name === ref.name && spec.imported.name === standardName,
      );
    });
    if (!fromEffect) return;
  }
  return {
    kind: "TypeReferenceNode",
    name: { kind: "UpperIdentifier", name: "JSNullish", span: stage.span },
    typeArgs: [type],
    span: stage.span,
  };
}
