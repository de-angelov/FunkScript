import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type {
  BindingDeclaration,
  ExportDeclaration,
  Expression,
  Program,
  SchemaDeclaration,
  ServiceDeclaration,
  TypeNode,
} from "../ast/types.js";
import { isExpectedUriError, isFileNotFoundError } from "../errors.js";
import { DefinitionFinder } from "./definition.js";
import { formatTypeNode } from "./format-type.js";
import { extractLeadingDocComment } from "./hover-format.js";
import type { AstDeclNode, HoverDocument } from "./hover-types.js";
import { getParsedDocument } from "./parsed-documents.js";
import type { ParsedDocumentCache } from "./parsed-documents.js";
import type { Token } from "../lexer/tokens.js";

export function tryParseProgram(
  source: string,
  uri: string,
  _existingTokens?: Token[] | null,
  cache?: ParsedDocumentCache,
): Program | null {
  return getParsedDocument(source, uri, cache).ast;
}

function resolveRelativeModule(
  fromUri: string,
  modulePath: string,
  documents?: HoverDocument[],
): HoverDocument | null {
  if (!modulePath.startsWith(".")) return null;
  let base: string;
  try {
    base = resolve(dirname(fileURLToPath(fromUri)), modulePath);
  } catch (error) {
    if (!isExpectedUriError(error)) throw error;
    return null;
  }

  const candidates = [
    base,
    `${base}.fun`,
    `${base}.funs`,
    `${base}.funx`,
    `${base}.ts`,
    `${base}.tsx`,
    resolve(base, "index.fun"),
    resolve(base, "index.funs"),
    resolve(base, "index.funx"),
  ];

  if (documents) {
    for (const doc of documents) {
      try {
        if (candidates.includes(fileURLToPath(doc.uri))) {
          return doc;
        }
      } catch (error) {
        if (!isExpectedUriError(error)) throw error;
      }
    }
  }

  for (const candidate of candidates) {
    try {
      if (existsSync(candidate)) {
        return {
          uri: pathToFileURL(candidate).href,
          text: readFileSync(candidate, "utf8"),
        };
      }
    } catch (error) {
      if (!isFileNotFoundError(error) && !isExpectedUriError(error))
        throw error;
    }
  }

  return null;
}

function findExportedDeclaration(
  program: Program,
  name: string,
): { outer: ExportDeclaration; decl: ExportDeclaration["declaration"] } | null {
  for (const entry of program.body) {
    if (entry.kind !== "ExportDeclaration") continue;
    if (
      "id" in entry.declaration &&
      "name" in entry.declaration.id &&
      entry.declaration.id.name === name
    ) {
      return { outer: entry, decl: entry.declaration };
    }
  }
  return null;
}

export function findImportedDeclaration(
  program: Program,
  uri: string,
  localName: string,
  documents?: HoverDocument[],
  cache?: ParsedDocumentCache,
): {
  doc: HoverDocument;
  program: Program;
  modulePath: string;
  outer: ExportDeclaration;
  decl: ExportDeclaration["declaration"];
} | null {
  for (const item of program.body) {
    if (item.kind !== "ImportDeclaration") continue;
    const spec = item.specifiers.find(
      (s) => (s.local ?? s.imported).name === localName,
    );
    if (!spec) continue;
    const modulePath = item.source.parts
      .map((part) => (part.kind === "StringRawPart" ? part.value : ""))
      .join("");
    const targetDoc = resolveRelativeModule(uri, modulePath, documents);
    if (!targetDoc) continue;
    const targetAst = tryParseProgram(
      targetDoc.text,
      targetDoc.uri,
      null,
      cache,
    );
    if (!targetAst) continue;
    const found = findExportedDeclaration(targetAst, spec.imported.name);
    if (found) {
      return {
        doc: targetDoc,
        program: targetAst,
        modulePath,
        outer: found.outer,
        decl: found.decl,
      };
    }
  }
  return null;
}

export function resolveBindingDeclaration(
  program: Program,
  source: string,
  uri: string,
  name: string,
  usageLine: number,
  usageCol: number,
  documents?: HoverDocument[],
  cache?: ParsedDocumentCache,
): {
  decl: BindingDeclaration;
  ownerProgram: Program;
  ownerSource: string;
  ownerUri: string;
  originInfo?: string;
} | null {
  const def = new DefinitionFinder(usageLine, usageCol).find(program);
  if (def) {
    const declNode = def.declarationNode as AstDeclNode;
    const raw =
      declNode.kind === "ExportDeclaration" ? declNode.declaration : declNode;
    if (raw.kind === "BindingDeclaration") {
      return {
        decl: raw,
        ownerProgram: program,
        ownerSource: source,
        ownerUri: uri,
      };
    }
    if (raw.kind === "ImportSpecifier") {
      const localName = (raw.local ?? raw.imported).name;
      const imported = findImportedDeclaration(
        program,
        uri,
        localName,
        documents,
        cache,
      );
      if (imported && imported.decl.kind === "BindingDeclaration") {
        const ownerProgram = tryParseProgram(
          imported.doc.text,
          imported.doc.uri,
          null,
          cache,
        );
        if (ownerProgram) {
          return {
            decl: imported.decl,
            ownerProgram,
            ownerSource: imported.doc.text,
            ownerUri: imported.doc.uri,
            originInfo: `imported from \`${imported.modulePath}\``,
          };
        }
      }
    }
  }

  for (const top of program.body) {
    const inner = top.kind === "ExportDeclaration" ? top.declaration : top;
    if (
      inner.kind === "BindingDeclaration" &&
      "name" in inner.id &&
      inner.id.name === name
    ) {
      return {
        decl: inner,
        ownerProgram: program,
        ownerSource: source,
        ownerUri: uri,
      };
    }
  }

  const imported = findImportedDeclaration(
    program,
    uri,
    name,
    documents,
    cache,
  );
  if (imported && imported.decl.kind === "BindingDeclaration") {
    const ownerProgram = tryParseProgram(
      imported.doc.text,
      imported.doc.uri,
      null,
      cache,
    );
    if (ownerProgram) {
      return {
        decl: imported.decl,
        ownerProgram,
        ownerSource: imported.doc.text,
        ownerUri: imported.doc.uri,
        originInfo: `imported from \`${imported.modulePath}\``,
      };
    }
  }
  return null;
}

export function resolveRecordMemberEntry(
  program: Program,
  source: string,
  uri: string,
  objectName: string,
  memberName: string,
  usageLine: number,
  usageCol: number,
  documents?: HoverDocument[],
  cache?: ParsedDocumentCache,
): {
  expr: Expression;
  ownerProgram: Program;
  ownerSource: string;
  ownerUri: string;
  originInfo?: string;
} | null {
  const resolved = resolveBindingDeclaration(
    program,
    source,
    uri,
    objectName,
    usageLine,
    usageCol,
    documents,
    cache,
  );
  if (!resolved || resolved.decl.init.kind !== "RecordExpression") {
    return null;
  }
  const rec = resolved.decl.init;
  const field = rec.entries.find(
    (e) => e.kind === "FieldEntry" && e.key.name === memberName,
  );
  if (!field || field.kind !== "FieldEntry") {
    return null;
  }
  return {
    expr: field.value,
    ownerProgram: resolved.ownerProgram,
    ownerSource: resolved.ownerSource,
    ownerUri: resolved.ownerUri,
    originInfo: resolved.originInfo,
  };
}

export function findPropInTypeNode(
  typeNode: TypeNode,
  propName: string,
  ownerProgram: Program,
  ownerSource: string,
  ownerUri: string,
  documents?: HoverDocument[],
  cache?: ParsedDocumentCache,
): { typeText: string; docComment: string | null } | null {
  if (typeNode.kind === "RecordTypeNode") {
    const field = typeNode.fields.find((f) => f.name.name === propName);
    if (!field) return null;
    return {
      typeText: formatTypeNode(field.typeAnnotation),
      docComment: extractLeadingDocComment(ownerSource, field.span.start.line),
    };
  }
  if (typeNode.kind === "TypeReferenceNode") {
    const schemaName = typeNode.name.name;
    let targetSchema: SchemaDeclaration | null = null;
    let schemaSource = ownerSource;

    for (const top of ownerProgram.body) {
      const inner = top.kind === "ExportDeclaration" ? top.declaration : top;
      if (inner.kind === "SchemaDeclaration" && inner.id.name === schemaName) {
        targetSchema = inner;
        break;
      }
    }

    if (!targetSchema) {
      const imported = findImportedDeclaration(
        ownerProgram,
        ownerUri,
        schemaName,
        documents,
        cache,
      );
      if (imported && imported.decl.kind === "SchemaDeclaration") {
        targetSchema = imported.decl;
        schemaSource = imported.doc.text;
      }
    }

    if (!targetSchema) return null;
    if (targetSchema.body.kind === "RecordSchema") {
      const field = targetSchema.body.fields.find(
        (f) => f.name.name === propName,
      );
      if (!field) return null;
      return {
        typeText: formatTypeNode(field.typeAnnotation),
        docComment: extractLeadingDocComment(
          schemaSource,
          field.span.start.line,
        ),
      };
    }
  }
  return null;
}

export function findServiceDeclaration(
  program: Program,
  service: Expression,
  uri: string,
  documents?: HoverDocument[],
  cache?: ParsedDocumentCache,
): ServiceDeclaration | null {
  if (service.kind !== "Identifier" && service.kind !== "UpperIdentifier")
    return null;
  for (const top of program.body) {
    const decl = top.kind === "ExportDeclaration" ? top.declaration : top;
    if (decl.kind === "ServiceDeclaration" && decl.id.name === service.name)
      return decl;
  }
  const imported = findImportedDeclaration(
    program,
    uri,
    service.name,
    documents,
    cache,
  );
  return imported?.decl.kind === "ServiceDeclaration" ? imported.decl : null;
}
