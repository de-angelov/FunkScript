import {
  CompletionItemKind,
  type CompletionItem,
  type Position,
  type Range,
} from "vscode-languageserver/node";
import type { TypeNode } from "../ast/types.js";
import {
  PIPELINE_COMPANION_CATALOG,
  pipelineCompanionCandidates,
} from "../semantic/pipeline-catalog.js";
import { completeCatchArms } from "./catch-arms.js";
import {
  COMMON_JSX_PROPS,
  INTRINSIC_JSX_TAGS,
  detectJsxContext,
  type JsxCursorContext,
} from "./completion-jsx.js";
import {
  collectPascalCaseComponents,
  collectComponentProps,
} from "./completion-props.js";
import { escapeRegExp } from "../regex.js";
import {
  collectExportedSymbolsFromText,
  collectImportedSymbols,
  collectNamespaceImports,
  collectRecordBindingMembersFromText,
  collectSchemaMembersFromText,
  collectServiceMembersFromText,
  formatCompletionType,
  tryParse,
} from "./completion-text.js";
import type { IndexedDocument } from "./completion-types.js";
import { DOC_CATALOG, getAllDocKeywords } from "./docs.js";
import { ParsedDocumentCache } from "./parsed-documents.js";
import { createTextDocument, lineTextAt } from "./text-document.js";

export type { IndexedDocument } from "./completion-types.js";
export { detectJsxContext } from "./completion-jsx.js";

const PRIMARY_DISAMBIGUATION_MODULES = new Set([
  "Array",
  "Config",
  "DateTime",
  "Duration",
  "Effect",
  "HttpClientRequest",
  "HttpServerResponse",
  "Layer",
  "Option",
  "Record",
  "Result",
  "Schedule",
  "Schema",
  "Stream",
  "String",
]);

const DEFERRED_PIPELINE_CONSTRUCTORS: ReadonlyArray<{
  readonly name: string;
  readonly detail: string;
  readonly documentation: string;
}> = [
  {
    name: "sync",
    detail: "Deferred Effect.sync(() => expr)",
    documentation:
      "Wraps a synchronous expression in a lazy Effect thunk (`Effect<A>`).",
  },
  {
    name: "try",
    detail: "Deferred Effect.try(() => expr)",
    documentation:
      "Wraps a throwing synchronous expression in a lazy Effect (`Effect<A, UnknownException>`).",
  },
  {
    name: "promise",
    detail: "Deferred Effect.promise(() => expr)",
    documentation:
      "Wraps an infallible Promise-returning expression in a lazy Effect (`Effect<A>`).",
  },
  {
    name: "tryPromise",
    detail: "Deferred Effect.tryPromise(() => expr)",
    documentation:
      "Wraps a Promise-returning expression in a lazy Effect (`Effect<A, UnknownException>`).",
  },
  {
    name: "suspend",
    detail: "Deferred Effect.suspend(() => expr)",
    documentation:
      "Lazily evaluates and flattens an Effect-returning expression (`Effect<A, E, R>`).",
  },
  {
    name: "failSync",
    detail: "Deferred Effect.failSync(() => expr)",
    documentation:
      "Lazily computes an error value and fails on the Effect error channel (`Effect<never, E>`).",
  },
];

function isZeroArgumentFunctionType(type: TypeNode): boolean {
  if (type.kind === "ParenthesizedTypeNode")
    return isZeroArgumentFunctionType(type.typeNode);
  return type.kind === "FunctionTypeNode" && type.params.length === 0;
}

function thunkTakingFunctions(
  text: string,
  uri: string,
  cache: ParsedDocumentCache,
  exportedName?: string,
): Array<{ name: string; detail: string }> {
  const ast = tryParse(text, uri, cache);
  if (ast) {
    const candidates: Array<{ name: string; detail: string }> = [];
    for (const top of ast.body) {
      const decl = top.kind === "ExportDeclaration" ? top.declaration : top;
      if (
        decl.kind !== "BindingDeclaration" ||
        decl.id.kind !== "Identifier" ||
        (exportedName && decl.id.name !== exportedName) ||
        decl.init.kind !== "FunctionExpression"
      )
        continue;
      const parameter = decl.init.params[0];
      if (
        decl.init.params.length !== 1 ||
        !parameter?.typeAnnotation ||
        !isZeroArgumentFunctionType(parameter.typeAnnotation)
      )
        continue;
      candidates.push({
        name: decl.id.name,
        detail: `${decl.id.name}(${parameter.name.kind === "Identifier" ? parameter.name.name : "thunk"}: ${formatCompletionType(parameter.typeAnnotation)})`,
      });
    }
    return candidates;
  }

  // TypeScript declaration and source files can still provide useful thunk
  // signatures even though they are not FunkScript syntax.
  const candidates: Array<{ name: string; detail: string }> = [];
  const patterns = [
    /\bexport\s+(?:declare\s+)?function\s+([\p{ID_Start}_$][\p{ID_Continue}$]*)\s*\(\s*[\p{ID_Start}_$][\p{ID_Continue}$]*\s*:\s*\(\s*\)\s*=>/gu,
    /\bexport\s+(?:declare\s+)?const\s+([\p{ID_Start}_$][\p{ID_Continue}$]*)\s*:\s*\(\s*[\p{ID_Start}_$][\p{ID_Continue}$]*\s*:\s*\(\s*\)\s*=>/gu,
    /\bexport\s+const\s+([\p{ID_Start}_$][\p{ID_Continue}$]*)\s*=\s*\(\s*[\p{ID_Start}_$][\p{ID_Continue}$]*\s*:\s*\(\s*\)\s*=>/gu,
  ];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const name = match[1];
      if (name && (!exportedName || name === exportedName))
        candidates.push({ name, detail: `${name}(thunk: () => …)` });
    }
  }
  return candidates;
}

function makeItemAdder(
  prefix: string,
  range: Range,
  items: Map<string, CompletionItem>,
  exclude?: string,
) {
  return (
    label: string,
    kind: CompletionItemKind,
    detail: string,
    documentation?: string,
    sortPrefix = "",
  ) => {
    if (prefix && !label.toLowerCase().startsWith(prefix.toLowerCase())) return;
    if (exclude && label === exclude) return;
    items.set(label, {
      label,
      kind,
      detail,
      ...(documentation ? { documentation } : {}),
      textEdit: { range, newText: label },
      sortText: `${sortPrefix}${label.toLowerCase()}`,
    });
  };
}

function sortCompletionItems(
  items: Map<string, CompletionItem>,
): CompletionItem[] {
  return [...items.values()].sort(
    (a, b) =>
      String(a.sortText).localeCompare(String(b.sortText)) ||
      a.label.localeCompare(b.label),
  );
}

/** Builds completion candidates from the current open workspace snapshot. */
export function complete(
  source: string,
  uri: string,
  position: Position,
  documents: IndexedDocument[],
  pipelineAnalysis?: { source: string; inputs: Array<[number, string]> },
  cache?: ParsedDocumentCache,
): CompletionItem[] {
  const parsedCache = cache ?? new ParsedDocumentCache();
  const isFunx = uri.endsWith(".funx");
  const doc = createTextDocument(source, uri);
  const line = lineTextAt(doc, position.line) ?? "";
  const before = line.slice(0, position.character);
  const priorSource = doc.getText({
    start: { line: 0, character: 0 },
    end: position,
  });
  const jsxCtx: JsxCursorContext = isFunx
    ? detectJsxContext(priorSource)
    : { kind: "normal" };

  if (isFunx && jsxCtx.kind === "non-jsx") {
    return [];
  }

  if (isFunx && jsxCtx.kind === "jsx-open-tag") {
    const items = new Map<string, CompletionItem>();
    const range: Range = {
      start: {
        line: position.line,
        character: position.character - jsxCtx.prefix.length,
      },
      end: position,
    };
    const add = makeItemAdder(jsxCtx.prefix, range, items);
    for (const comp of collectPascalCaseComponents(
      priorSource,
      source,
      uri,
      documents,
    )) {
      add(comp, CompletionItemKind.Function, "JSX component", undefined, "0-");
    }
    for (const tag of INTRINSIC_JSX_TAGS) {
      add(tag, CompletionItemKind.Property, "JSX element", undefined, "1-");
    }
    return sortCompletionItems(items);
  }

  if (isFunx && jsxCtx.kind === "jsx-close-tag") {
    const items = new Map<string, CompletionItem>();
    const range: Range = {
      start: {
        line: position.line,
        character: position.character - jsxCtx.prefix.length,
      },
      end: position,
    };
    const add = makeItemAdder(jsxCtx.prefix, range, items);
    if (jsxCtx.expectedTag) {
      add(jsxCtx.expectedTag, CompletionItemKind.Property, "Closing JSX tag");
    }
    return [...items.values()];
  }

  if (isFunx && jsxCtx.kind === "jsx-attribute") {
    const items = new Map<string, CompletionItem>();
    const range: Range = {
      start: {
        line: position.line,
        character: position.character - jsxCtx.prefix.length,
      },
      end: position,
    };
    const add = makeItemAdder(jsxCtx.prefix, range, items);
    for (const prop of collectComponentProps(
      source,
      uri,
      jsxCtx.tagName,
      documents,
      parsedCache,
    )) {
      if (jsxCtx.usedAttrs.has(prop.name)) continue;
      add(
        prop.name,
        CompletionItemKind.Property,
        prop.type,
        `${jsxCtx.tagName} prop`,
        "0-",
      );
    }
    for (const common of COMMON_JSX_PROPS) {
      if (jsxCtx.usedAttrs.has(common) || items.has(common)) continue;
      add(
        common,
        CompletionItemKind.Property,
        "JSX attribute",
        undefined,
        "1-",
      );
    }
    return sortCompletionItems(items);
  }

  const isJsxMemberTag = isFunx && jsxCtx.kind === "jsx-member-tag";
  const match = before.match(/[\p{ID_Continue}$.-]*$/u);
  const typedPrefix = match?.[0] ?? "";
  const deferredPipelineContext =
    !isJsxMemberTag && /\|>>\s*(?:[\p{ID_Continue}$.]*)$/u.test(before);
  const pipelineContext =
    !isJsxMemberTag &&
    !deferredPipelineContext &&
    /\|>\s*(?:[\p{ID_Continue}$.]*)$/u.test(before);
  const member = isJsxMemberTag
    ? jsxCtx.objectName
    : !deferredPipelineContext && !pipelineContext
      ? /([\p{ID_Start}_$][\p{ID_Continue}$]*)\.$/u.exec(before)?.[1]
      : undefined;
  const prefix = isJsxMemberTag ? jsxCtx.prefix : member ? "" : typedPrefix;
  const start = position.character - prefix.length;
  const range: Range = {
    start: { line: position.line, character: start },
    end: position,
  };
  if (
    !isJsxMemberTag &&
    !member &&
    !deferredPipelineContext &&
    !pipelineContext
  ) {
    const catchArmItems = completeCatchArms(
      source,
      uri,
      position,
      range,
      prefix,
      documents,
      parsedCache,
    );
    if (catchArmItems) return catchArmItems;
  }
  const items = new Map<string, CompletionItem>();
  const add = makeItemAdder(prefix, range, items, member);

  if (member) {
    for (const item of collectSchemaMembersFromText(
      source,
      uri,
      member,
      parsedCache,
    )) {
      add(item.name, item.kind, item.detail);
    }
    for (const svcMethod of collectServiceMembersFromText(
      source,
      uri,
      member,
      parsedCache,
    )) {
      add(
        svcMethod.name,
        CompletionItemKind.Method,
        svcMethod.detail,
        `${member}.${svcMethod.name}`,
      );
    }
    for (const recField of collectRecordBindingMembersFromText(
      source,
      uri,
      member,
      parsedCache,
    )) {
      add(recField.name, recField.kind, recField.detail);
    }

    const importedTarget = collectImportedSymbols(source, uri, documents).get(
      member,
    );
    if (importedTarget) {
      for (const svcMethod of collectServiceMembersFromText(
        importedTarget.doc.text,
        importedTarget.doc.uri,
        importedTarget.exportedName,
        parsedCache,
      )) {
        add(
          svcMethod.name,
          CompletionItemKind.Method,
          svcMethod.detail,
          `${member}.${svcMethod.name} (from ${importedTarget.modulePath})`,
        );
      }
      for (const item of collectSchemaMembersFromText(
        importedTarget.doc.text,
        importedTarget.doc.uri,
        importedTarget.exportedName,
        parsedCache,
      )) {
        add(item.name, item.kind, item.detail);
      }
      for (const recField of collectRecordBindingMembersFromText(
        importedTarget.doc.text,
        importedTarget.doc.uri,
        importedTarget.exportedName,
        parsedCache,
      )) {
        add(
          recField.name,
          recField.kind,
          recField.detail,
          `${member}.${recField.name} (from ${importedTarget.modulePath})`,
        );
      }
    }

    const namespaceTarget = collectNamespaceImports(source, uri, documents).get(
      member,
    );
    if (namespaceTarget) {
      for (const exp of collectExportedSymbolsFromText(
        namespaceTarget.doc.text,
        namespaceTarget.doc.uri,
        parsedCache,
      )) {
        add(
          exp.name,
          exp.kind,
          exp.detail,
          `${member}.${exp.name} (from ${namespaceTarget.modulePath})`,
        );
      }
    }

    if (member === "Effect") {
      for (const key of getAllDocKeywords().filter((key) =>
        key.startsWith("Effect."),
      )) {
        const doc = DOC_CATALOG[key];
        if (!doc) continue;
        add(
          key.slice(7),
          CompletionItemKind.Function,
          doc.signature,
          doc.summary,
        );
      }
    }
  } else {
    const visible = new Set<string>();
    for (const doc of documents) {
      if (doc.uri === uri) {
        for (const found of priorSource.matchAll(
          /^\s*(?!export\s)(?:(?:mut|tailrec)\s+)?((?!\p{Lu})[\p{ID_Start}_$][\p{ID_Continue}$]*)\s*(?:=|:|<)/gmu,
        ))
          if (found[1]) visible.add(found[1]);
        for (const found of doc.text.matchAll(
          /^\s*export\s+(?:(?:schema|error|service|tailrec)\s+)?([\p{ID_Start}_$][\p{ID_Continue}$]*)\s*(?:=|\(|:|<)/gmu,
        ))
          if (found[1]) visible.add(found[1]);
        for (const found of doc.text.matchAll(
          /\b(?:export\s+)?(?:schema|error|service)\s+([\p{Lu}][\p{ID_Continue}$]*)/gu,
        ))
          if (found[1]) visible.add(found[1]);
      } else {
        const base = doc.uri
          .replace(/\.(funx?|tsx?)$/, "")
          .split(/[\\/]/)
          .pop();
        if (
          base &&
          new RegExp(
            `from\\s+["'][^"']*${escapeRegExp(base)}(?:\\.(?:funx?|tsx?))?["']`,
          ).test(source)
        ) {
          for (const found of doc.text.matchAll(
            /^\s*export\s+(?:(?:schema|error|service|tailrec)\s+)?([\p{ID_Start}_$][\p{ID_Continue}$]*)/gmu,
          ))
            if (found[1]) visible.add(found[1]);
        }
      }
    }
    if (!deferredPipelineContext) {
      for (const name of visible)
        add(name, CompletionItemKind.Variable, "Workspace symbol");
      add("Effect", CompletionItemKind.Module, "Effect API namespace");
      for (const [name, doc] of Object.entries(DOC_CATALOG)) {
        if (doc.category === "effect" && !pipelineContext) continue;
        add(
          name,
          doc.category === "keyword"
            ? CompletionItemKind.Keyword
            : doc.category === "effect"
              ? CompletionItemKind.Function
              : CompletionItemKind.Class,
          doc.signature,
          doc.summary,
        );
      }
    }
    if (deferredPipelineContext) {
      for (const ctor of DEFERRED_PIPELINE_CONSTRUCTORS) {
        const label = typedPrefix.startsWith("Effect.")
          ? `Effect.${ctor.name}`
          : ctor.name;
        if (
          typedPrefix &&
          !label.toLowerCase().startsWith(typedPrefix.toLowerCase())
        )
          continue;
        items.set(label, {
          label,
          kind: CompletionItemKind.Function,
          detail: ctor.detail,
          documentation: ctor.documentation,
          textEdit: { range, newText: label },
          sortText: `0-${label.toLowerCase()}`,
        });
      }
      const thunkFunctions = new Map<string, string>();
      for (const candidate of thunkTakingFunctions(source, uri, parsedCache))
        thunkFunctions.set(candidate.name, candidate.detail);
      for (const [localName, imported] of collectImportedSymbols(
        source,
        uri,
        documents,
      )) {
        const exported = thunkTakingFunctions(
          imported.doc.text,
          imported.doc.uri,
          parsedCache,
          imported.exportedName,
        )[0];
        if (exported)
          thunkFunctions.set(
            localName,
            `${localName} (from ${imported.modulePath}) — ${exported.detail}`,
          );
      }
      for (const [namespace, imported] of collectNamespaceImports(
        source,
        uri,
        documents,
      )) {
        for (const exported of thunkTakingFunctions(
          imported.doc.text,
          imported.doc.uri,
          parsedCache,
        )) {
          const label = `${namespace}.${exported.name}`;
          thunkFunctions.set(
            label,
            `${label} (from ${imported.modulePath}) — ${exported.detail}`,
          );
        }
      }
      for (const [name, detail] of thunkFunctions) {
        if (name.startsWith("Effect.")) continue;
        add(
          name,
          CompletionItemKind.Function,
          detail,
          "Accepts a zero-argument thunk, so it can be used after |>>.",
          "0-",
        );
      }
    }
    if (pipelineContext) {
      const pipeOffset = priorSource.lastIndexOf("|>");
      const cachedPrefixMatches =
        pipelineAnalysis &&
        pipeOffset >= 0 &&
        pipelineAnalysis.source.slice(0, pipeOffset).trimEnd() ===
          priorSource.slice(0, pipeOffset).trimEnd();
      let inputCompanion: string | undefined;
      if (cachedPrefixMatches) {
        const cachedPipe = pipelineAnalysis.source.indexOf("|>", pipeOffset);
        let stageOffset = cachedPipe + 2;
        while (/\s/.test(pipelineAnalysis.source[stageOffset] ?? ""))
          stageOffset++;
        inputCompanion = pipelineAnalysis.inputs.find(
          ([offset]) => offset === stageOffset,
        )?.[1];
      }
      if (inputCompanion && inputCompanion in PIPELINE_COMPANION_CATALOG) {
        for (const operation of PIPELINE_COMPANION_CATALOG[
          inputCompanion as keyof typeof PIPELINE_COMPANION_CATALOG
        ]) {
          if (
            typedPrefix &&
            !operation.toLowerCase().startsWith(typedPrefix.toLowerCase())
          )
            continue;
          const doc = DOC_CATALOG[`${inputCompanion}.${operation}`];
          items.set(operation, {
            label: operation,
            kind: CompletionItemKind.Function,
            detail: doc
              ? `${inputCompanion} pipeline operation — ${doc.signature}`
              : `${inputCompanion} pipeline operation`,
            documentation: doc
              ? `${doc.summary}\n\nSelected from pipeline input type (${inputCompanion}); compiles to \`${inputCompanion}.${operation}\`.`
              : `Selected from the pipeline input type (${inputCompanion}); compiles to \`${inputCompanion}.${operation}\`.`,
            textEdit: { range, newText: operation },
            sortText: `0-${operation.toLowerCase()}`,
          });
        }
      } else {
        const operations = new Set(
          Object.values(PIPELINE_COMPANION_CATALOG).flat(),
        );
        for (const operation of operations) {
          if (
            typedPrefix &&
            !operation.toLowerCase().startsWith(typedPrefix.toLowerCase())
          )
            continue;
          const candidates = pipelineCompanionCandidates(operation);
          if (candidates.length === 1) {
            const module = candidates[0];
            items.set(operation, {
              label: operation,
              kind: CompletionItemKind.Function,
              detail: `${module} pipeline operation`,
              documentation: `Unambiguous bare pipeline stage; compiles to \`${module}.${operation}\`.`,
              textEdit: { range, newText: operation },
              sortText: `0-${operation.toLowerCase()}`,
            });
            continue;
          }
          if (candidates.length < 2) continue;
          for (const module of candidates) {
            const label = `${module}.${operation}`;
            if (!typedPrefix && !PRIMARY_DISAMBIGUATION_MODULES.has(module))
              continue;
            if (
              typedPrefix &&
              !label.toLowerCase().startsWith(typedPrefix.toLowerCase()) &&
              !operation.toLowerCase().startsWith(typedPrefix.toLowerCase())
            )
              continue;
            items.set(label, {
              label,
              kind: CompletionItemKind.Function,
              detail: `Explicit pipeline stage — ${operation} is shared by ${candidates.join(", ")}`,
              documentation: `Use \`${label}(...)\` to avoid an ambiguous bare pipeline stage.`,
              textEdit: { range, newText: label },
              sortText: `0-${label.toLowerCase()}`,
            });
          }
        }
      }
    }
  }
  return sortCompletionItems(items);
}
