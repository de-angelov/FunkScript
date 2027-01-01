import * as ts from "typescript71/ast";
import {
  SymbolFlags,
  TypeFlags,
  type Checker,
  type Symbol as TypeScriptSymbol,
  type Type,
} from "typescript71/sync";
import { PIPELINE_COMPANION_CATALOG } from "../../semantic/pipeline-catalog.js";

const PRIMITIVE_NON_OBJECT_FLAGS =
  TypeFlags.Any |
  TypeFlags.Unknown |
  TypeFlags.Never |
  TypeFlags.Void |
  TypeFlags.Undefined |
  TypeFlags.Null |
  TypeFlags.BooleanLike |
  TypeFlags.NumberLike |
  TypeFlags.StringLike |
  TypeFlags.BigIntLike |
  TypeFlags.ESSymbolLike;

const companionMemberCache = new WeakMap<
  ts.SourceFile,
  Map<string, TypeScriptSymbol | undefined>
>();

export function resolveCompanionMember(
  checker: Checker,
  sourceFile: ts.SourceFile,
  moduleName: string,
  memberName: string,
  options?: { allowTypeSymbol?: boolean; ignoreLib?: boolean },
): TypeScriptSymbol | undefined {
  let fileCache = companionMemberCache.get(sourceFile);
  if (!fileCache) {
    fileCache = new Map();
    companionMemberCache.set(sourceFile, fileCache);
  }
  const key = `${moduleName}\0${memberName}\0${options?.allowTypeSymbol ? 1 : 0}${options?.ignoreLib ? 1 : 0}`;
  if (fileCache.has(key)) return fileCache.get(key);
  const sym =
    checker.resolveName(
      moduleName,
      SymbolFlags.Value | SymbolFlags.Namespace,
      sourceFile,
      false,
    ) ??
    (options?.allowTypeSymbol
      ? checker.resolveName(moduleName, SymbolFlags.Type, sourceFile, false)
      : undefined);
  if (!sym) {
    fileCache.set(key, undefined);
    return undefined;
  }
  if (options?.ignoreLib) {
    const declPath = sym.declarations[0]?.path ?? "";
    if (/lib\.[^/\\]+\.d\.ts$/.test(declPath)) {
      fileCache.set(key, undefined);
      return undefined;
    }
  }
  const symType = checker.getTypeOfSymbolAtLocation(sym, sourceFile);
  const result =
    checker.getPropertyOfType(symType, memberName) ??
    sym.getExports().get(ts.escapeLeadingUnderscores(memberName));
  fileCache.set(key, result);
  return result;
}

export function classifyTypes(checker: Checker, sourceFile: ts.SourceFile) {
  const printedCache = new Map<number, string>();
  const aliasSymbolCache = new Map<number, TypeScriptSymbol | undefined>();
  const symbolCache = new Map<number, TypeScriptSymbol | undefined>();
  const schemaCache = new Map<number, boolean>();
  const dateTimeCache = new Map<number, boolean>();
  const companionCache = new Map<number, string | undefined>();
  const functionCache = new Map<number, boolean>();
  const recordOrStructCache = new Map<number, boolean>();

  const getPrinted = (type: Type): string => {
    let val = printedCache.get(type.id);
    if (val === undefined) {
      val = checker.typeToString(type);
      printedCache.set(type.id, val);
    }
    return val;
  };
  const getAliasSym = (type: Type): TypeScriptSymbol | undefined => {
    if (aliasSymbolCache.has(type.id)) return aliasSymbolCache.get(type.id);
    const val = type.getAliasSymbol();
    aliasSymbolCache.set(type.id, val);
    return val;
  };
  const getSym = (type: Type): TypeScriptSymbol | undefined => {
    if (symbolCache.has(type.id)) return symbolCache.get(type.id);
    const val = type.getSymbol();
    symbolCache.set(type.id, val);
    return val;
  };

  const isSchemaType = (type: Type): boolean => {
    if (type.flags & PRIMITIVE_NON_OBJECT_FLAGS) return false;
    const cached = schemaCache.get(type.id);
    if (cached !== undefined) return cached;
    let res = false;
    if (
      checker.getPropertyOfType(type, "ast") &&
      checker.getPropertyOfType(type, "Type")
    ) {
      res = true;
    } else {
      const printed = getPrinted(type);
      res = /^Schema(?:<|$)/.test(printed) || /^Struct(?:<|$)/.test(printed);
    }
    schemaCache.set(type.id, res);
    return res;
  };

  const isDateTimeType = (type: Type): boolean => {
    if (type.flags & PRIMITIVE_NON_OBJECT_FLAGS) return false;
    const cached = dateTimeCache.get(type.id);
    if (cached !== undefined) return cached;
    const name = getAliasSym(type)?.name ?? getSym(type)?.name;
    let res = false;
    if (
      name === "DateTime" ||
      name === "Utc" ||
      name === "Zoned" ||
      name === "TimeZone"
    ) {
      res = true;
    } else {
      const printed = getPrinted(type);
      if (/^DateTime(?:<|$)/.test(printed) || /^Utc(?:<|$)/.test(printed)) {
        res = true;
      } else {
        const decl = getSym(type)?.declarations[0];
        const fileName = decl?.path ?? "";
        res = /DateTime(?:\.d)?\.ts$/.test(fileName);
      }
    }
    dateTimeCache.set(type.id, res);
    return res;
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
    seen = new Set<number>(),
  ): string | undefined => {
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
    // Fast path for primitives: zero IPC calls!
    if (type.flags & TypeFlags.NumberLike) return "Number";
    if (type.flags & TypeFlags.StringLike) return "String";
    if (type.flags & TypeFlags.BooleanLike) return "Boolean";

    if (seen.size === 0 && companionCache.has(type.id)) {
      return companionCache.get(type.id);
    }
    if (seen.has(type.id)) return undefined;
    seen.add(type.id);

    const compute = (): string | undefined => {
      if (isSchemaType(type)) return "Schema";
      if (type.flags & TypeFlags.TypeParameter) {
        const constraint = checker.getBaseConstraintOfType(type);
        return constraint ? companionForType(constraint, seen) : undefined;
      }
      const aliasName = getAliasSym(type)?.name;
      if (aliasName === "Option") return "Option";
      if (aliasName === "Result") return "Result";
      if (aliasName === "Effect") return "Effect";
      if (type.isUnionType()) {
        const tag = checker.getPropertyOfType(type, "_tag");
        if (tag) {
          const tagType = checker.getTypeOfSymbolAtLocation(tag, sourceFile);
          const tagNames = new Set(
            (tagType.isUnionType() ? tagType.getTypes() : [tagType]).flatMap(
              (member) => (member.isStringLiteralType() ? [member.value] : []),
            ),
          );
          if (
            tagNames.has("None") &&
            tagNames.has("Some") &&
            tagNames.size === 2
          )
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
        for (const member of type.getTypes()) {
          const memberCompanion = companionForType(member, seen);
          if (isKnownCompanion(memberCompanion)) return memberCompanion;
        }
      }
      const printed = getPrinted(type);
      // Effect v4 APIs may print aliased or namespace-qualified types as
      // `Effect.Effect<...>`, `Option.Option<...>`, `Stream.Stream<...>`, etc.
      const qualifiedMatch =
        /^(?:([A-Za-z0-9_]+)\.)?([A-Za-z0-9_]+)(?:<|$)/.exec(printed);
      const qualifiedModule = qualifiedMatch?.[2];
      if (
        qualifiedModule &&
        qualifiedModule in PIPELINE_COMPANION_CATALOG &&
        (!qualifiedMatch[1] || qualifiedMatch[1] === qualifiedModule)
      ) {
        return qualifiedModule;
      }
      if (
        checker.isArrayType(type) ||
        checker.isTupleType(type) ||
        /^(?:Array\.)?(?:NonEmpty)?(?:Readonly)?Array(?:<|$)/.test(printed)
      )
        return "Array";
      if (isDateTimeType(type)) return "DateTime";

      const symbol = getAliasSym(type) ?? getSym(type);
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

    const result = compute();
    if (seen.size === 1) companionCache.set(type.id, result);
    return result;
  };

  const isFunctionType = (type: Type): boolean => {
    if (type.flags & PRIMITIVE_NON_OBJECT_FLAGS) return false;
    const cached = functionCache.get(type.id);
    if (cached !== undefined) return cached;
    const res = type.isUnionType()
      ? type.getTypes().length > 0 &&
        type.getTypes().every((member) => isFunctionType(member))
      : type.getCallSignatures().length > 0;
    functionCache.set(type.id, res);
    return res;
  };

  const isRecordOrStructType = (type: Type): boolean => {
    if (type.flags & PRIMITIVE_NON_OBJECT_FLAGS) {
      return false;
    }
    const cached = recordOrStructCache.get(type.id);
    if (cached !== undefined) return cached;
    const compute = (): boolean => {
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
        /^(?:Readonly)?Array(?:<|$)/.test(getPrinted(type))
      )
        return false;
      if (type.getCallSignatures().length > 0) return false;
      return Boolean(type.flags & TypeFlags.Object);
    };
    const res = compute();
    recordOrStructCache.set(type.id, res);
    return res;
  };

  return {
    isDateTimeType,
    companionForType,
    isSchemaType,
    isFunctionType,
    isRecordOrStructType,
  };
}
