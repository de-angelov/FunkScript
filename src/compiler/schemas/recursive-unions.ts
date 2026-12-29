import type { TopLevelDeclaration, TypeNode } from "../../ast/types.js";
export function findRecursiveTaggedUnions(
  items: readonly TopLevelDeclaration[],
): Set<string> {
  const recursive = new Set<string>();
  const taggedUnionDependencies = new Map<string, Set<string>>();
  for (const item of items) {
    const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
    if (
      decl.kind !== "SchemaDeclaration" ||
      decl.body.kind !== "TaggedUnionSchema"
    )
      continue;
    const dependencies = new Set<string>();
    for (const variant of decl.body.variants)
      for (const field of variant.fields)
        collectTypeReferenceNames(field.typeAnnotation, dependencies);
    taggedUnionDependencies.set(decl.id.name, dependencies);
  }
  const taggedUnionVisitState = new Map<string, "visiting" | "done">();
  const taggedUnionStack: string[] = [];
  const visitTaggedUnion = (name: string): void => {
    const state = taggedUnionVisitState.get(name);
    if (state === "done") return;
    if (state === "visiting") {
      const start = taggedUnionStack.indexOf(name);
      if (start !== -1)
        for (const cycleName of taggedUnionStack.slice(start))
          recursive.add(cycleName);
      return;
    }
    taggedUnionVisitState.set(name, "visiting");
    taggedUnionStack.push(name);
    for (const dependency of taggedUnionDependencies.get(name) ?? [])
      if (taggedUnionDependencies.has(dependency)) visitTaggedUnion(dependency);
    taggedUnionStack.pop();
    taggedUnionVisitState.set(name, "done");
  };
  for (const name of taggedUnionDependencies.keys()) visitTaggedUnion(name);
  return recursive;
}

function collectTypeReferenceNames(
  type: TypeNode | undefined,
  names: Set<string>,
): void {
  if (!type) return;
  switch (type.kind) {
    case "TypeReferenceNode":
      names.add(type.name.name);
      for (const arg of type.typeArgs ?? [])
        collectTypeReferenceNames(arg, names);
      break;
    case "ArrayTypeNode":
      collectTypeReferenceNames(type.elementType, names);
      break;
    case "UnionTypeNode":
    case "IntersectionTypeNode":
      for (const member of type.types) collectTypeReferenceNames(member, names);
      break;
    case "RecordTypeNode":
      for (const field of type.fields)
        collectTypeReferenceNames(field.typeAnnotation, names);
      break;
    case "ParenthesizedTypeNode":
      collectTypeReferenceNames(type.typeNode, names);
      break;
    case "FunctionTypeNode":
      for (const param of type.params)
        collectTypeReferenceNames(param.typeAnnotation, names);
      collectTypeReferenceNames(type.returnType, names);
      break;
    case "EffectTypeNode":
      collectTypeReferenceNames(type.success, names);
      collectTypeReferenceNames(type.error, names);
      collectTypeReferenceNames(type.requirements, names);
      break;
  }
}
