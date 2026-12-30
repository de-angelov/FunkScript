import type { localBindings } from "../ast/local-bindings.js";
import type { Program } from "../ast/types.js";
import {
  astName,
  astChildren,
  astString,
  astChild,
  getMemberNames,
  type AstInspectNode,
} from "./ast-inspection-dynamic.js";

const owners = new Set(["Option", "Result", "Either"]);
const accessors = new Set(["getOrThrow", "getOrThrowWith"]);

function staticMember(node: AstInspectNode | null) {
  if (node?.kind !== "IndexExpression") return getMemberNames(node);
  const index = astChild(node, "index");
  if (index?.kind !== "StringLiteral") return null;
  const parts = astChildren(index, "parts");
  if (parts.length !== 1 || !parts[0] || parts[0].kind !== "StringRawPart")
    return null;
  return {
    object: astName(astChild(node, "object")),
    property: astString(parts[0], "value"),
  };
}

export function throwingAccessorResolver(
  program: Program,
  local: ReturnType<typeof localBindings>,
) {
  const external = new Set<string>();
  const modules = new Map<string, string>();
  const functions = new Map<string, string>();
  const roots = new Set<string>();
  for (const decl of program.body) {
    if (decl.kind !== "ImportDeclaration" || decl.isTypeOnly) continue;
    if (decl.defaultBinding) external.add(decl.defaultBinding.name);
    if (decl.namespaceBinding) external.add(decl.namespaceBinding.name);
    for (const spec of decl.specifiers)
      if (!spec.isTypeOnly) external.add(spec.local.name);
    const source = decl.source.raw.slice(1, -1);
    if (source === "effect") {
      if (decl.namespaceBinding) roots.add(decl.namespaceBinding.name);
      for (const spec of decl.specifiers)
        if (!spec.isTypeOnly && owners.has(spec.imported.name))
          modules.set(spec.local.name, spec.imported.name);
    } else if (source.startsWith("effect/")) {
      const owner = source.slice(7);
      if (!owners.has(owner)) continue;
      if (decl.namespaceBinding) modules.set(decl.namespaceBinding.name, owner);
      for (const spec of decl.specifiers)
        if (!spec.isTypeOnly && accessors.has(spec.imported.name))
          functions.set(spec.local.name, owner);
    }
  }
  // Follow immutable aliases for both functions and their receivers. Stop at
  // parameters, mutable bindings and cycles instead of guessing their values.
  function resolve(node: AstInspectNode | null): AstInspectNode | null {
    const seen = new Set<AstInspectNode>();
    while (node?.kind === "Identifier" || node?.kind === "UpperIdentifier") {
      const name = astName(node);
      if (!name || !node.span || seen.has(node)) return null;
      const binding = local(name, node.span.start.offset);
      if (!binding) break;
      seen.add(node);
      node = binding.initializer ?? null;
    }
    return node;
  }
  return (target: AstInspectNode | null) => {
    const label = astName(target);
    const resolved = resolve(target);
    if (!resolved) return;
    const name = astName(resolved);
    if (resolved.kind === "Identifier" && name) {
      const owner =
        functions.get(name) ??
        (!external.has(name) && accessors.has(name) ? "Option" : undefined);
      if (owner) return { owner, label: label ?? name };
      return;
    }
    const member = staticMember(resolved);
    if (!member?.property || !accessors.has(member.property)) return;
    const receiver = resolve(astChild(resolved, "object"));
    const object = astName(receiver);
    if (object) {
      const owner =
        modules.get(object) ?? (external.has(object) ? undefined : object);
      if (owner && owners.has(owner))
        return {
          owner,
          label: label ?? (member.object ?? object) + "." + member.property,
        };
    }
    const nested = staticMember(receiver);
    const root = astName(resolve(astChild(receiver, "object")));
    if (
      root &&
      roots.has(root) &&
      nested?.property &&
      owners.has(nested.property)
    )
      return {
        owner: nested.property,
        label: label ?? [root, nested.property, member.property].join("."),
      };
  };
}
