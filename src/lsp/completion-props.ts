import type { BindingDeclaration, Program, TypeNode } from "../ast/types.js";
import type { IndexedDocument } from "./completion-types.js";
import { escapeRegExp } from "../regex.js";
import {
  collectImportedSymbols,
  collectNamespaceImports,
  collectSchemaMembersFromText,
  formatCompletionType,
  tryParse,
} from "./completion-text.js";
import type { ParsedDocumentCache } from "./parsed-documents.js";
import { createTextDocument, lineRangeAt } from "./text-document.js";

function findBindingInProgram(
  program: Program,
  name: string,
): BindingDeclaration | null {
  for (const top of program.body) {
    const inner = top.kind === "ExportDeclaration" ? top.declaration : top;
    if (
      inner.kind === "BindingDeclaration" &&
      "name" in inner.id &&
      inner.id.name === name
    ) {
      return inner;
    }
  }
  return null;
}

function resolvePropsFromTypeNode(
  typeNode: TypeNode,
  ownerText: string,
  ownerUri: string,
  documents: IndexedDocument[],
  cache?: ParsedDocumentCache,
): Array<{ name: string; type: string }> {
  if (typeNode.kind === "RecordTypeNode") {
    return typeNode.fields.map((f) => ({
      name: f.name.name,
      type: formatCompletionType(f.typeAnnotation),
    }));
  }
  if (typeNode.kind === "TypeReferenceNode") {
    const schemaName = typeNode.name.name;
    const localFields = collectSchemaMembersFromText(
      ownerText,
      ownerUri,
      schemaName,
      cache,
    );
    if (localFields.length > 0) {
      return localFields.map((f) => ({ name: f.name, type: f.detail }));
    }
    const ownerImports = collectImportedSymbols(ownerText, ownerUri, documents);
    const importedSchema = ownerImports.get(schemaName);
    if (importedSchema) {
      return collectSchemaMembersFromText(
        importedSchema.doc.text,
        importedSchema.doc.uri,
        importedSchema.exportedName,
        cache,
      ).map((f) => ({ name: f.name, type: f.detail }));
    }
  }
  return [];
}

function resolveFunctionComponentProps(
  binding: BindingDeclaration,
  ownerText: string,
  ownerUri: string,
  documents: IndexedDocument[],
  cache?: ParsedDocumentCache,
): Array<{ name: string; type: string }> {
  if (binding.init.kind === "FunctionExpression") {
    const firstParam = binding.init.params[0];
    if (firstParam?.typeAnnotation) {
      return resolvePropsFromTypeNode(
        firstParam.typeAnnotation,
        ownerText,
        ownerUri,
        documents,
        cache,
      );
    }
  }
  if (binding.typeAnnotation?.kind === "FunctionTypeNode") {
    const firstParam = binding.typeAnnotation.params[0];
    if (firstParam?.typeAnnotation) {
      return resolvePropsFromTypeNode(
        firstParam.typeAnnotation,
        ownerText,
        ownerUri,
        documents,
        cache,
      );
    }
  }
  return [];
}

function parseCleanPrefixAst(
  source: string,
  uri: string,
  cache?: ParsedDocumentCache,
): Program | null {
  const direct = tryParse(source, uri, cache);
  if (direct) return direct;
  // When the user is mid-edit on a JSX tag, strip trailing lines until a clean AST parses
  const doc = createTextDocument(source, uri);
  for (let end = doc.lineCount - 1; end >= 1; end--) {
    const endRange = lineRangeAt(doc, end - 1);
    if (!endRange) continue;
    const candidate = doc.getText({
      start: { line: 0, character: 0 },
      end: endRange.end,
    });
    const parsed = tryParse(candidate, uri);
    if (parsed) return parsed;
  }
  return null;
}

export function collectComponentProps(
  source: string,
  uri: string,
  tagName: string,
  documents: IndexedDocument[],
  cache?: ParsedDocumentCache,
): Array<{ name: string; type: string }> {
  const dotIdx = tagName.indexOf(".");
  if (dotIdx !== -1) {
    const objName = tagName.slice(0, dotIdx);
    const propName = tagName.slice(dotIdx + 1);
    let ownerText = source;
    let ownerUri = uri;
    let targetObjName = objName;

    const imported = collectImportedSymbols(source, uri, documents).get(
      objName,
    );
    if (imported) {
      ownerText = imported.doc.text;
      ownerUri = imported.doc.uri;
      targetObjName = imported.exportedName;
    } else {
      const ns = collectNamespaceImports(source, uri, documents).get(objName);
      if (ns) {
        const nsAst = parseCleanPrefixAst(ns.doc.text, ns.doc.uri, cache);
        const memberBinding = nsAst
          ? findBindingInProgram(nsAst, propName)
          : null;
        if (memberBinding) {
          return resolveFunctionComponentProps(
            memberBinding,
            ns.doc.text,
            ns.doc.uri,
            documents,
            cache,
          );
        }
      }
    }

    const ast = parseCleanPrefixAst(ownerText, ownerUri, cache);
    const binding = ast ? findBindingInProgram(ast, targetObjName) : null;
    if (binding && binding.init.kind === "RecordExpression") {
      const field = binding.init.entries.find(
        (e) => e.kind === "FieldEntry" && e.key.name === propName,
      );
      if (
        field &&
        field.kind === "FieldEntry" &&
        field.value.kind === "FunctionExpression"
      ) {
        const firstParam = field.value.params[0];
        if (firstParam?.typeAnnotation) {
          return resolvePropsFromTypeNode(
            firstParam.typeAnnotation,
            ownerText,
            ownerUri,
            documents,
            cache,
          );
        }
      }
    }
    return [];
  }

  let ownerText = source;
  let ownerUri = uri;
  let targetName = tagName;

  const imported = collectImportedSymbols(source, uri, documents).get(tagName);
  if (imported) {
    ownerText = imported.doc.text;
    ownerUri = imported.doc.uri;
    targetName = imported.exportedName;
  }

  const ast = parseCleanPrefixAst(ownerText, ownerUri, cache);
  if (ast) {
    const binding = findBindingInProgram(ast, targetName);
    if (binding) {
      const props = resolveFunctionComponentProps(
        binding,
        ownerText,
        ownerUri,
        documents,
        cache,
      );
      if (props.length > 0) return props;
    }
  }

  // Regex fallback when AST parsing fails due to incomplete syntax
  const fnRe = new RegExp(
    `(?:^|\\n)\\s*(?:export\\s+)?${escapeRegExp(targetName)}\\s*(?::[^=\\n]+)?=\\s*\\(\\s*[\\p{ID_Start}_$][\\p{ID_Continue}$]*\\s*:\\s*([\\p{ID_Start}_$][\\p{ID_Continue}$]*|\\{[^}]*\\})\\s*\\)`,
    "u",
  );
  const fnMatch = fnRe.exec(ownerText);
  if (fnMatch) {
    const paramType = fnMatch[1].trim();
    if (paramType.startsWith("{")) {
      const fields: Array<{ name: string; type: string }> = [];
      for (const f of paramType
        .slice(1, -1)
        .matchAll(/([\p{ID_Start}_$][\p{ID_Continue}$]*)\s*:\s*([^,\n}]+)/gu)) {
        fields.push({ name: f[1], type: f[2].trim() });
      }
      return fields;
    }
    const schemaFields = collectSchemaMembersFromText(
      ownerText,
      ownerUri,
      paramType,
      cache,
    );
    if (schemaFields.length > 0) {
      return schemaFields.map((f) => ({ name: f.name, type: f.detail }));
    }
    const ownerImports = collectImportedSymbols(ownerText, ownerUri, documents);
    const importedSchema = ownerImports.get(paramType);
    if (importedSchema) {
      return collectSchemaMembersFromText(
        importedSchema.doc.text,
        importedSchema.doc.uri,
        importedSchema.exportedName,
        cache,
      ).map((f) => ({ name: f.name, type: f.detail }));
    }
  }

  return [];
}

export function collectPascalCaseComponents(
  priorSource: string,
  source: string,
  uri: string,
  documents: IndexedDocument[],
): Set<string> {
  const components = new Set<string>();
  const nonComponentDecls = new Set<string>();

  for (const found of source.matchAll(
    /\b(?:export\s+)?(?:schema|error|service)\s+([\p{Lu}][\p{ID_Continue}$]*)/gu,
  )) {
    nonComponentDecls.add(found[1]);
  }

  for (const found of priorSource.matchAll(
    /^\s*(?:export\s+)?(?:mut\s+)?([\p{Lu}][\p{ID_Continue}$]*)\s*(?:=|:)/gmu,
  )) {
    if (!nonComponentDecls.has(found[1])) {
      components.add(found[1]);
    }
  }

  for (const [localName, info] of collectImportedSymbols(
    source,
    uri,
    documents,
  )) {
    if (!/^\p{Lu}/u.test(localName)) continue;
    const isNonComponent = new RegExp(
      `\\bexport\\s+(?:schema|error|service)\\s+${escapeRegExp(info.exportedName)}\\b`,
    ).test(info.doc.text);
    if (!isNonComponent) {
      components.add(localName);
    }
  }

  for (const [nsName] of collectNamespaceImports(source, uri, documents)) {
    if (/^\p{Lu}/u.test(nsName)) {
      components.add(nsName);
    }
  }

  return components;
}
