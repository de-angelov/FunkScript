import type { BindingTarget, Pattern, TopLevelDeclaration } from "./types.js";

export function collectBindingNames(target: BindingTarget | Pattern): string[] {
  if (target.kind === "Identifier" || target.kind === "UpperIdentifier")
    return [target.name];
  if (target.kind === "VariablePattern") return [target.name.name];
  if (target.kind === "RestPattern")
    return collectBindingNames(target.argument);
  if (target.kind === "RecordPattern") {
    return target.fields.flatMap((f) =>
      f.pattern ? collectBindingNames(f.pattern) : [f.key.name],
    );
  }
  if (target.kind === "ArrayPattern") {
    return target.elements.flatMap((el) => collectBindingNames(el));
  }
  return [];
}

/** Bare schema helpers must yield to user declarations, including later imports. */
export function hasModuleBinding(
  body: readonly TopLevelDeclaration[],
  name: string,
): boolean {
  return body.some((item) => {
    const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
    if (decl.kind === "ImportDeclaration") {
      return (
        decl.defaultBinding?.name === name ||
        decl.namespaceBinding?.name === name ||
        decl.specifiers.some((specifier) => specifier.local.name === name)
      );
    }
    return (
      decl.kind === "BindingDeclaration" &&
      collectBindingNames(decl.id).includes(name)
    );
  });
}
