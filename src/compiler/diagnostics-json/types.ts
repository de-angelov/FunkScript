import type { DiagnosticCategory } from "../check.js";
import type { FunDiagnosticCode } from "../diagnostic-catalog.js";

export interface SuggestedEdit {
  file: string;
  startLine: number;
  startColumn: number;
  endLine: number;
  endColumn: number;
  replacement: string;
  description: string;
}

export interface DiagnosticRepairHint {
  kind: string;
  description: string;
  edits: SuggestedEdit[];
}

export interface DiagnosticInput {
  file: string;
  line: number;
  column: number;
  endLine?: number | undefined;
  endColumn?: number | undefined;
  message: string;
  code?: number | string | undefined;
  diagnosticCode?: string | undefined;
  category?: DiagnosticCategory | undefined;
  severity?: string | undefined;
}

export interface JsonCheckDiagnostic {
  file: string;
  line: number;
  column: number;
  endLine?: number | undefined;
  endColumn?: number | undefined;
  category: DiagnosticCategory;
  code?: number | string | undefined;
  message: string;
  funCode: FunDiagnosticCode;
  repairHints: DiagnosticRepairHint[];
}

export interface JsonCheckReport {
  schemaVersion: 1;
  success: boolean;
  errorCount: number;
  warningCount: number;
  diagnostics: JsonCheckDiagnostic[];
}

/** Shared public fields used by CLI JSON and editor diagnostics. */
