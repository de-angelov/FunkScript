import type {
  RecordTypeField,
  TypeNode,
  TypeReferenceNode,
} from "../../ast/types.js";

/** Structural schema support is shared. Each caller resolves named types in
 * its own module and decides which field modifiers it can represent. */
export function schemaTypeSupport(
  reference: (
    type: TypeReferenceNode,
    supports: (type: TypeNode) => boolean,
  ) => boolean,
  fieldAllowed: (field: RecordTypeField) => boolean = () => true,
) {
  const supports = (type: TypeNode): boolean => {
    switch (type.kind) {
      case "ParenthesizedTypeNode":
        return supports(type.typeNode);
      case "LiteralTypeNode":
        return true;
      case "ArrayTypeNode":
        return supports(type.elementType);
      case "UnionTypeNode":
        return type.types.every(supports);
      case "RecordTypeNode":
        return type.fields.every(
          (field) =>
            field.name.name !== "__proto__" &&
            fieldAllowed(field) &&
            supports(field.typeAnnotation),
        );
      case "TypeReferenceNode":
        return reference(type, supports);
      default:
        return false;
    }
  };
  return supports;
}
