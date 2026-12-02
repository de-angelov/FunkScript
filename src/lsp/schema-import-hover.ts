import type {
  Hover,
  Position,
  TextDocumentItem,
} from "vscode-languageserver/node";
import { Lexer } from "../lexer/lexer.js";
import { Parser } from "../parser/parser.js";
import { isExpectedSyntaxError } from "../errors.js";
import { findWorkspaceDefinition } from "./navigation.js";
import { findHoverAsync } from "./hover.js";

type Doc = Pick<TextDocumentItem, "uri" | "text">;

/** Avoid scanning the workspace unless the selected name could be a local import. */
export function hasRelativeImportedName(
  source: string,
  uri: string,
  name: string,
): boolean {
  try {
    const ast = new Parser(
      new Lexer(source, uri).tokenize(),
      uri,
      source,
    ).parse();
    return ast.body.some(
      (entry) =>
        entry.kind === "ImportDeclaration" &&
        entry.source.parts[0]?.kind === "StringRawPart" &&
        entry.source.parts[0].value.startsWith(".") &&
        entry.specifiers.some((spec) => spec.local.name === name),
    );
  } catch (error) {
    if (isExpectedSyntaxError(error)) return false;
    throw error;
  }
}

/** Resolve imported schemas and errors, leaving ordinary hover and shadowing intact. */
export async function importedFunSchemaHover(
  source: string,
  uri: string,
  position: Position,
  docs: Doc[],
): Promise<Hover | null> {
  const links = findWorkspaceDefinition(source, uri, position, docs, true);
  if (!Array.isArray(links) || links.length !== 1) return null;
  const link = links[0];
  if (link.targetUri === uri) return null;
  const target = docs.find((doc) => doc.uri === link.targetUri);
  if (!target) return null;

  try {
    const ast = new Parser(
      new Lexer(target.text, target.uri).tokenize(),
      target.uri,
      target.text,
    ).parse();
    const selected = link.targetSelectionRange.start;
    const declaration = ast.body.find((entry) => {
      const decl =
        entry.kind === "ExportDeclaration" ? entry.declaration : entry;
      return (
        (decl.kind === "SchemaDeclaration" ||
          decl.kind === "ErrorDeclaration") &&
        decl.id.span.start.line - 1 === selected.line &&
        decl.id.span.start.column - 1 === selected.character
      );
    });
    if (!declaration) return null;
    const decl =
      declaration.kind === "ExportDeclaration"
        ? declaration.declaration
        : declaration;
    if (decl.kind === "ErrorDeclaration") {
      const signature = target.text
        .slice(declaration.span.start.offset, declaration.span.end.offset)
        .trim();
      return {
        contents: {
          kind: "markdown",
          value: `\`\`\`funscript\n${signature}\n\`\`\``,
        },
        range: link.originSelectionRange,
      };
    }
    const hover = await findHoverAsync(target.text, target.uri, selected);
    return hover ? { ...hover, range: link.originSelectionRange } : null;
  } catch (error) {
    if (isExpectedSyntaxError(error)) return null;
    throw error;
  }
}
