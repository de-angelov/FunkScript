import { createRequire } from "node:module";
import * as path from "node:path";
import * as ts from "typescript71/ast";
import {
  SignatureKind,
  SymbolFlags,
  TypeFlags,
  type Type,
} from "typescript71/sync";
import type {
  Program,
  RecordTypeNode,
  Span,
  TypeNode,
  TypeReferenceNode,
} from "../ast/types.js";
import { walkAst } from "../ast/walk.js";
import { renderImport } from "../emitter/imports.js";
import { createProbeTypes } from "./probe-types.js";
import { FunkScriptError } from "../errors.js";
import { RECORD_CONTRACT_BRAND } from "../semantic/record-contracts.js";
import { type TypeScriptCompilationContext } from "./typescript-context.js";
import {
  getActiveProbeSession,
  withTypeScript7Probe,
} from "./typescript7-probe.js";

/** Recover branded contracts from TypeScript declarations without changing JS props. */
export function resolvePackageRecordContracts(
  ast: Program,
  context: TypeScriptCompilationContext,
  known: ReadonlyMap<string, RecordTypeNode>,
): Map<string, RecordTypeNode> {
  const candidates = new Map<string, Span>();
  const usedTypeRefs = new Map<string, TypeReferenceNode>();
  walkAst(ast, (node) => {
    if (node.kind === "TypeReferenceNode") {
      if (!usedTypeRefs.has(node.name.name) || node.typeArgs?.length) {
        usedTypeRefs.set(node.name.name, node);
      }
    }
  });
  const sessionCache = getActiveProbeSession()?.packageContractCache;
  const fromFile = context.getNormalizedFilename();
  const fromDir = path.dirname(fromFile);
  let req: NodeRequire | undefined;
  const resolveImportCacheKey = (
    specifier: string,
    importedName: string,
  ): string | undefined => {
    if (!sessionCache) return undefined;
    if (specifier.startsWith(".")) {
      const target = path.resolve(fromDir, specifier);
      return `rel:${target}\0${importedName}`;
    }
    try {
      req ??= createRequire(fromFile);
      return `pkg:${req.resolve(specifier)}\0${importedName}`;
    } catch {
      return undefined;
    }
  };

  const cachedResult = new Map<string, RecordTypeNode>();
  const cacheKeys = new Map<string, string>();
  const imports: string[] = [];
  const importedLocals = new Set<string>();
  for (const item of ast.body) {
    if (item.kind !== "ImportDeclaration" || item.isSideEffect) continue;
    imports.push(renderImport(item));
    const firstPart = item.source.parts[0];
    const specifier =
      item.source.parts.length === 1 && firstPart?.kind === "StringRawPart"
        ? firstPart.value
        : undefined;
    for (const spec of item.specifiers) {
      importedLocals.add(spec.local.name);
      if (usedTypeRefs.has(spec.local.name) && !known.has(spec.local.name)) {
        const ref = usedTypeRefs.get(spec.local.name);
        const key =
          specifier && !ref?.typeArgs?.length
            ? resolveImportCacheKey(specifier, spec.imported.name)
            : undefined;
        if (key && sessionCache?.has(key)) {
          const hit = sessionCache.get(key);
          if (hit) cachedResult.set(spec.local.name, hit);
        } else {
          candidates.set(spec.local.name, spec.local.span);
          if (key) cacheKeys.set(spec.local.name, key);
        }
      }
    }
    if (item.defaultBinding) {
      importedLocals.add(item.defaultBinding.name);
      if (
        usedTypeRefs.has(item.defaultBinding.name) &&
        !known.has(item.defaultBinding.name)
      ) {
        const ref = usedTypeRefs.get(item.defaultBinding.name);
        const key =
          specifier && !ref?.typeArgs?.length
            ? resolveImportCacheKey(specifier, "default")
            : undefined;
        if (key && sessionCache?.has(key)) {
          const hit = sessionCache.get(key);
          if (hit) cachedResult.set(item.defaultBinding.name, hit);
        } else {
          candidates.set(item.defaultBinding.name, item.defaultBinding.span);
          if (key) cacheKeys.set(item.defaultBinding.name, key);
        }
      }
    }
    if (item.namespaceBinding) {
      importedLocals.add(item.namespaceBinding.name);
    }
  }
  if (!candidates.size) return cachedResult;
  const { renderProbeRef, effectImportLines } =
    createProbeTypes(importedLocals);
  const entries = [...candidates.entries()];
  const probes = entries.map(([name], index) => {
    const ref = usedTypeRefs.get(name);
    const rhs = ref ? renderProbeRef(ref) : name;
    return `type $funkscriptContractProbe${index} = ${rhs};`;
  });
  const source = [...effectImportLines(), ...imports, ...probes].join("\n");
  const probed =
    withTypeScript7Probe(context, source, (sourceFile, checker, _prog, api) => {
      const result = new Map<string, RecordTypeNode>();
      const matched: Array<{
        statement: ts.TypeAliasDeclaration;
        name: string;
        span: Span;
      }> = [];
      for (const statement of sourceFile.statements) {
        if (!ts.isTypeAliasDeclaration(statement)) continue;
        const match = /^\$funkscriptContractProbe(\d+)$/.exec(
          statement.name.text,
        );
        if (!match) continue;
        const entry = entries[Number(match[1])];
        if (!entry) continue;
        matched.push({ statement, name: entry[0], span: entry[1] });
      }
      if (matched.length === 0) return result;
      const types = checker.getTypeAtLocation(
        matched.map((item) => item.statement.type),
      );
      const propLists = api.batch(
        ...types.map((t) => checker.getPropertiesOfType.gen(t)),
      );
      for (let i = 0; i < matched.length; i++) {
        const { statement, name, span } = matched[i]!;
        const type = types[i]!;
        const brand = propLists[i]!.find((property) =>
          property.name.includes(RECORD_CONTRACT_BRAND),
        );
        if (!brand) {
          const key = cacheKeys.get(name);
          if (key) sessionCache?.set(key, null);
          continue;
        }
        const shape = (
          value: Type,
          seen: Set<number>,
          root = false,
        ): RecordTypeNode | undefined => {
          value = checker.getNonNullableType(value);
          if (
            seen.has(value.id) ||
            (!(value.flags & TypeFlags.Object) &&
              !value.isIntersectionType()) ||
            checker.isArrayType(value) ||
            checker.isTupleType(value) ||
            checker.getSignaturesOfType(value, SignatureKind.Call).length
          )
            return undefined;
          const next = new Set(seen).add(value.id);
          const fields = checker
            .getPropertiesOfType(value)
            .filter(
              (property) => !property.name.includes(RECORD_CONTRACT_BRAND),
            )
            .map((property) => {
              const propertyType = checker.getTypeOfSymbolAtLocation(
                property,
                statement,
              );
              const nested = shape(propertyType, next);
              const leaf: TypeNode = {
                kind: "TypeReferenceNode",
                name: { kind: "UpperIdentifier", name: "Unknown", span },
                span,
              };
              return {
                kind: "RecordTypeField" as const,
                name: {
                  kind: "Identifier" as const,
                  name: property.name,
                  span,
                },
                typeAnnotation: nested ?? leaf,
                optional: Boolean(property.flags & SymbolFlags.Optional),
                span,
              };
            });
          return root ||
            fields.some(
              (field) =>
                field.optional ||
                field.typeAnnotation.kind === "RecordTypeNode",
            )
            ? { kind: "RecordTypeNode", fields, span }
            : undefined;
        };
        const record = shape(type, new Set(), true);
        if (!record)
          throw new FunkScriptError(
            `Could not recover the optional fields of imported contract ${name}`,
            span,
          );
        result.set(name, record);
        const key = cacheKeys.get(name);
        if (key) sessionCache?.set(key, record);
      }
      return result;
    }) ?? new Map<string, RecordTypeNode>();
  for (const [k, v] of probed) cachedResult.set(k, v);
  return cachedResult;
}
