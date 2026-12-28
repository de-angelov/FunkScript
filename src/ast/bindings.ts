import type {
  BindingTarget,
  TopLevelDeclaration,
  Identifier,
  Pattern,
  UpperIdentifier,
} from "./types.js";

export type BindingName = Identifier | UpperIdentifier;

/** Collect the lexical value names introduced by a binding target or pattern. */
export function bindingNames(
  target: BindingTarget | Pattern,
  alternatives: "all" | "first" = "all",
): BindingName[] {
  const visit = (child: Pattern) => bindingNames(child, alternatives);
  switch (target.kind) {
    case "Identifier":
    case "UpperIdentifier":
      return [target];
    case "VariablePattern":
      return [target.name];
    case "RecordPattern":
      return target.fields.flatMap((field) =>
        field.pattern ? visit(field.pattern) : [field.key],
      );
    case "ArrayPattern":
      return target.elements.flatMap(visit);
    case "ConstructorPattern":
      return target.args.flatMap(visit);
    case "OrPattern":
      return alternatives === "first"
        ? target.patterns.slice(0, 1).flatMap(visit)
        : target.patterns.flatMap(visit);
    case "RestPattern":
      return visit(target.argument);
    default:
      return [];
  }
}

/** Valid or-patterns bind the same names in every arm. Emit each name once. */
export function collectBindingNames(
  target: BindingTarget | Pattern | null | undefined,
): string[] {
  return target ? bindingNames(target, "first").map((node) => node.name) : [];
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
