import type { Program, Span } from "../../ast/types.js";
import type { RuleDiagnostic } from "./diagnostic.js";

const SCRIPT_PATTERNS: ReadonlyArray<readonly [string, RegExp]> = [
  ["Latin", /\p{Script=Latin}/u],
  ["Greek", /\p{Script=Greek}/u],
  ["Cyrillic", /\p{Script=Cyrillic}/u],
  ["Armenian", /\p{Script=Armenian}/u],
  ["Hebrew", /\p{Script=Hebrew}/u],
  ["Arabic", /\p{Script=Arabic}/u],
  [
    "Indic",
    /\p{Script=Devanagari}|\p{Script=Bengali}|\p{Script=Gurmukhi}|\p{Script=Gujarati}|\p{Script=Oriya}|\p{Script=Tamil}|\p{Script=Telugu}|\p{Script=Kannada}|\p{Script=Malayalam}|\p{Script=Sinhala}/u,
  ],
  [
    "Southeast Asian",
    /\p{Script=Thai}|\p{Script=Lao}|\p{Script=Khmer}|\p{Script=Myanmar}|\p{Script=Tibetan}/u,
  ],
  [
    "CJK",
    /\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|\p{Script=Hangul}|\p{Script=Bopomofo}/u,
  ],
  ["Georgian", /\p{Script=Georgian}/u],
  ["Ethiopic", /\p{Script=Ethiopic}/u],
  ["Cherokee", /\p{Script=Cherokee}/u],
  ["Deseret", /\p{Script=Deseret}/u],
  ["Mongolian", /\p{Script=Mongolian}/u],
  ["Yi", /\p{Script=Yi}/u],
];

const scriptGroup = (character: string): string | undefined => {
  if (!/\p{L}/u.test(character)) return undefined;
  for (const [name, pattern] of SCRIPT_PATTERNS) {
    if (pattern.test(character)) return name;
  }
  return "Other";
};

const checkIdentifier = (
  name: string,
  span: Span,
  report: RuleDiagnostic,
): void => {
  const groups = new Set<string>();
  for (const character of name) {
    const group = scriptGroup(character);
    if (group) groups.add(group);
  }
  if (groups.size <= 1) return;

  const systems = [...groups].sort().join(", ");
  report(
    span,
    "MIXED_SCRIPT_IDENTIFIER",
    `Identifier '${name}' mixes writing systems (${systems}).`,
    "warning",
    "Mixed-script identifiers are hard to read and can hide visually confusable characters.",
    "Use one writing system per identifier, or rename it to avoid ambiguous characters.",
  );
};

/** Warn when a source identifier combines letters from different writing systems. */
export function checkIdentifierScripts(
  ast: Program,
  report: RuleDiagnostic,
): void {
  const seen = new WeakSet<object>();
  const walk = (value: unknown): void => {
    if (!value || typeof value !== "object") return;
    if (seen.has(value)) return;
    seen.add(value);

    if (Array.isArray(value)) {
      for (const item of value) walk(item);
      return;
    }

    const node = value as {
      kind?: string;
      name?: unknown;
      span?: Span;
    };
    if (
      (node.kind === "Identifier" || node.kind === "UpperIdentifier") &&
      typeof node.name === "string" &&
      node.span
    ) {
      checkIdentifier(node.name, node.span, report);
      return;
    }

    for (const [key, child] of Object.entries(value)) {
      if (key === "span") continue;
      walk(child);
    }
  };
  walk(ast);
}
