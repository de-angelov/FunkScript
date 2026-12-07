export type { FunDiagnosticCode } from "./diagnostic-catalog.js";
export type {
  DiagnosticInput,
  DiagnosticRepairHint,
  JsonCheckDiagnostic,
  JsonCheckReport,
  SuggestedEdit,
} from "./diagnostics-json/types.js";
export { diagnosticFields } from "./diagnostics-json/common.js";
export { extractNonExhaustiveArms } from "./diagnostics-json/match-repairs.js";
export {
  attachRepairHints,
  classifyDiagnostic,
  enrichCheckResult,
  formatCheckJson,
} from "./diagnostics-json/classify.js";
