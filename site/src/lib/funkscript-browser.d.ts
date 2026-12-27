export declare const FUNKSCRIPT_VERSION: string;

export interface PlaygroundErrorInfo {
  phase: "lex" | "parse" | "emit";
  message: string;
  line?: number;
  column?: number;
  formatted: string;
}

export type CompilePlaygroundResult =
  | {
      ok: true;
      typescript: string;
      targetExtension: string;
      ast: unknown;
      tokens: unknown[];
      identifierOffsets?: ReadonlyMap<number, number>;
    }
  | { ok: false; error: PlaygroundErrorInfo };

export type FormatPlaygroundResult =
  { ok: true; formatted: string } | { ok: false; error: PlaygroundErrorInfo };

export declare function compileFunkScript(
  source: string,
  options?: {
    filename?: string;
    jsx?: boolean;
    modularEffectImports?: boolean;
    exportFromUnknown?: boolean;
    guardAddition?: boolean;
    includeIdentifierOffsets?: boolean;
  },
): CompilePlaygroundResult;

export declare function formatFunkScript(
  source: string,
  options?: {
    filename?: string;
    jsx?: boolean;
  },
): FormatPlaygroundResult;
