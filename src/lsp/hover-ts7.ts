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
        checker.typeToString(
          checker.getTypeOfSymbolAtLocation(parameter, node),
          node,
          TypeFormatFlags.NoTruncation,
        ),
      ),
    returnType: checker.typeToString(
      checker.getReturnTypeOfSignature(callSignature),
      node,
      TypeFormatFlags.NoTruncation,
    ),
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
      (sourceFile, checker) => {
        const selected = selectSymbolMatch(
          sourceFile,
          checker,
          name,
          position,
          companion,
        );
        if (!selected) return null;
        const { symbol, node } = selected;
        const valueType = checker.getTypeOfSymbolAtLocation(symbol, node);
        const resolved =
          valueType.flags & TypeFlags.Any &&
          symbol.flags & SymbolFlags.TypeAlias
            ? checker.getDeclaredTypeOfSymbol(symbol)
            : valueType;
        const type = checker.typeToString(
          resolved,
          node,
          TypeFormatFlags.NoTruncation,
        );
        const documented =
          symbol.flags & SymbolFlags.Alias
            ? checker.getAliasedSymbol(symbol)
            : symbol;
        const signature = extractCallSignature(checker, resolved, node);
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
