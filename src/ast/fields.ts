import type {
  DeclaredField,
  ErrorDeclaration,
  RecordFieldSchema,
  RecordSchema,
  ServiceDeclaration,
  ServiceMember,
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
