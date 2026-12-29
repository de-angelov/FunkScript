import type { TypeReferenceNode } from "../ast/types.js";
import {
  emitTypeNode,
  emitTypeParameters,
  type TypeEmitterContext,
} from "../emitter/types.js";

/** Render probe references before collecting the Effect imports they require. */
export function createProbeTypes(importedLocals: ReadonlySet<string>) {
  const effectImports = new Set<string>();
  const typeCtx: TypeEmitterContext = {
    emitExpression: () => "unknown",
    emitBindingTarget: () => "_",
    emitTypeNode: (n) => emitTypeNode(typeCtx, n),
    emitTypeParameters: (tp, f) => emitTypeParameters(typeCtx, tp, f),
    declaredTypeNames: new Set(),
    recordContracts: { has: () => false },
    isUserBinding: (name) => importedLocals.has(name),
    addEffectImport: (name) => effectImports.add(name),
  };
  const renderProbeRef = (ref: TypeReferenceNode): string =>
    ref.typeArgs?.length ? emitTypeNode(typeCtx, ref) : ref.name.name;

  function effectImportLines(): string[] {
    const lines: string[] = [];
    if (effectImports.size > 0) {
      lines.push(
        `import { ${[...effectImports].sort().join(", ")} } from "effect";`,
      );
    }

    return lines;
  }
  return { renderProbeRef, effectImportLines };
}
