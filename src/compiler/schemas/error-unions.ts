import type {
  ErrorDeclaration,
  RecordFieldSchema,
  SchemaDeclaration,
  TopLevelDeclaration,
} from "../../ast/types.js";

export function localErrorDeclarations(
  items: readonly TopLevelDeclaration[],
  importedFields?: (name: string) => readonly RecordFieldSchema[] | undefined,
): ReadonlyMap<string, ErrorDeclaration> {
  const records = new Map<string, readonly RecordFieldSchema[]>();
  for (const item of items) {
    const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
    if (decl.kind === "SchemaDeclaration" && decl.body.kind === "RecordSchema")
      records.set(decl.id.name, decl.body.fields);
  }
  const errors = new Map<string, ErrorDeclaration>();
  for (const item of items) {
    const declaration =
      item.kind === "ExportDeclaration" ? item.declaration : item;
    if (declaration.kind === "ErrorDeclaration") {
      // Positional matches use the original record order. Leave the parsed AST
      // untouched so formatting and emission preserve the schema reference.
      const payload = declaration.payload?.name.name;
      const fields = payload
        ? (records.get(payload) ?? importedFields?.(payload))
        : undefined;
      errors.set(
        declaration.id.name,
        fields
          ? {
              ...declaration,
              fields: fields.map(({ name, typeAnnotation, span }) => ({
                kind: "ErrorField",
                name,
                typeAnnotation,
                span,
              })),
            }
          : declaration,
      );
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
