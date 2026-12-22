import * as path from "node:path";
import * as ts from "typescript71/ast";
import {
  API,
  SignatureKind,
  SymbolFlags,
  TypeFlags,
  TypeFormatFlags,
  type Checker,
  type Symbol as TypeScriptSymbol,
  type Type,
} from "typescript71/sync";
import {
  editorProbeFiles,
  inspectEditorTypeScript,
} from "./typescript7-probe.js";

/** Identify emitted schema declarations without the legacy TypeScript parser. */
export function schemaDeclarationShapeTypeScript7(
  text: string,
  name: string,
): { hasValue: boolean; hasType: boolean } {
  const api = new API();
  try {
    const retained = api.createSourceFile("hover-schema.tsx", text);
    try {
      const statements = retained.sourceFile.statements;
      return {
        hasValue: statements.some(
          (statement) =>
            ts.isVariableStatement(statement) &&
            statement.declarationList.declarations.some(
              (binding) =>
                ts.isIdentifier(binding.name) && binding.name.text === name,
            ),
        ),
        hasType: statements.some(
          (statement) =>
            ts.isTypeAliasDeclaration(statement) &&
            statement.name.text === name,
        ),
      };
    } finally {
      retained.dispose();
    }
  } finally {
    api.close();
  }
}

/** Describe a referenced TypeScript type using a temporary generated alias. */
export function importedSchemaTypeTypeScript7(
  filename: string,
  text: string,
  typeName: string,
): string {
  const marker = "__funkscript_imported_schema_hover_type__";
  if (text.includes(marker)) return "unknown";
  const file = path.resolve(filename);
  const files = editorProbeFiles(
    file,
    `${text}\ntype ${marker} = ${typeName};\n`,
  );
  return (
    inspectEditorTypeScript(
      file,
      files,
      { jsx: file.endsWith(".tsx") },
      (sourceFile, checker) => {
        const alias = sourceFile.statements.find(
          (statement): statement is ts.TypeAliasDeclaration =>
            ts.isTypeAliasDeclaration(statement) &&
            statement.name.text === marker,
        );
        if (!alias) return "unknown";
        const type = checker.getTypeFromTypeNode(alias.type);
        if (type.isErrorType()) return "unknown";
        const properties = type.getProperties();
        return properties.length
          ? `{ ${properties.map((property) => `${property.name}${property.flags & SymbolFlags.Optional ? "?" : ""}: ${checker.typeToString(checker.getTypeOfSymbolAtLocation(property, alias), alias, TypeFormatFlags.NoTruncation)}`).join("; ")} }`
          : checker.typeToString(type, alias, TypeFormatFlags.NoTruncation);
      },
    ) ?? "unknown"
  );
}

interface SymbolMatchCandidate {
  symbol: TypeScriptSymbol;
  node: ts.Identifier;
  line: number;
  character: number;
}

export interface HoverSymbolResult {
  type: string;
  needsSchemaFallback: boolean;
  unresolved: boolean;
  docs: string;
  tags: string;
  signature?: { parameterTypes: string[]; returnType: string };
}

function selectSymbolMatch(
  sourceFile: ts.SourceFile,
  checker: Checker,
  name: string,
  position: { line: number; character: number },
  companion?: string,
): { symbol: TypeScriptSymbol; node: ts.Identifier } | null {
  const found = new Map<
    number,
    { symbol: TypeScriptSymbol; node: ts.Identifier }
  >();
  const candidates: SymbolMatchCandidate[] = [];
  const visit = (node: ts.Node): void => {
    if (
      ts.isIdentifier(node) &&
      node.text === name &&
      (!companion ||
        (ts.isPropertyAccessExpression(node.parent) &&
          node.parent.name === node &&
          ts.isIdentifier(node.parent.expression) &&
          node.parent.expression.text === companion))
    ) {
      const symbol = checker.getSymbolAtLocation(node);
      if (symbol) {
        found.set(symbol.id, { symbol, node });
        candidates.push({
          symbol,
          node,
          ...sourceFile.getLineAndCharacterOfPosition(
            node.getStart(sourceFile),
          ),
        });
      }
    }
    node.forEachChild(visit);
  };
  visit(sourceFile);
  if (!candidates.length) return null;
  if (found.size === 1) return [...found.values()][0];
  candidates.sort(
    (a, b) =>
      Math.abs(a.line - position.line) - Math.abs(b.line - position.line) ||
      Math.abs(a.character - position.character) -
        Math.abs(b.character - position.character),
  );
  return candidates[0];
}

function extractCallSignature(
  checker: Checker,
  resolved: Type,
  node: ts.Identifier,
  shorten: (typeText: string) => string,
): { parameterTypes: string[]; returnType: string } | undefined {
  const callSignature = checker.getSignaturesOfType(
    resolved,
    SignatureKind.Call,
  )[0];
  if (!callSignature) return undefined;
  return {
    parameterTypes: callSignature
      .getParameters()
      .map((parameter) =>
        shorten(
          checker.typeToString(
            checker.getTypeOfSymbolAtLocation(parameter, node),
            node,
            TypeFormatFlags.NoTruncation,
          ),
        ),
      ),
    returnType: shorten(
      checker.typeToString(
        checker.getReturnTypeOfSignature(callSignature),
        node,
        TypeFormatFlags.NoTruncation,
      ),
    ),
  };
}

const TYPE_SHORTEN_MIN_LENGTH = 120;
const ALIAS_MIN_EXPANDED_LENGTH = 60;

function stripImportQualifiers(typeText: string): string {
  return typeText.replace(/\bimport\((?:"[^"]*"|'[^']*')\)\./g, "");
}

/**
 * TypeScript loses alias names when it expands generic instantiations such as
 * `Step<AppModel, AppMessage, ...>` into structural object types. Reuse named
 * type aliases visible in the file or exported by imported project modules so
 * hover output stays compact and readable. Also drop inline `import("...")`
 * qualifiers, which have no FunkScript spelling.
 */
function createTypeShortener(
  sourceFile: ts.SourceFile,
  checker: Checker,
  node: ts.Node,
  importedSourceFiles: readonly ts.SourceFile[] = [],
): (typeText: string) => string {
  let replacements: Array<{ expanded: string; name: string }> | undefined;
  const resolveReplacements = (): Array<{ expanded: string; name: string }> => {
    if (replacements) return replacements;
    const aliases = new Map<number, { expanded: string; name: string }>();
    const consider = (
      raw: TypeScriptSymbol | undefined,
      displayName?: string,
    ) => {
      if (!raw) return;
      try {
        const symbol =
          raw.flags & SymbolFlags.Alias ? checker.getAliasedSymbol(raw) : raw;
        if (!symbol || !(symbol.flags & SymbolFlags.TypeAlias)) return;
        const name = displayName ?? raw.name;
        const declared = checker.getDeclaredTypeOfSymbol(symbol);
        const expanded = stripImportQualifiers(
          checker.typeToString(declared, node, TypeFormatFlags.NoTruncation),
        );
        if (expanded.length < ALIAS_MIN_EXPANDED_LENGTH || expanded === name)
          return;
        const existing = aliases.get(declared.id);
        if (!existing || name.length < existing.name.length) {
          aliases.set(declared.id, { expanded, name });
        }
      } catch {
        // Ignore symbols the native checker cannot describe.
      }
    };
    const isExported = (statement: ts.Statement): boolean => {
      const getModifiers = (
        statement as {
          getModifiers?: () => readonly { kind: ts.SyntaxKind }[] | undefined;
        }
      ).getModifiers;
      return (getModifiers?.call(statement) ?? []).some(
        (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword,
      );
    };
    const collectAliases = (file: ts.SourceFile, imported: boolean): void => {
      for (const statement of file.statements) {
        if (ts.isImportDeclaration(statement)) {
          if (imported) continue;
          const bindings = statement.importClause?.namedBindings;
          if (bindings && ts.isNamedImports(bindings)) {
            for (const element of bindings.elements) {
              consider(
                checker.getSymbolAtLocation(element.name),
                element.name.text,
              );
            }
          }
        } else if (
          ts.isTypeAliasDeclaration(statement) &&
          (!imported || isExported(statement))
        ) {
          consider(
            checker.getSymbolAtLocation(statement.name),
            statement.name.text,
          );
        }
      }
    };
    collectAliases(sourceFile, false);
    for (const file of importedSourceFiles) {
      if (path.resolve(file.fileName) !== path.resolve(sourceFile.fileName)) {
        collectAliases(file, true);
      }
    }
    replacements = [...aliases.values()].sort(
      (a, b) => b.expanded.length - a.expanded.length,
    );
    return replacements;
  };
  return (typeText) => {
    let result = stripImportQualifiers(typeText);
    if (result.length < TYPE_SHORTEN_MIN_LENGTH) return result;
    for (const { expanded, name } of resolveReplacements()) {
      if (!result.includes(expanded)) continue;
      result = result.split(expanded).join(name);
    }
    return result;
  };
}

function formatDocumentedTags(
  documented: TypeScriptSymbol,
  checker: Checker,
): string {
  return [
    ...new Set(
      documented
        .getJsDocTags(checker)
        .map((tag) => `@${tag.name}${tag.text ? ` ${tag.text}` : ""}`),
    ),
  ].join("\n");
}

/** Resolve a generated symbol's type and documentation with the native compiler. */
export function hoverSymbolTypeScript7(
  filename: string,
  text: string,
  name: string,
  position: { line: number; character: number },
  companion?: string,
  auxiliary?: ReadonlyMap<string, string>,
): HoverSymbolResult | null {
  const file = path.resolve(filename);
  const files = editorProbeFiles(file, text);
  for (const [auxiliaryFile, auxiliarySource] of auxiliary ?? [])
    files.set(path.resolve(auxiliaryFile), auxiliarySource);
  return (
    inspectEditorTypeScript(
      file,
      files,
      {
        jsx: file.endsWith(".tsx"),
        nodeImportsFrom: text,
        reuseNativeProcess: true,
      },
      (sourceFile, checker, _api, program) => {
        const selected = selectSymbolMatch(
          sourceFile,
          checker,
          name,
          position,
          companion,
        );
        if (!selected) return null;
        const { symbol, node } = selected;
        const currentFile = path.resolve(sourceFile.fileName);
        const importedSourceFiles: ts.SourceFile[] = [];
        const seenFiles = new Set([currentFile]);
        for (const filename of files.keys()) {
          const imported = program.getSourceFile(path.resolve(filename));
          if (!imported) continue;
          const resolved = path.resolve(imported.fileName);
          if (seenFiles.has(resolved)) continue;
          seenFiles.add(resolved);
          importedSourceFiles.push(imported);
        }
        const shorten = createTypeShortener(
          sourceFile,
          checker,
          node,
          importedSourceFiles,
        );
        const valueType = checker.getTypeOfSymbolAtLocation(symbol, node);
        const resolved =
          valueType.flags & TypeFlags.Any &&
          symbol.flags & SymbolFlags.TypeAlias
            ? checker.getDeclaredTypeOfSymbol(symbol)
            : valueType;
        const type = shorten(
          checker.typeToString(resolved, node, TypeFormatFlags.NoTruncation),
        );
        const documented =
          symbol.flags & SymbolFlags.Alias
            ? checker.getAliasedSymbol(symbol)
            : symbol;
        const signature = extractCallSignature(
          checker,
          resolved,
          node,
          shorten,
        );
        return {
          type,
          needsSchemaFallback:
            Boolean(resolved.flags & TypeFlags.Any) ||
            type === name ||
            type.startsWith(`${name}<`),
          unresolved: resolved.isErrorType(),
          docs: documented.getDocumentationComment(checker),
          tags: formatDocumentedTags(documented, checker),
          ...(signature ? { signature } : {}),
        };
      },
    ) ?? null
  );
}
