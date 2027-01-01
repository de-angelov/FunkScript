import { COMPANION_IMPORT_SOURCE } from "../semantic/pipeline-catalog.js";
import type { Identifier, Program, UpperIdentifier } from "../ast/types.js";
import { emitRuntimeHelpers, runtimeHelperImports } from "./runtime-helpers.js";

export interface HeaderImportsContext {
  program?: Program | undefined;
  bodyParts: string[];
  modularEffectImports: boolean;
  effectImports: ReadonlySet<string>;
  esToolkitImports: ReadonlySet<string>;
  userImportBindings: ReadonlySet<string>;
  userEffectBindings: ReadonlySet<string>;
  userEsToolkitBindings: ReadonlySet<string>;
  needsCheckedRecordDecoder: boolean;
  checkedCallbackKinds: ReadonlySet<string>;
  needsTsPattern: boolean;
  mutativeName?: string | undefined;
  mutativeCastDraftName?: string | undefined;
  jsInteropName?: string | undefined;
  needsFromNullishOrElse: boolean;
  needsFromNullishOr: boolean;
  needsOptionTry: boolean;
  needsWithDefault: boolean;
  needsCallableSchema: boolean;
  debugConsole?: string | undefined;
  needsOptionalProperty: boolean;
  needsReferenceEquality: boolean;
  emitIdentifier(identifier: Identifier | UpperIdentifier): string;
}

/**
 * Emit generated import headers and inline runtime helpers, merging compatible
 * generated imports into existing user import declarations when possible.
 */
export function emitHeaderImports(ctx: HeaderImportsContext): string {
  let header = "";
  const generatedEffectImports = Array.from(ctx.effectImports).filter(
    (name) => {
      const asMatch = /^(.+?)\s+as\s+(.+)$/.exec(name);
      const originalName = asMatch?.[1] ?? name;
      const localName = asMatch?.[2] ?? name;
      const source = COMPANION_IMPORT_SOURCE[originalName];
      if (source) return !ctx.userImportBindings.has(localName);
      return !ctx.userEffectBindings.has(localName);
    },
  );
  // Generated imports stay in the header, preserving their module evaluation
  // order. Compatible user bindings can share that existing import.
  const mergeNamedImport = (source: string, names: string[]): string[] => {
    if (ctx.modularEffectImports) return names;
    const decl = ctx.program?.body.find(
      (item) =>
        item.kind === "ImportDeclaration" &&
        (item.source.raw === JSON.stringify(source) ||
          item.source.raw === `'${source}'`) &&
        !item.isSideEffect &&
        !item.isTypeOnly &&
        !item.defaultBinding &&
        !item.namespaceBinding &&
        item.specifiers.length > 0,
    );
    if (!decl || decl.kind !== "ImportDeclaration") return names;
    const index = ctx.program!.body.indexOf(decl);
    ctx.bodyParts[index] = "";
    const userNames = decl.specifiers.map((spec) => {
      const specName =
        spec.imported.name === spec.local.name
          ? ctx.emitIdentifier(spec.local)
          : `${ctx.emitIdentifier(spec.imported)} as ${ctx.emitIdentifier(spec.local)}`;
      return `${spec.isTypeOnly ? "type " : ""}${specName}`;
    });
    const seen = new Set(userNames.map((name) => name.replace(/^type /, "")));
    const uniqueNames = names.filter((name) => {
      if (seen.has(name)) return false;
      seen.add(name);
      return true;
    });
    return [...userNames, ...uniqueNames];
  };
  if (generatedEffectImports.length > 0) {
    if (ctx.modularEffectImports) {
      for (const name of generatedEffectImports.sort()) {
        const asMatch = /^(.+?)\s+as\s+(.+)$/.exec(name);
        const moduleName = asMatch?.[1] ?? name;
        const localName = asMatch?.[2] ?? name;
        const source = COMPANION_IMPORT_SOURCE[moduleName];
        if (moduleName === "pipe") {
          const spec =
            localName === moduleName ? "pipe" : `pipe as ${localName}`;
          header += `import { ${spec} } from "effect/Function";\n`;
        } else if (source) {
          const spec =
            localName === moduleName
              ? moduleName
              : `${moduleName} as ${localName}`;
          header += `import { ${spec} } from ${JSON.stringify(source)};\n`;
        } else {
          header += `import * as ${localName} from "effect/${moduleName}";\n`;
        }
      }
    } else {
      const bySource = new Map<string, string[]>();
      for (const name of generatedEffectImports.sort()) {
        const asMatch = /^(.+?)\s+as\s+(.+)$/.exec(name);
        const moduleName = asMatch?.[1] ?? name;
        const source = COMPANION_IMPORT_SOURCE[moduleName] ?? "effect";
        const list = bySource.get(source) ?? [];
        list.push(name);
        bySource.set(source, list);
      }
      for (const source of [...bySource.keys()].sort()) {
        const names = bySource.get(source)!;
        const combined = mergeNamedImport(source, names);
        header += `import { ${combined.join(", ")} } from ${JSON.stringify(source)};\n`;
      }
    }
  }
  const generatedEsToolkitImports = Array.from(ctx.esToolkitImports)
    .filter((name) => !ctx.userEsToolkitBindings.has(name))
    .map((name) => (name === "slug" ? "kebabCase as slug" : name))
    .sort((a, b) => a.localeCompare(b));
  if (generatedEsToolkitImports.length > 0) {
    const combined = mergeNamedImport("es-toolkit", generatedEsToolkitImports);
    header += `import { ${combined.join(", ")} } from "es-toolkit";\n`;
  }
  if (ctx.needsCheckedRecordDecoder) {
    const helpers = ["decodeCheckedRecord as $funkscriptDecodeCheckedRecord"];
    if (ctx.checkedCallbackKinds.has("sync"))
      helpers.push("checkedSync as $funkscriptCheckedSync");
    if (ctx.checkedCallbackKinds.has("void"))
      helpers.push("checkedSyncVoid as $funkscriptCheckedSyncVoid");
    if (ctx.checkedCallbackKinds.has("promise"))
      helpers.push("checkedPromise as $funkscriptCheckedPromise");
    if (ctx.checkedCallbackKinds.has("effect"))
      helpers.push(
        "checkedEffect as $funkscriptCheckedEffect",
        "type CallbackBoundaryError as $funkscriptCallbackBoundaryError",
      );
    header += `import { ${helpers.join(", ")} } from "funkscript/callback";\n`;
  }
  if (ctx.needsTsPattern) {
    header += `import { match, P } from "ts-pattern";\n`;
  }
  if (ctx.mutativeName || ctx.mutativeCastDraftName) {
    const specs: string[] = [];
    if (ctx.mutativeName) {
      specs.push(
        ctx.mutativeName === "create"
          ? "create"
          : `create as ${ctx.mutativeName}`,
      );
    }
    if (ctx.mutativeCastDraftName) {
      specs.push(
        ctx.mutativeCastDraftName === "castDraft"
          ? "castDraft"
          : `castDraft as ${ctx.mutativeCastDraftName}`,
      );
    }
    header += `import { ${specs.join(", ")} } from "mutative";\n`;
  }
  if (ctx.jsInteropName) {
    header += `import { jsInterop as ${ctx.jsInteropName} } from "funkscript/js";\n`;
  }
  const runtimeHelpers = runtimeHelperImports({
    fromNullishOrElse: ctx.needsFromNullishOrElse,
    fromNullishOr: ctx.needsFromNullishOr,
    optionTry: ctx.needsOptionTry,
    withDefault: ctx.needsWithDefault,
  });
  if (ctx.needsCallableSchema)
    runtimeHelpers.push("callableSchema as $funkscriptCallableSchema");
  if (ctx.debugConsole)
    runtimeHelpers.push(`hostConsole as ${ctx.debugConsole}`);
  if (runtimeHelpers.length > 0) {
    header += `import { ${runtimeHelpers.join(", ")} } from "funkscript/runtime";\n`;
  }
  if (ctx.needsOptionalProperty) {
    header += `import { optionalProperty as $funkscriptOptionalProperty } from "funkscript/record";\n`;
  }
  header += emitRuntimeHelpers({
    referenceEquality: ctx.needsReferenceEquality,
  });

  if (header.length > 0) {
    header += "\n";
  }

  return header;
}
