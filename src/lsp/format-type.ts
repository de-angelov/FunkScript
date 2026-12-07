import type { BindingTarget, TypeNode } from "../ast/types.js";

export interface FormatTypeOptions {
  /** Include explicit type parameters on function types. */
  includeFunctionTypeParameters?: boolean;
  /** Omit absent Effect error/requirement channels where the context allows it. */
  compactEffectChannels?: boolean;
  /** Spelling for an empty record type. */
  emptyRecordType?: string;
}

export function formatBindingTarget(target: BindingTarget): string {
  if (target.kind === "Identifier" || target.kind === "UpperIdentifier") {
    return target.name;
  }
  if (target.kind === "RecordPattern") {
    return `{ ${target.fields
      .map((f) =>
        f.pattern
          ? `${f.key.name}: ${formatBindingTarget(f.pattern as BindingTarget)}`
          : f.key.name,
      )
      .join(", ")} }`;
  }
  return `[${target.elements.map((e) => ("name" in e && typeof e.name === "object" && e.name && "name" in e.name ? String(e.name.name) : "_")).join(", ")}]`;
}

export function formatTypeNode(
  typeNode: TypeNode,
  options: FormatTypeOptions = {},
): string {
  const format = (node: TypeNode): string => formatTypeNode(node, options);

  switch (typeNode.kind) {
    case "TypeReferenceNode": {
      const args =
        typeNode.typeArgs && typeNode.typeArgs.length > 0
          ? `<${typeNode.typeArgs.map(format).join(", ")}>`
          : "";
      return `${typeNode.name.name}${args}`;
    }
    case "QualifiedTypeReferenceNode": {
      const args =
        typeNode.typeArgs && typeNode.typeArgs.length > 0
          ? `<${typeNode.typeArgs.map(format).join(", ")}>`
          : "";
      return `${typeNode.parts.map((p) => p.name).join(".")}${args}`;
    }
    case "FunctionTypeNode": {
      const tp =
        options.includeFunctionTypeParameters !== false &&
        typeNode.typeParams &&
        typeNode.typeParams.length > 0
          ? `<${typeNode.typeParams.map((p) => p.name.name).join(", ")}>`
          : "";
      const params = typeNode.params
        .map((p) =>
          p.typeAnnotation
            ? `${formatBindingTarget(p.name)}: ${format(p.typeAnnotation)}`
            : formatBindingTarget(p.name),
        )
        .join(", ");
      return `${tp}(${params}) => ${format(typeNode.returnType)}`;
    }
    case "EffectTypeNode": {
      const parts = [format(typeNode.success)];
      if (options.compactEffectChannels) {
        if (typeNode.error) parts.push(format(typeNode.error));
        if (typeNode.requirements) {
          if (!typeNode.error) parts.push("never");
          parts.push(format(typeNode.requirements));
        }
      } else {
        // Show all three channels so shorthand and inferred Effect types read
        // the same way.
        parts.push(typeNode.error ? format(typeNode.error) : "Never");
        parts.push(
          typeNode.requirements ? format(typeNode.requirements) : "Never",
        );
      }
      return `Effect<${parts.join(", ")}>`;
    }
    case "RecordTypeNode": {
      if (typeNode.fields.length === 0) return options.emptyRecordType ?? "{}";
      const fields = typeNode.fields
        .map(
          (f) =>
            `${f.name.name}${f.optional ? "?" : ""}: ${format(f.typeAnnotation)}`,
        )
        .join(", ");
      return `{ ${fields} }`;
    }
    case "ArrayTypeNode":
      return `Array<${format(typeNode.elementType)}>`;
    case "UnionTypeNode":
      return typeNode.types.map(format).join(" | ");
    case "IntersectionTypeNode":
      return typeNode.types.map(format).join(" & ");
    case "LiteralTypeNode":
      return typeof typeNode.value === "string"
        ? JSON.stringify(typeNode.value)
        : String(typeNode.value);
    case "ParenthesizedTypeNode":
      return `(${format(typeNode.typeNode)})`;
    case "TypeQueryNode":
      return "typeof ...";
    case "IndexedAccessTypeNode":
      return `${format(typeNode.objectType)}[${format(typeNode.indexType)}]`;
    case "TsEscapeTypeNode":
      return `ts { ${typeNode.code.trim()} }`;
  }
}
