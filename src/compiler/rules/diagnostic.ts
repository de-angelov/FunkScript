import type { Span } from "../../ast/types.js";
import type { DiagnosticCategory } from "../check.js";

export type RuleDiagnostic = (
  span: Span | undefined,
  code: string,
  message: string,
  category: DiagnosticCategory,
  explanation?: string,
  suggestedAction?: string,
) => void;
