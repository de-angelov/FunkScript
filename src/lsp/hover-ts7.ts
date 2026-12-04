import * as path from "node:path";
import { builtinModules } from "node:module";
import * as ts from "typescript71/ast";
import { createFileSystemLayer } from "typescript71/fs";
import {
  API,
  JsxEmit,
  ModuleKind,
  ModuleResolutionKind,
  SymbolFlags,
  TypeFlags,
  TypeFormatFlags,
  type Symbol as TypeScriptSymbol,
} from "typescript71/sync";
import {
  JSX_INTRINSICS_DECLARATION,
  TS_RESET_DECLARATION,
  TYPE_FEST_DECLARATION,
} from "../compiler/typescript-intrinsics.js";

const nodeModules = new Set(
  builtinModules.flatMap((name) => [name, `node:${name}`]),
);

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
  const files = new Map([
    [file, `${text}\ntype ${marker} = ${typeName};\n`],
    [path.resolve("__funscript_ts_reset__.d.ts"), TS_RESET_DECLARATION],
    [path.resolve("__funscript_type_fest__.d.ts"), TYPE_FEST_DECLARATION],
  ]);
  if (file.endsWith(".tsx"))
    files.set(
      path.resolve("__funscript_jsx_intrinsics__.d.ts"),
      JSX_INTRINSICS_DECLARATION,
    );
  const api = new API();
  try {
    const snapshot = api.createSnapshot({
      fileSystem: createFileSystemLayer([...files]),
      createPrograms: [
        {
          rootFiles: [...files.keys()],
          compilerOptions: {
            strict: true,
            module: ModuleKind.NodeNext,
            moduleResolution: ModuleResolutionKind.NodeNext,
            jsx: JsxEmit.Preserve,
            skipLibCheck: true,
          },
        },
      ],
    });
    try {
      const program = snapshot.operation.createdPrograms[0];
      const project = snapshot.getProject(program.id);
      const sourceFile = program.getSourceFile(file);
      if (!project || !sourceFile) return "unknown";
      const alias = sourceFile.statements.find(
        (statement): statement is ts.TypeAliasDeclaration =>
          ts.isTypeAliasDeclaration(statement) &&
          statement.name.text === marker,
      );
      if (!alias) return "unknown";
      const checker = project.checker;
      const type = checker.getTypeFromTypeNode(alias.type);
      if (type.isErrorType()) return "unknown";
      const properties = type.getProperties();
      return properties.length
        ? `{ ${properties.map((property) => `${property.name}${property.flags & SymbolFlags.Optional ? "?" : ""}: ${checker.typeToString(checker.getTypeOfSymbolAtLocation(property, alias), alias, TypeFormatFlags.NoTruncation)}`).join("; ")} }`
        : checker.typeToString(type, alias, TypeFormatFlags.NoTruncation);
    } finally {
      snapshot.dispose();
    }
  } finally {
    api.close();
  }
}

/** Resolve a generated symbol's type and documentation with the native compiler. */
export function hoverSymbolTypeScript7(
  filename: string,
  text: string,
  name: string,
  position: { line: number; character: number },
  companion?: string,
  auxiliary?: ReadonlyMap<string, string>,
): {
  type: string;
  needsSchemaFallback: boolean;
  unresolved: boolean;
  docs: string;
  tags: string;
} | null {
  const file = path.resolve(filename);
  const files = new Map([
    [file, text],
    [path.resolve("__funscript_ts_reset__.d.ts"), TS_RESET_DECLARATION],
    [path.resolve("__funscript_type_fest__.d.ts"), TYPE_FEST_DECLARATION],
  ]);
  for (const [auxiliaryFile, auxiliarySource] of auxiliary ?? [])
    files.set(path.resolve(auxiliaryFile), auxiliarySource);
  if (file.endsWith(".tsx"))
    files.set(
      path.resolve("__funscript_jsx_intrinsics__.d.ts"),
      JSX_INTRINSICS_DECLARATION,
    );
  const api = new API();
  try {
    const snapshot = api.createSnapshot({
      fileSystem: createFileSystemLayer([...files]),
      createPrograms: [
        {
          rootFiles: [...files.keys()],
          compilerOptions: {
            strict: true,
            module: ModuleKind.NodeNext,
            moduleResolution: ModuleResolutionKind.NodeNext,
            jsx: JsxEmit.Preserve,
            skipLibCheck: true,
            // TypeScript 7 no longer includes ambient @types packages by
            // default. Node built-in imports need the project's Node types.
            ...([...text.matchAll(/\bfrom\s*["']([^"']+)["']/g)].some((match) =>
              nodeModules.has(match[1]),
            )
              ? { types: ["node"] }
              : {}),
          },
        },
      ],
    });
    try {
      const program = snapshot.operation.createdPrograms[0];
      const project = snapshot.getProject(program.id);
      const sourceFile = program.getSourceFile(file);
      if (!project || !sourceFile) return null;
      const checker = project.checker;
      const found = new Map<
        number,
        { symbol: TypeScriptSymbol; node: ts.Identifier }
      >();
      const candidates: Array<{
        symbol: TypeScriptSymbol;
        node: ts.Identifier;
        line: number;
        character: number;
      }> = [];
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
      let selected: { symbol: TypeScriptSymbol; node: ts.Identifier };
      if (found.size === 1) selected = [...found.values()][0];
      else {
        candidates.sort(
          (a, b) =>
            Math.abs(a.line - position.line) -
              Math.abs(b.line - position.line) ||
            Math.abs(a.character - position.character) -
              Math.abs(b.character - position.character),
        );
        selected = candidates[0];
      }
      const { symbol, node } = selected;
      const valueType = checker.getTypeOfSymbolAtLocation(symbol, node);
      const resolved =
        valueType.flags & TypeFlags.Any && symbol.flags & SymbolFlags.TypeAlias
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
      return {
        type,
        needsSchemaFallback:
          Boolean(resolved.flags & TypeFlags.Any) ||
          type === name ||
          type.startsWith(`${name}<`),
        unresolved: resolved.isErrorType(),
        docs: documented.getDocumentationComment(checker),
        tags: documented
          .getJsDocTags(checker)
          .map((tag) => `@${tag.name}${tag.text ? ` ${tag.text}` : ""}`)
          .join("\n"),
      };
    } finally {
      snapshot.dispose();
    }
  } finally {
    api.close();
  }
}
