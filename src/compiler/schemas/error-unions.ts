import type {
  ErrorDeclaration,
  SchemaDeclaration,
  TopLevelDeclaration,
} from "../../ast/types.js";

export function localErrorDeclarations(
  items: readonly TopLevelDeclaration[],
): ReadonlyMap<string, ErrorDeclaration> {
  const errors = new Map<string, ErrorDeclaration>();
  for (const item of items) {
    const declaration =
      item.kind === "ExportDeclaration" ? item.declaration : item;
    if (declaration.kind === "ErrorDeclaration") {
      errors.set(declaration.id.name, declaration);
    }
  }
  return errors;
}

/** Bare variants can compose existing error codecs without declaring new ones. */
export function declaredErrorUnionMembers(
  declaration: SchemaDeclaration,
  localErrors: ReadonlyMap<string, ErrorDeclaration>,
): ErrorDeclaration[] | undefined {
  const { body } = declaration;
  if (
    declaration.typeParams?.length ||
    body.kind !== "TaggedUnionSchema" ||
    body.variants.length < 2
  )
    return undefined;
  const seen = new Set<string>();
  const members: ErrorDeclaration[] = [];
  for (const variant of body.variants) {
    const name = variant.name.name;
    const error = localErrors.get(name);
    if (
      !error ||
      error.typeParams?.length ||
      variant.fields.length ||
      seen.has(name)
    )
      return undefined;
    seen.add(name);
    members.push(error);
  }
  return members;
}
