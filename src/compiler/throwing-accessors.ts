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
  if (parts.length !== 1 || parts[0].kind !== "StringRawPart") return null;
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
  return (target: AstInspectNode | null) => {
    if (!target) return;
    const label = astName(target);
    // Follow immutable aliases only. Cycles can occur in invalid source.
    const seen = new Set<AstInspectNode>();
    while (target.kind === "Identifier") {
      const name = astName(target);
      if (!name || !target.span || seen.has(target)) return;
      seen.add(target);
      const binding = local(name, target.span.start.offset);
      if (!binding) {
        const owner =
          functions.get(name) ??
          (!external.has(name) && accessors.has(name) ? "Option" : undefined);
        if (owner) return { owner, label: label ?? name };
        return;
      }
      if (!binding.initializer) return;
      target = binding.initializer;
    }
    const offset = target.span?.start.offset;
    const shadowed = (name: string) =>
      offset !== undefined && local(name, offset);
    const member = staticMember(target);
    if (!member?.property || !accessors.has(member.property)) return;
    if (member.object) {
      const owner =
        modules.get(member.object) ??
        (external.has(member.object) ? undefined : member.object);
      if (owner && owners.has(owner) && !shadowed(member.object))
        return { owner, label: label ?? member.object + "." + member.property };
    }
    const nested = staticMember(astChild(target, "object"));
    if (
      nested?.object &&
      roots.has(nested.object) &&
      !shadowed(nested.object) &&
      nested.property &&
      owners.has(nested.property)
    )
      return {
        owner: nested.property,
        label:
          label ?? [nested.object, nested.property, member.property].join("."),
      };
  };
}
