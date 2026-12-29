import type { Program } from "../ast/types.js";
import {
  astName,
  astChild,
  getMemberNames,
  type AstInspectNode,
} from "./ast-inspection-dynamic.js";

const owners = new Set(["Option", "Result", "Either"]);
const accessors = new Set(["getOrThrow", "getOrThrowWith"]);

export function throwingAccessorResolver(program: Program) {
  const modules = new Map<string, string>();
  const functions = new Map<string, string>();
  const roots = new Set<string>();
  for (const decl of program.body) {
    if (decl.kind !== "ImportDeclaration" || decl.isTypeOnly) continue;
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
    const name = astName(target);
    if (target.kind === "Identifier" && name) {
      const owner =
        functions.get(name) ?? (accessors.has(name) ? "Option" : undefined);
      if (owner) return { owner, label: name };
    }
    const member = getMemberNames(target);
    if (!member?.property || !accessors.has(member.property)) return;
    if (member.object) {
      const owner = modules.get(member.object) ?? member.object;
      if (owners.has(owner))
        return { owner, label: member.object + "." + member.property };
    }
    const nested = getMemberNames(astChild(target, "object"));
    if (
      nested?.object &&
      roots.has(nested.object) &&
      nested.property &&
      owners.has(nested.property)
    )
      return {
        owner: nested.property,
        label: [nested.object, nested.property, member.property].join("."),
      };
  };
}
