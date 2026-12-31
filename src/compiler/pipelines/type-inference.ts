import type * as ts from "typescript71/ast";
import { TypeFlags, type Checker, type Type } from "typescript71/sync";
import { PIPELINE_COMPANION_CATALOG } from "./catalog.js";

export function classifyTypes(checker: Checker, sourceFile: ts.SourceFile) {
  const isSchemaType = (type: Type): boolean => {
    if (
      checker.getPropertyOfType(type, "ast") &&
      checker.getPropertyOfType(type, "Type")
    )
      return true;
    const printed = checker.typeToString(type);
    return /^Schema(?:<|$)/.test(printed) || /^Struct(?:<|$)/.test(printed);
  };

  const isDateTimeType = (type: Type): boolean => {
    if (type.flags & (TypeFlags.Any | TypeFlags.Unknown | TypeFlags.Never))
      return false;
    const name = type.getAliasSymbol()?.name ?? type.getSymbol()?.name;
    if (
      name === "DateTime" ||
      name === "Utc" ||
      name === "Zoned" ||
      name === "TimeZone"
    )
      return true;
    const printed = checker.typeToString(type);
    if (/^DateTime(?:<|$)/.test(printed) || /^Utc(?:<|$)/.test(printed))
      return true;
    const decl = type.getSymbol()?.declarations[0];
    const fileName = decl?.path ?? "";
    return /DateTime(?:\.d)?\.ts$/.test(fileName);
  };

  const KNOWN_COMPANION_MODULES = new Set([
    "Number",
    "String",
    "Boolean",
    "DateTime",
    "Duration",
    "Struct",
    "Function",
  ]);

  const isKnownCompanion = (name: string | undefined): name is string =>
    Boolean(
      name &&
      (name in PIPELINE_COMPANION_CATALOG || KNOWN_COMPANION_MODULES.has(name)),
    );

  const companionForType = (
    type: Type,
    seen = new Set<Type>(),
  ): string | undefined => {
    if (seen.has(type)) return undefined;
    seen.add(type);

    if (
      type.flags &
      (TypeFlags.Any |
        TypeFlags.Unknown |
        TypeFlags.Never |
        TypeFlags.Void |
        TypeFlags.Undefined |
        TypeFlags.Null)
    ) {
      return undefined;
    }
    if (type.flags & TypeFlags.TypeParameter) {
      const constraint = checker.getBaseConstraintOfType(type);
      return constraint ? companionForType(constraint, seen) : undefined;
    }
    if (type.getAliasSymbol()?.name === "Option") return "Option";
    if (type.getAliasSymbol()?.name === "Result") return "Result";
    if (type.getAliasSymbol()?.name === "Effect") return "Effect";
    if (type.isUnionType()) {
      const tag = checker.getPropertyOfType(type, "_tag");
      if (tag) {
        const tagType = checker.getTypeOfSymbolAtLocation(tag, sourceFile);
        const tagNames = new Set(
          (tagType.isUnionType() ? tagType.getTypes() : [tagType]).flatMap(
            (member) => (member.isStringLiteralType() ? [member.value] : []),
          ),
        );
        if (tagNames.has("None") && tagNames.has("Some") && tagNames.size === 2)
          return "Option";
        if (
          tagNames.has("Success") &&
          tagNames.has("Failure") &&
          tagNames.size === 2
        )
          return "Result";
      }
      const members = type
        .getTypes()
        .map((member) => companionForType(member, seen));
      const first = members[0];
      return first && members.every((member) => member === first)
        ? first
        : undefined;
    }
    if (type.isIntersectionType()) {
      const members = type.getTypes();
      if (
        members.some((member) => Boolean(member.flags & TypeFlags.StringLike))
      )
        return "String";
      if (
        members.some((member) => Boolean(member.flags & TypeFlags.NumberLike))
      )
        return "Number";
      if (
        members.some((member) => Boolean(member.flags & TypeFlags.BooleanLike))
      )
        return "Boolean";
      for (const member of members) {
        const memberCompanion = companionForType(member, seen);
        if (isKnownCompanion(memberCompanion)) return memberCompanion;
      }
    }
    const printed = checker.typeToString(type);
    // Effect v4 APIs may print aliased or namespace-qualified types as
    // `Effect.Effect<...>`, `Option.Option<...>`, `Stream.Stream<...>`, etc.
    const qualifiedMatch = /^(?:([A-Za-z0-9_]+)\.)?([A-Za-z0-9_]+)(?:<|$)/.exec(
      printed,
    );
    const qualifiedModule = qualifiedMatch?.[2];
    if (
      qualifiedModule &&
      qualifiedModule in PIPELINE_COMPANION_CATALOG &&
      (!qualifiedMatch[1] || qualifiedMatch[1] === qualifiedModule)
    ) {
      return qualifiedModule;
    }
    if (/^Schema(?:<|$)/.test(printed) || isSchemaType(type)) return "Schema";
    if (
      checker.isArrayType(type) ||
      checker.isTupleType(type) ||
      /^(?:Array\.)?(?:NonEmpty)?(?:Readonly)?Array(?:<|$)/.test(printed)
    )
      return "Array";
    if (type.flags & TypeFlags.NumberLike) return "Number";
    if (type.flags & TypeFlags.StringLike) return "String";
    if (type.flags & TypeFlags.BooleanLike) return "Boolean";
    if (isDateTimeType(type)) return "DateTime";

    const symbol = type.getAliasSymbol() ?? type.getSymbol();
    const symName = symbol?.name;
    if (symName && symName in PIPELINE_COMPANION_CATALOG) {
      return symName;
    }
    if (type.getProperty("~effect/Effect")) return "Effect";
    const declFile = symbol?.declarations[0]?.path;
    if (declFile) {
      const effectMatch =
        /[/\\]effect[/\\]dist[/\\](?:(?:esm|cjs)[/\\])?(?:http[/\\])?([A-Za-z0-9_]+)\.d\.ts$/.exec(
          declFile,
        );
      if (effectMatch?.[1] && effectMatch[1] in PIPELINE_COMPANION_CATALOG) {
        return effectMatch[1];
      }
    }
    if (symName && !symName.startsWith("__")) {
      return symName;
    }
    return undefined;
  };

  const isFunctionType = (type: Type): boolean => {
    if (type.flags & (TypeFlags.Any | TypeFlags.Unknown | TypeFlags.Never)) {
      return false;
    }
    if (type.isUnionType()) {
      return (
        type.getTypes().length > 0 &&
        type.getTypes().every((member) => isFunctionType(member))
      );
    }
    return type.getCallSignatures().length > 0;
  };

  const isRecordOrStructType = (type: Type): boolean => {
    if (
      type.flags &
      (TypeFlags.Any |
        TypeFlags.Unknown |
        TypeFlags.Never |
        TypeFlags.Void |
        TypeFlags.Undefined |
        TypeFlags.Null |
        TypeFlags.BooleanLike |
        TypeFlags.NumberLike |
        TypeFlags.StringLike |
        TypeFlags.BigIntLike |
        TypeFlags.ESSymbolLike)
    ) {
      return false;
    }
    const companion = companionForType(type);
    if (companion) {
      if (companion === "Record" || companion === "Struct") return true;
      if (
        companion in PIPELINE_COMPANION_CATALOG ||
        companion === "Number" ||
        companion === "Duration" ||
        companion === "DateTime" ||
        companion === "Boolean" ||
        companion === "String"
      ) {
        return false;
      }
    }
    if (type.isUnionType()) {
      return (
        type.getTypes().length > 0 &&
        type.getTypes().every((member) => isRecordOrStructType(member))
      );
    }
    if (type.isIntersectionType()) {
      return (
        type.getTypes().length > 0 &&
        type.getTypes().every((member) => isRecordOrStructType(member))
      );
    }
    if (
      checker.isArrayType(type) ||
      checker.isTupleType(type) ||
      /^(?:Readonly)?Array(?:<|$)/.test(checker.typeToString(type))
    )
      return false;
    if (type.getCallSignatures().length > 0) return false;
    return Boolean(type.flags & TypeFlags.Object);
  };

  return {
    isDateTimeType,
    companionForType,
    isSchemaType,
    isFunctionType,
    isRecordOrStructType,
  };
}
