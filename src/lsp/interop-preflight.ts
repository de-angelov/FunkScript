import * as path from "node:path";
import * as ts from "typescript71/ast";
import { createFileSystemLayer } from "typescript71/fs";
import { API, JsxEmit, type Program } from "typescript71/sync";

export interface InteropRenamePreflightOptions {
  files: ReadonlyMap<string, string>;
  oldName: string;
  stubFiles: ReadonlySet<string>;
  resolveModule(
    name: string,
    containingFile: string,
    specifier?: ts.StringLiteral,
  ): string | undefined;
}

/** Reuse the native process while creating a fresh snapshot for each request. */
export class InteropPreflightSession {
  private api?: API;

  check(options: InteropRenamePreflightOptions): boolean {
    if (!options.files.size) return true;
    try {
      this.api ??= new API();
      return checkWithApi(this.api, options);
    } catch {
      // A failed native request must never permit a potentially unsafe rename.
      this.dispose();
      return false;
    }
  }

  dispose(): void {
    this.api?.close();
    this.api = undefined;
  }
}

/** Fail closed when unhandled TypeScript syntax could hide rename references. */
export function isInteropRenameSafe(
  options: InteropRenamePreflightOptions,
): boolean {
  const session = new InteropPreflightSession();
  try {
    return session.check(options);
  } finally {
    session.dispose();
  }
}

function checkWithApi(
  api: API,
  options: InteropRenamePreflightOptions,
): boolean {
  const snapshot = api.createSnapshot({
    fileSystem: createFileSystemLayer([...options.files]),
    createPrograms: [
      {
        rootFiles: [...options.files.keys()],
        compilerOptions: {
          allowJs: true,
          jsx: JsxEmit.Preserve,
          noEmit: true,
        },
      },
    ],
  });
  try {
    const program = snapshot.operation.createdPrograms[0];
    return validateInteropRename(program, options);
  } finally {
    snapshot.dispose();
  }
}

/** Check the same resolved project that will be used to find references. */
export function validateInteropRename(
  program: Program,
  options: InteropRenamePreflightOptions,
): boolean {
  for (const [file, text] of options.files) {
    const source = program.getSourceFile(file);
    if (!source) return false;
    if (
      text.includes(options.oldName) &&
      program.getSyntacticDiagnostics(file).length
    )
      return false;
    const namespaces = new Set<string>();
    for (const statement of source.statements) {
      if (
        (!ts.isImportDeclaration(statement) &&
          !ts.isExportDeclaration(statement)) ||
        !statement.moduleSpecifier ||
        !ts.isStringLiteral(statement.moduleSpecifier)
      )
        continue;
      if (
        ts.isImportDeclaration(statement) &&
        statement.importClause?.namedBindings &&
        ts.isNamespaceImport(statement.importClause.namedBindings)
      )
        namespaces.add(statement.importClause.namedBindings.name.text);
      if (
        options.resolveModule(
          statement.moduleSpecifier.text,
          file,
          statement.moduleSpecifier,
        )
      )
        continue;
      const clause = ts.isImportDeclaration(statement)
        ? statement.importClause
        : statement.exportClause;
      if (!clause) {
        if (ts.isExportDeclaration(statement)) return false;
        continue;
      }
      if (
        ts.isNamespaceExport(clause) ||
        (ts.isImportClause(clause) &&
          clause.namedBindings &&
          ts.isNamespaceImport(clause.namedBindings))
      )
        return false;
      if (clause.getText(source).includes(options.oldName)) return false;
    }
    let unsafe = false;
    const visit = (node: ts.Node): void => {
      if (
        ts.isElementAccessExpression(node) &&
        ts.isIdentifier(node.expression) &&
        namespaces.has(node.expression.text) &&
        node.argumentExpression &&
        !ts.isStringLiteral(node.argumentExpression)
      )
        unsafe = true;
      if (
        ts.isImportTypeNode(node) &&
        ts.isLiteralTypeNode(node.argument) &&
        ts.isStringLiteral(node.argument.literal) &&
        !options.resolveModule(
          node.argument.literal.text,
          file,
          node.argument.literal,
        ) &&
        text.includes(options.oldName)
      )
        unsafe = true;
      if (
        ts.isCallExpression(node) &&
        (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
          (ts.isIdentifier(node.expression) &&
            node.expression.text === "require"))
      ) {
        const arg = node.arguments[0];
        if (arg && ts.isStringLiteral(arg)) {
          const target = options.resolveModule(arg.text, file);
          const resolved = target && path.resolve(target);
          if (
            (resolved && options.stubFiles.has(resolved)) ||
            (text.includes(options.oldName) &&
              (!resolved || options.files.has(resolved)))
          )
            unsafe = true;
        } else unsafe = true;
      }
      node.forEachChild(visit);
    };
    visit(source);
    if (unsafe) return false;
  }
  return true;
}
