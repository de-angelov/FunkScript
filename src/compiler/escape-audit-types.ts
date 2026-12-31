export type EscapeHatchKind =
  "raw-ts" | "js-interop" | "wildcard-match" | "typed-hole";

export interface EscapeHatchFinding {
  kind: EscapeHatchKind;
  file: string;
  line: number;
  column: number;
  declaration?: string;
  snippet: string;
}

export interface EscapeAuditCounts {
  rawTs: number;
  jsInterop: number;
  wildcardMatch: number;
  typedHole: number;
  total: number;
}

export interface EscapeAuditFileReport {
  file: string;
  counts: EscapeAuditCounts;
  findings: EscapeHatchFinding[];
}

export interface EscapeAuditReport {
  schemaVersion: 1;
  counts: EscapeAuditCounts;
  files: EscapeAuditFileReport[];
}

export function emptyCounts(): EscapeAuditCounts {
  return {
    rawTs: 0,
    jsInterop: 0,
    wildcardMatch: 0,
    typedHole: 0,
    total: 0,
  };
}

export function incrementCounts(
  counts: EscapeAuditCounts,
  kind: EscapeHatchKind,
): void {
  counts.total += 1;
  switch (kind) {
    case "raw-ts":
      counts.rawTs += 1;
      break;
    case "js-interop":
      counts.jsInterop += 1;
      break;
    case "wildcard-match":
      counts.wildcardMatch += 1;
      break;
    case "typed-hole":
      counts.typedHole += 1;
      break;
  }
}

export function mergeCounts(
  target: EscapeAuditCounts,
  addition: EscapeAuditCounts,
): void {
  target.rawTs += addition.rawTs;
  target.jsInterop += addition.jsInterop;
  target.wildcardMatch += addition.wildcardMatch;
  target.typedHole += addition.typedHole;
  target.total += addition.total;
}
