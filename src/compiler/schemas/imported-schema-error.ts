import { isAbsolute } from "node:path";
import type * as ts from "typescript71/ast";
import type { Span } from "../../ast/types.js";
import { FunkScriptError } from "../../errors.js";
import { nodeCompilerFileSystem, type CompilerFileSystem } from "../host.js";

/** Diagnostic raised when an imported TypeScript type cannot lower to a runtime schema. */
export class ImportedSchemaError extends FunkScriptError {
  readonly _tag = "ImportedSchemaError";
  readonly code = "FS_IMPORTED_SCHEMA";
  readonly explanation =
    "FunkScript could not derive a runtime schema from the TypeScript type without guessing its validation behavior.";
  readonly suggestedAction: string;
  related?: {
    file: string;
    line: number;
    column: number;
    endLine: number;
    endColumn: number;
  };

  constructor(
    message: string,
    span: Span,
    suggestedAction = "Use an explicit runtime schema for this boundary, or change the TypeScript type to supported data shapes.",
  ) {
    super(`${message} ${suggestedAction}`, span);
    this.suggestedAction = suggestedAction;
  }

  attachDeclaration(
    declaration: ts.Declaration | undefined,
    host: CompilerFileSystem = nodeCompilerFileSystem,
  ): void {
    if (this.related || !declaration) return;
    try {
      const source = declaration.getSourceFile();
      if (!isAbsolute(source.fileName) || !host.fileExists(source.fileName))
        return;
      const name =
        (declaration as ts.Declaration & { name?: ts.Node }).name ??
        declaration;
      const start = source.getLineAndCharacterOfPosition(name.getStart(source));
      const end = source.getLineAndCharacterOfPosition(name.getEnd());
      this.related = {
        file: source.fileName,
        line: start.line,
        column: start.character,
        endLine: end.line,
        endColumn: end.character,
      };
    } catch (error) {
      // Synthetic TypeScript declarations may not have a source location.
      if (!(error instanceof RangeError || error instanceof TypeError)) {
        throw error;
      }
    }
  }
}
