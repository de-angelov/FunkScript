import type {
  MatchExpression,
  Program,
  TaggedUnionSchema,
} from "../ast/types.js";
import { walkAst } from "../ast/walk.js";
import { FunScriptError } from "../errors.js";
import { Lexer } from "../lexer/lexer.js";
import { BANNED_KEYWORDS, BANNED_SYMBOLS } from "../lexer/tokens.js";
import { Parser } from "../parser/parser.js";
import type {
  DiagnosticCategory,
  TypeCheckDiagnostic,
  TypeCheckResult,
} from "./check.js";

export type FunDiagnosticCode =
  | "FUN_NON_FINAL_EFFECT"
  | "FUN_EFFECT_MISSING_RETURN"
  | "FUN_FUNCTION_MISSING_RETURN"
  | "FUN_BANNED_SYNTAX"
  | "FUN_PARSE_ERROR"
  | "FUN_NON_EXHAUSTIVE_MATCH"
  | "FUN_MISSING_SERVICE"
  | "FUN_TYPE_ERROR"
  | "FUN_WARNING";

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
  endLine?: number;
  endColumn?: number;
  message: string;
  code?: number | string;
  diagnosticCode?: string;
  category?: DiagnosticCategory;
  severity?: string;
}

export interface JsonCheckDiagnostic {
  file: string;
  line: number;
  column: number;
  endLine?: number;
  endColumn?: number;
  category: DiagnosticCategory;
  code?: number | string;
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
export function diagnosticFields(diagnostic: TypeCheckDiagnostic) {
  return {
    file: diagnostic.file,
    line: diagnostic.line,
    column: diagnostic.column,
    endLine: diagnostic.endLine,
    endColumn: diagnostic.endColumn,
    severity: diagnostic.category,
    code: diagnostic.diagnosticCode ?? diagnostic.code,
    message: stripLocationSuffix(diagnostic.message),
    explanation: diagnostic.explanation,
    help: diagnostic.suggestedAction,
  };
}

const ANSI_ESCAPE_RE = new RegExp(
  `${String.fromCharCode(0x1b)}\\[[0-9;]*m`,
  "g",
);
const LOCATION_SUFFIX_RE = /\s+at line \d+, col \d+$/;

const BANNED_KEYWORD_MESSAGES = new Set(Object.values(BANNED_KEYWORDS));
const BANNED_SYMBOL_MESSAGES = new Set(Object.values(BANNED_SYMBOLS));

function stripAnsi(text: string): string {
  return text.replace(ANSI_ESCAPE_RE, "");
}

function stripLocationSuffix(message: string): string {
  return message.replace(LOCATION_SUFFIX_RE, "");
}

function splitLines(source?: string): string[] | undefined {
  if (source === undefined) return undefined;
  return source.replace(/\r\n/g, "\n").split("\n");
}

function getLine(
  lines: string[] | undefined,
  lineNumber: number,
): string | undefined {
  if (!lines || lineNumber < 1 || lineNumber > lines.length) return undefined;
  return lines[lineNumber - 1];
}

function resolveCategory(diagnostic: DiagnosticInput): DiagnosticCategory {
  if (diagnostic.category) return diagnostic.category;
  switch (diagnostic.severity) {
    case "warning":
      return "warning";
    case "suggestion":
      return "suggestion";
    case "message":
      return "message";
    default:
      return "error";
  }
}

function findBalancedEnd(
  text: string,
  openIndex: number,
  openChar: string,
  closeChar: string,
): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = openIndex; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === "\\" && i + 1 < text.length) {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === openChar) depth++;
    else if (ch === closeChar) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function splitTopLevel(text: string, delimiter: string): string[] {
  const parts: string[] = [];
  let angle = 0;
  let brace = 0;
  let paren = 0;
  let bracket = 0;
  let quote: string | null = null;
  let start = 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === "\\" && i + 1 < text.length) {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "<") angle++;
    else if (ch === ">" && text[i - 1] !== "=") angle = Math.max(0, angle - 1);
    else if (ch === "{") brace++;
    else if (ch === "}") brace = Math.max(0, brace - 1);
    else if (ch === "(") paren++;
    else if (ch === ")") paren = Math.max(0, paren - 1);
    else if (ch === "[") bracket++;
    else if (ch === "]") bracket = Math.max(0, bracket - 1);
    else if (
      ch === delimiter &&
      angle === 0 &&
      brace === 0 &&
      paren === 0 &&
      bracket === 0
    ) {
      parts.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }

  const tail = text.slice(start).trim();
  if (tail.length > 0) parts.push(tail);
  return parts;
}

function extractTopLevelObjectFields(objectType: string): string[] {
  const trimmed = objectType.trim();
  if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) return [];
  const inner = trimmed.slice(1, -1);
  const props = splitTopLevel(inner, ";");
  const fields: string[] = [];
  for (const prop of props) {
    const m = /^(?:readonly\s+)?([A-Za-z_$][A-Za-z0-9_$]*)\s*\??\s*:/.exec(
      prop.trim(),
    );
    if (m && m[1] !== "_tag") {
      fields.push(m[1]);
    }
  }
  return fields;
}

function formatMissingMatchArm(unionMember: string): string {
  const member = unionMember.trim();
  if (member.startsWith("{") && member.endsWith("}")) {
    const tagMatch = /\b_tag\s*:\s*"([^"]+)"/.exec(member);
    if (tagMatch) {
      const tag = tagMatch[1];
      const fields = extractTopLevelObjectFields(member);
      if (fields.length > 0) {
        return `| ${tag}(${fields.join(", ")}) => ???`;
      }
      return `| ${tag} => ???`;
    }
  }
  if (/^(true|false|-?\d+(?:\.\d+)?|"[^"]*"|'[^']*')$/.test(member)) {
    return `| ${member} => ???`;
  }
  return `| _ => ???`;
}

export function extractNonExhaustiveArms(message: string): string[] {
  const marker = "NonExhaustiveError<";
  const idx = message.indexOf(marker);
  if (idx === -1) return [];
  const angleStart = idx + marker.length - 1;
  const angleEnd = findBalancedEnd(message, angleStart, "<", ">");
  if (angleEnd === -1) return ["| _ => ???"];
  const inner = message.slice(angleStart + 1, angleEnd).trim();
  if (!inner) return ["| _ => ???"];

  const members = splitTopLevel(inner, "|");
  const arms: string[] = [];
  const seen = new Set<string>();
  for (const member of members) {
    const arm = formatMissingMatchArm(member);
    if (!seen.has(arm)) {
      seen.add(arm);
      arms.push(arm);
    }
  }
  return arms.length > 0 ? arms : ["| _ => ???"];
}

function collectTaggedUnions(ast: Program): TaggedUnionSchema[] {
  const schemas: TaggedUnionSchema[] = [];
  for (const decl of ast.body) {
    const inner = decl.kind === "ExportDeclaration" ? decl.declaration : decl;
    if (
      inner.kind === "SchemaDeclaration" &&
      inner.body.kind === "TaggedUnionSchema"
    ) {
      schemas.push(inner.body);
    }
  }
  return schemas;
}

function findMatchNearLine(
  ast: Program,
  line: number,
): MatchExpression | undefined {
  let best: MatchExpression | undefined;
  let bestScore = Number.POSITIVE_INFINITY;
  walkAst(ast, (node) => {
    if (node.kind === "MatchExpression") {
      const start = node.span.start.line;
      const end = node.span.end.line;
      if (line >= start && line <= end) {
        const spanSize = end - start;
        if (!best || spanSize < bestScore) {
          best = node;
          bestScore = spanSize;
        }
      } else {
        const dist = Math.min(Math.abs(line - start), Math.abs(line - end));
        if (!best && dist <= 3) {
          best = node;
          bestScore = dist + 1000;
        }
      }
    }
  });
  return best;
}

function inferMissingArmsFromSource(
  source: string | undefined,
  line: number,
  message: string,
): string[] {
  if (source !== undefined) {
    try {
      const ast = new Parser(
        new Lexer(source, "<diagnostic>").tokenize(),
        "<diagnostic>",
        source,
      ).parse();
      const matchNode = findMatchNearLine(ast, line);
      if (matchNode) {
        const handledBools = new Set<boolean>();
        const handledConstructors = new Set<string>();

        for (const arm of matchNode.arms) {
          if (
            arm.pattern.kind === "LiteralPattern" &&
            arm.pattern.literal.kind === "BooleanLiteral" &&
            !arm.guard
          ) {
            handledBools.add(arm.pattern.literal.value);
          } else if (arm.pattern.kind === "ConstructorPattern" && !arm.guard) {
            handledConstructors.add(arm.pattern.constructorName.name);
          } else if (
            arm.pattern.kind === "VariablePattern" &&
            !arm.guard &&
            arm.pattern.name.kind === "UpperIdentifier"
          ) {
            handledConstructors.add(arm.pattern.name.name);
          }
        }

        if (handledBools.size === 1) {
          return handledBools.has(true)
            ? ["| false => ???"]
            : ["| true => ???"];
        }

        if (handledConstructors.size > 0) {
          const unions = collectTaggedUnions(ast);
          for (const union of unions) {
            const variantNames = new Set(
              union.variants.map((v) => v.name.name),
            );
            const allMatch = Array.from(handledConstructors).every((c) =>
              variantNames.has(c),
            );
            if (allMatch) {
              const missingArms = union.variants
                .filter((v) => !handledConstructors.has(v.name.name))
                .map((v) =>
                  v.fields.length > 0
                    ? `| ${v.name.name}(${v.fields.map((f) => f.name.name).join(", ")}) => ???`
                    : `| ${v.name.name} => ???`,
                );
              if (missingArms.length > 0) {
                return missingArms;
              }
            }
          }
        }
      }
    } catch (error) {
      if (!(error instanceof FunScriptError)) throw error;
      // Fall back to diagnostic message parsing when source cannot be parsed.
    }
  }

  const tagMatch = /Missing variant:\s*'([^']+)'/.exec(message);
  if (tagMatch) {
    return [`| ${tagMatch[1]} => ???`];
  }
  return ["| _ => ???"];
}

function findMatchInsertPoint(
  lines: string[],
  startLine: number,
): { line: number; column: number; indent: string } | null {
  const startIdx = Math.max(0, startLine - 1);
  let firstArmIdx = -1;

  for (let i = startIdx; i < lines.length; i++) {
    const trimmed = lines[i].trimStart();
    if (trimmed.startsWith("| ")) {
      firstArmIdx = i;
      break;
    }
    if (i > startIdx && trimmed === "}") {
      break;
    }
  }

  if (firstArmIdx === -1) return null;

  const armIndentMatch = /^(\s*)/.exec(lines[firstArmIdx]);
  const armIndent = armIndentMatch ? armIndentMatch[1] : "";
  let lastArmIdx = firstArmIdx;

  for (let i = firstArmIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (trimmed === "") {
      let nextNonEmpty = i + 1;
      while (nextNonEmpty < lines.length && lines[nextNonEmpty].trim() === "") {
        nextNonEmpty++;
      }
      if (
        nextNonEmpty < lines.length &&
        lines[nextNonEmpty].startsWith(`${armIndent}| `)
      ) {
        i = nextNonEmpty - 1;
        continue;
      }
      break;
    }

    const indentLen = (/^(\s*)/.exec(line)?.[1] ?? "").length;
    if (line.startsWith(`${armIndent}| `) || indentLen > armIndent.length) {
      lastArmIdx = i;
      continue;
    }
    break;
  }

  return {
    line: lastArmIdx + 1,
    column: lines[lastArmIdx].length + 1,
    indent: armIndent,
  };
}

function extractEffectTypeAt(
  text: string,
  startIndex: number,
): { a: string; e: string; r: string; endIndex: number } | null {
  const angleStart = text.indexOf("<", startIndex);
  if (angleStart === -1) return null;
  const angleEnd = findBalancedEnd(text, angleStart, "<", ">");
  if (angleEnd === -1) return null;
  const args = splitTopLevel(text.slice(angleStart + 1, angleEnd), ",");
  if (args.length < 3) return null;
  return {
    a: args[0],
    e: args[1],
    r: args[2],
    endIndex: angleEnd,
  };
}

function collectDeclaredServices(ast: Program): string[] {
  const services: string[] = [];
  for (const decl of ast.body) {
    const inner = decl.kind === "ExportDeclaration" ? decl.declaration : decl;
    if (inner.kind === "ServiceDeclaration") {
      services.push(inner.id.name);
    }
  }
  return services;
}

function collectUsedServicesInAst(
  root: unknown,
  declaredServices: ReadonlySet<string>,
  bindingInits: ReadonlyMap<string, unknown>,
  visitedBindings: Set<string>,
  foundServices: Set<string>,
): void {
  walkAst(root, (node) => {
    if (
      node.kind === "CallExpression" &&
      node.callee.kind === "MemberExpression" &&
      node.callee.object.kind === "UpperIdentifier" &&
      declaredServices.has(node.callee.object.name)
    ) {
      foundServices.add(node.callee.object.name);
    } else if (
      node.kind === "Identifier" &&
      typeof node.name === "string" &&
      bindingInits.has(node.name) &&
      !visitedBindings.has(node.name)
    ) {
      visitedBindings.add(node.name);
      collectUsedServicesInAst(
        bindingInits.get(node.name),
        declaredServices,
        bindingInits,
        visitedBindings,
        foundServices,
      );
    }
  });
}

function inferMissingServicesFromSource(
  source: string | undefined,
  line: number,
  message: string,
): { matched: boolean; services: string[] } {
  const friendly = /^Missing services? (.+) in Effect environment\.$/.exec(
    message,
  );
  if (friendly) {
    return {
      matched: true,
      services: friendly[1]
        .split(",")
        .map((service) => service.trim())
        .filter(Boolean),
    };
  }
  const mismatch =
    /^Effect error channel mismatch: expected (.+), got (.+)\.$/.exec(message);
  if (!mismatch || mismatch[1].trim() !== mismatch[2].trim()) {
    return { matched: false, services: [] };
  }
  if (source === undefined) {
    return { matched: true, services: [] };
  }

  try {
    const ast = new Parser(
      new Lexer(source, "<diagnostic>").tokenize(),
      "<diagnostic>",
      source,
    ).parse();
    const declared = collectDeclaredServices(ast);
    if (declared.length === 0) {
      return { matched: true, services: [] };
    }
    const declaredSet = new Set(declared);
    const bindingInits = new Map<string, unknown>();
    let targetNode: unknown;

    for (const decl of ast.body) {
      const inner = decl.kind === "ExportDeclaration" ? decl.declaration : decl;
      if (inner.kind === "BindingDeclaration") {
        if (
          inner.id.kind === "Identifier" ||
          inner.id.kind === "UpperIdentifier"
        ) {
          bindingInits.set(inner.id.name, inner.init);
        }
        if (line >= decl.span.start.line && line <= decl.span.end.line) {
          targetNode = inner.init;
        }
      }
    }

    const found = new Set<string>();
    collectUsedServicesInAst(
      targetNode ?? ast,
      declaredSet,
      bindingInits,
      new Set<string>(),
      found,
    );
    const ordered = declared.filter((name) => found.has(name));
    return { matched: true, services: ordered };
  } catch (error) {
    if (!(error instanceof FunScriptError)) throw error;
    return { matched: true, services: [] };
  }
}

function extractMissingServices(message: string): string[] {
  const sourceEffectMatch =
    /(?:Argument of type|Type)\s+'(?:Effect\.)?Effect</.exec(message);
  if (!sourceEffectMatch) return [];

  const sourceEffect = extractEffectTypeAt(message, sourceEffectMatch.index);
  if (!sourceEffect) return [];

  const afterSource = message.slice(sourceEffect.endIndex + 1);
  const targetEffectMatch =
    /is not assignable to (?:parameter of )?type\s+'(?:Effect\.)?Effect</.exec(
      afterSource,
    );
  if (!targetEffectMatch) return [];

  const targetEffect = extractEffectTypeAt(
    afterSource,
    targetEffectMatch.index,
  );
  if (!targetEffect) return [];

  const actualServices = splitTopLevel(sourceEffect.r, "|").filter(
    (s) => s.length > 0 && s !== "never" && s !== "unknown" && s !== "any",
  );
  const expectedServices = new Set(
    splitTopLevel(targetEffect.r, "|").filter(
      (s) => s.length > 0 && s !== "never",
    ),
  );

  return actualServices.filter((s) => !expectedServices.has(s));
}

function toLiveLayerName(serviceType: string): string {
  const base = serviceType.replace(/<.*>$/, "").trim();
  return `${base}Live`;
}

function hasBalancedDelimiters(text: string): boolean {
  let paren = 0;
  let brace = 0;
  let bracket = 0;
  let quote: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === "\\" && i + 1 < text.length) {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "(") paren++;
    else if (ch === ")") paren--;
    else if (ch === "{") brace++;
    else if (ch === "}") brace--;
    else if (ch === "[") bracket++;
    else if (ch === "]") bracket--;
    if (paren < 0 || brace < 0 || bracket < 0) return false;
  }
  return paren === 0 && brace === 0 && bracket === 0 && quote === null;
}

/**
 * Find the end of a multi-line expression that starts with a balanced
 * delimiter. Used to append a provide pipeline after `effect { ... }` blocks.
 */
function findBalancedExpressionEnd(
  lines: string[],
  startLine: number,
  startColumn: number,
): { line: number; column: number } | null {
  let depth = 0;
  let seen = false;
  let quote: string | null = null;
  let escaped = false;
  let blockComment = false;

  for (let li = startLine - 1; li < lines.length; li++) {
    const text = lines[li];
    let lineComment = false;
    const from = li === startLine - 1 ? Math.max(0, startColumn - 1) : 0;
    for (let i = from; i < text.length; i++) {
      const ch = text[i];
      const next = text[i + 1];
      if (lineComment) break;
      if (blockComment) {
        if (ch === "*" && next === "/") {
          blockComment = false;
          i++;
        }
        continue;
      }
      if (quote) {
        if (escaped) escaped = false;
        else if (ch === "\\") escaped = true;
        else if (ch === quote) quote = null;
        continue;
      }
      if (ch === "/" && next === "/") {
        lineComment = true;
        break;
      }
      if (ch === "/" && next === "*") {
        blockComment = true;
        i++;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === "`") {
        quote = ch;
        seen = true;
        continue;
      }
      if (ch === "{" || ch === "(" || ch === "[") {
        depth++;
        seen = true;
        continue;
      }
      if (ch === "}" || ch === ")" || ch === "]") {
        if (depth > 0) depth--;
        if (seen && depth === 0) return { line: li + 1, column: i + 2 };
      }
    }
  }
  return null;
}

function buildProvideServiceEdits(
  diagnostic: DiagnosticInput,
  lines: string[] | undefined,
  provideChain: string,
): SuggestedEdit[] {
  const lineText = getLine(lines, diagnostic.line);
  if (!lineText) return [];

  if (
    diagnostic.endLine === diagnostic.line &&
    diagnostic.endColumn !== undefined
  ) {
    const startIdx = Math.max(0, diagnostic.column - 1);
    const endIdx = Math.min(lineText.length, diagnostic.endColumn - 1);
    const spanText = lineText.slice(startIdx, endIdx);
    const before = lineText.slice(0, startIdx);
    const after = lineText.slice(endIdx);

    const isBindingLhs =
      /^\s*(?:export\s+)?(?:mut\s+)?$/.test(before) &&
      (/^\s*=/.test(after) || /^\s*:[^=]*=/.test(after));

    if (isBindingLhs) {
      const eqIdx = lineText.indexOf("=", endIdx);
      if (eqIdx !== -1) {
        const rhsRaw = lineText.slice(eqIdx + 1);
        const leadingSpaces = rhsRaw.length - rhsRaw.trimStart().length;
        const rhsStartIdx = eqIdx + 1 + leadingSpaces;
        const rhsTrimmed = lineText.slice(rhsStartIdx).trimEnd();
        if (
          rhsTrimmed.length > 0 &&
          !rhsTrimmed.endsWith("{") &&
          hasBalancedDelimiters(rhsTrimmed)
        ) {
          return [
            {
              file: diagnostic.file,
              startLine: diagnostic.line,
              startColumn: rhsStartIdx + 1,
              endLine: diagnostic.line,
              endColumn: rhsStartIdx + rhsTrimmed.length + 1,
              replacement: `${rhsTrimmed} ${provideChain}`,
              description: `Provide required service(s) with '${provideChain}'`,
            },
          ];
        }
        if (lines && rhsTrimmed.startsWith("effect {")) {
          const end = findBalancedExpressionEnd(
            lines,
            diagnostic.line,
            rhsStartIdx + 1,
          );
          if (end) {
            return [
              {
                file: diagnostic.file,
                startLine: end.line,
                startColumn: end.column,
                endLine: end.line,
                endColumn: end.column,
                replacement: ` ${provideChain}`,
                description: `Provide required service(s) with '${provideChain}'`,
              },
            ];
          }
        }
      }
      return [];
    }

    if (
      spanText.length > 0 &&
      !spanText.endsWith("{") &&
      hasBalancedDelimiters(spanText)
    ) {
      return [
        {
          file: diagnostic.file,
          startLine: diagnostic.line,
          startColumn: diagnostic.column,
          endLine: diagnostic.line,
          endColumn: diagnostic.endColumn,
          replacement: `${spanText} ${provideChain}`,
          description: `Provide required service(s) with '${provideChain}'`,
        },
      ];
    }
  }

  return [];
}

function buildBannedSyntaxHints(
  diagnostic: DiagnosticInput,
  coreMsg: string,
  lines: string[] | undefined,
): DiagnosticRepairHint[] {
  const lineText = getLine(lines, diagnostic.line);
  const startIdx = Math.max(0, diagnostic.column - 1);
  const rest = lineText ? lineText.slice(startIdx) : "";
  const edits: SuggestedEdit[] = [];

  if (lineText) {
    if (coreMsg === BANNED_KEYWORDS.let || coreMsg === BANNED_KEYWORDS.const) {
      const m = /^(let|const)\s+/.exec(rest);
      if (m) {
        edits.push({
          file: diagnostic.file,
          startLine: diagnostic.line,
          startColumn: diagnostic.column,
          endLine: diagnostic.line,
          endColumn: diagnostic.column + m[0].length,
          replacement: "",
          description: `Remove '${m[1]}' (FunkScript bindings are immutable by default)`,
        });
      }
    } else if (coreMsg === BANNED_KEYWORDS.var) {
      const m = /^var\b/.exec(rest);
      if (m) {
        edits.push({
          file: diagnostic.file,
          startLine: diagnostic.line,
          startColumn: diagnostic.column,
          endLine: diagnostic.line,
          endColumn: diagnostic.column + 3,
          replacement: "mut",
          description: "Replace 'var' with 'mut'",
        });
      }
    } else if (coreMsg === BANNED_KEYWORDS.return) {
      const m = /^return\b/.exec(rest);
      if (m) {
        edits.push({
          file: diagnostic.file,
          startLine: diagnostic.line,
          startColumn: diagnostic.column,
          endLine: diagnostic.line,
          endColumn: diagnostic.column + 6,
          replacement: "=>",
          description: "Replace 'return' with '=>'",
        });
      }
    } else if (coreMsg === BANNED_KEYWORDS.type) {
      const m = /^type\b/.exec(rest);
      if (m) {
        edits.push({
          file: diagnostic.file,
          startLine: diagnostic.line,
          startColumn: diagnostic.column,
          endLine: diagnostic.line,
          endColumn: diagnostic.column + 4,
          replacement: "schema",
          description: "Replace 'type' with 'schema'",
        });
      }
    } else if (coreMsg === BANNED_SYMBOLS["&&"] && rest.startsWith("&&")) {
      edits.push({
        file: diagnostic.file,
        startLine: diagnostic.line,
        startColumn: diagnostic.column,
        endLine: diagnostic.line,
        endColumn: diagnostic.column + 2,
        replacement: "and",
        description: "Replace '&&' with 'and'",
      });
    } else if (coreMsg === BANNED_SYMBOLS["||"] && rest.startsWith("||")) {
      edits.push({
        file: diagnostic.file,
        startLine: diagnostic.line,
        startColumn: diagnostic.column,
        endLine: diagnostic.line,
        endColumn: diagnostic.column + 2,
        replacement: "or",
        description: "Replace '||' with 'or'",
      });
    } else if (
      coreMsg === BANNED_SYMBOLS["!"] &&
      rest.startsWith("!") &&
      !rest.startsWith("!=")
    ) {
      edits.push({
        file: diagnostic.file,
        startLine: diagnostic.line,
        startColumn: diagnostic.column,
        endLine: diagnostic.line,
        endColumn: diagnostic.column + 1,
        replacement: rest.startsWith("! ") ? "not" : "not ",
        description: "Replace '!' with 'not'",
      });
    } else if (coreMsg === BANNED_SYMBOLS["==="] && rest.startsWith("===")) {
      edits.push({
        file: diagnostic.file,
        startLine: diagnostic.line,
        startColumn: diagnostic.column,
        endLine: diagnostic.line,
        endColumn: diagnostic.column + 3,
        replacement: "@=",
        description: "Replace '===' with '@='",
      });
    } else if (coreMsg === BANNED_SYMBOLS["!=="] && rest.startsWith("!==")) {
      edits.push({
        file: diagnostic.file,
        startLine: diagnostic.line,
        startColumn: diagnostic.column,
        endLine: diagnostic.line,
        endColumn: diagnostic.column + 3,
        replacement: "@!",
        description: "Replace '!==' with '@!'",
      });
    } else if (coreMsg === BANNED_SYMBOLS["=="] && rest.startsWith("==")) {
      edits.push({
        file: diagnostic.file,
        startLine: diagnostic.line,
        startColumn: diagnostic.column,
        endLine: diagnostic.line,
        endColumn: diagnostic.column + 2,
        replacement: "#=",
        description: "Replace '==' with '#=' (value equality)",
      });
    } else if (coreMsg === BANNED_SYMBOLS["!="] && rest.startsWith("!=")) {
      edits.push({
        file: diagnostic.file,
        startLine: diagnostic.line,
        startColumn: diagnostic.column,
        endLine: diagnostic.line,
        endColumn: diagnostic.column + 2,
        replacement: "#!",
        description: "Replace '!=' with '#!' (value inequality)",
      });
    } else if (coreMsg === BANNED_SYMBOLS[";"] && rest.startsWith(";")) {
      edits.push({
        file: diagnostic.file,
        startLine: diagnostic.line,
        startColumn: diagnostic.column,
        endLine: diagnostic.line,
        endColumn: diagnostic.column + 1,
        replacement: "",
        description: "Remove semicolon (FunkScript uses newlines)",
      });
    } else if (
      coreMsg.startsWith("Tabs are not allowed") &&
      rest.startsWith("\t")
    ) {
      edits.push({
        file: diagnostic.file,
        startLine: diagnostic.line,
        startColumn: diagnostic.column,
        endLine: diagnostic.line,
        endColumn: diagnostic.column + 1,
        replacement: "  ",
        description: "Replace tab with 2 spaces",
      });
    } else if (coreMsg.startsWith("Reference identity operator '@='")) {
      const opIdx =
        lineText.indexOf("@=", startIdx) !== -1
          ? lineText.indexOf("@=", startIdx)
          : lineText.indexOf("@=");
      if (opIdx !== -1) {
        edits.push({
          file: diagnostic.file,
          startLine: diagnostic.line,
          startColumn: opIdx + 1,
          endLine: diagnostic.line,
          endColumn: opIdx + 3,
          replacement: "#=",
          description: "Replace '@=' with '#=' for value equality",
        });
      }
    } else if (coreMsg.startsWith("Reference identity operator '@!'")) {
      const opIdx =
        lineText.indexOf("@!", startIdx) !== -1
          ? lineText.indexOf("@!", startIdx)
          : lineText.indexOf("@!");
      if (opIdx !== -1) {
        edits.push({
          file: diagnostic.file,
          startLine: diagnostic.line,
          startColumn: opIdx + 1,
          endLine: diagnostic.line,
          endColumn: opIdx + 3,
          replacement: "#!",
          description: "Replace '@!' with '#!' for value inequality",
        });
      }
    }
  }

  return [
    {
      kind: "replace-banned-syntax",
      description: coreMsg,
      edits,
    },
  ];
}

function isBannedSyntaxMessage(coreMsg: string): boolean {
  return (
    BANNED_KEYWORD_MESSAGES.has(coreMsg) ||
    BANNED_SYMBOL_MESSAGES.has(coreMsg) ||
    coreMsg.startsWith("Tabs are not allowed for indentation") ||
    coreMsg.startsWith("Reference identity operator '") ||
    coreMsg.includes("is only available for numbers; this operand has type") ||
    coreMsg.startsWith("Early return 'when (...) =>' is rejected") ||
    coreMsg.startsWith(
      "Early returns ('when (...) =>') are disabled by default",
    )
  );
}

/**
 * Deterministically classifies a FunkScript or TypeScript check diagnostic
 * and generates structured repair hints and suggested source edits.
 */
export function classifyDiagnostic(
  diagnostic: DiagnosticInput,
  source?: string,
): { funCode: FunDiagnosticCode; repairHints: DiagnosticRepairHint[] } {
  const message = stripAnsi(diagnostic.message);
  const coreMsg = stripLocationSuffix(message);
  const lines = splitLines(source);
  const category = resolveCategory(diagnostic);

  if (
    coreMsg.startsWith(
      "Non-final bare expression in effect block is not executed",
    )
  ) {
    const edits: SuggestedEdit[] = [];
    const lineText = getLine(lines, diagnostic.line);
    if (lineText) {
      const startIdx = Math.max(0, diagnostic.column - 1);
      const endIdx =
        diagnostic.endLine === diagnostic.line &&
        diagnostic.endColumn !== undefined &&
        diagnostic.endColumn - 1 > startIdx &&
        diagnostic.endColumn - 1 <= lineText.length
          ? diagnostic.endColumn - 1
          : lineText.trimEnd().length;
      const exprText = lineText.slice(startIdx, endIdx);
      if (exprText.trim().length > 0) {
        edits.push({
          file: diagnostic.file,
          startLine: diagnostic.line,
          startColumn: diagnostic.column,
          endLine: diagnostic.line,
          endColumn: endIdx + 1,
          replacement: `_ <- ${exprText}`,
          description: `Execute and discard effect with '_ <- ${exprText}'`,
        });
      }
    }
    return {
      funCode: "FUN_NON_FINAL_EFFECT",
      repairHints: [
        {
          kind: "discard-effect-bind",
          description:
            "Use '_ <- <expr>' to execute and discard an effect, or 'name <- <expr>' to bind its result.",
          edits,
        },
      ],
    };
  }

  if (
    coreMsg.startsWith(
      "Effect block must end with an explicit '=> returnValue'",
    ) ||
    coreMsg.startsWith("Effect block return must be the final statement")
  ) {
    return {
      funCode: "FUN_EFFECT_MISSING_RETURN",
      repairHints: [
        {
          kind: "explicit-return",
          description:
            "End the effect block with an explicit '=> <value>' return statement (for example '=> ()').",
          edits: [],
        },
      ],
    };
  }

  if (
    coreMsg.startsWith(
      "Function block must end with an explicit '=> returnValue'",
    )
  ) {
    return {
      funCode: "FUN_FUNCTION_MISSING_RETURN",
      repairHints: [
        {
          kind: "explicit-return",
          description:
            "End the function block with an explicit '=> <value>' return statement.",
          edits: [],
        },
      ],
    };
  }

  if (isBannedSyntaxMessage(coreMsg)) {
    return {
      funCode: "FUN_BANNED_SYNTAX",
      repairHints: buildBannedSyntaxHints(diagnostic, coreMsg, lines),
    };
  }

  if (
    diagnostic.code === "SYNTAX" ||
    diagnostic.code === "FS_SYNTAX" ||
    diagnostic.diagnosticCode === "FS_SYNTAX"
  ) {
    return {
      funCode: "FUN_PARSE_ERROR",
      repairHints: [],
    };
  }

  if (
    message.includes("NonExhaustiveError<") ||
    diagnostic.code === "NON_EXHAUSTIVE_MATCH" ||
    diagnostic.diagnosticCode === "FS_NON_EXHAUSTIVE_MATCH" ||
    message.startsWith("Pattern match is not exhaustive.")
  ) {
    const arms = message.includes("NonExhaustiveError<")
      ? extractNonExhaustiveArms(message)
      : inferMissingArmsFromSource(source, diagnostic.line, message);
    const edits: SuggestedEdit[] = [];
    if (lines) {
      const insertPoint = findMatchInsertPoint(lines, diagnostic.line);
      if (insertPoint) {
        const formattedArms = arms
          .map((arm) => `${insertPoint.indent}${arm}`)
          .join("\n");
        edits.push({
          file: diagnostic.file,
          startLine: insertPoint.line,
          startColumn: insertPoint.column,
          endLine: insertPoint.line,
          endColumn: insertPoint.column,
          replacement: `\n${formattedArms}`,
          description: `Append missing match arm${arms.length === 1 ? "" : "s"}`,
        });
      }
    }
    return {
      funCode: "FUN_NON_EXHAUSTIVE_MATCH",
      repairHints: [
        {
          kind: "add-match-arms",
          description: `Add missing match arm${arms.length === 1 ? "" : "s"}: ${arms.join(", ")}`,
          edits,
        },
      ],
    };
  }

  const missingServices = extractMissingServices(message);
  if (missingServices.length > 0) {
    const provideChain = missingServices
      .map((svc) => `|> Effect.provide(${toLiveLayerName(svc)})`)
      .join(" ");
    const edits = buildProvideServiceEdits(diagnostic, lines, provideChain);
    return {
      funCode: "FUN_MISSING_SERVICE",
      repairHints: [
        {
          kind: "provide-service",
          description: `Provide missing service(s) (${missingServices.join(", ")}) using '${provideChain}'.`,
          edits,
        },
      ],
    };
  }

  const inferredServices = inferMissingServicesFromSource(
    source,
    diagnostic.line,
    coreMsg,
  );
  if (inferredServices.matched) {
    if (inferredServices.services.length > 0) {
      const provideChain = inferredServices.services
        .map((svc) => `|> Effect.provide(${toLiveLayerName(svc)})`)
        .join(" ");
      const edits = buildProvideServiceEdits(diagnostic, lines, provideChain);
      return {
        funCode: "FUN_MISSING_SERVICE",
        repairHints: [
          {
            kind: "provide-service",
            description: `Provide missing service(s) (${inferredServices.services.join(", ")}) using '${provideChain}'.`,
            edits,
          },
        ],
      };
    }
    return {
      funCode: "FUN_MISSING_SERVICE",
      repairHints: [
        {
          kind: "provide-service",
          description:
            "Provide required Effect service(s) using '|> Effect.provide(<Service>Live)'.",
          edits: [],
        },
      ],
    };
  }

  if (category === "warning") {
    return {
      funCode: "FUN_WARNING",
      repairHints: [],
    };
  }

  const repairHints: DiagnosticRepairHint[] = [];
  if (/Property '[^']+' does not exist on type 'Option<[^>]+>'/.test(message)) {
    repairHints.push({
      kind: "unwrap-option",
      description:
        "Untrusted 'js' calls return Option<unknown>; validate or match with Option.match / Schema.decodeUnknown before accessing properties.",
      edits: [],
    });
  }

  return {
    funCode: "FUN_TYPE_ERROR",
    repairHints,
  };
}

/**
 * Attaches classification and repair hints to a 0.2.6 TypeCheckDiagnostic or CLI JSON
 * diagnostic entry while preserving all existing fields.
 */
export function attachRepairHints<T extends DiagnosticInput>(
  diagnostic: T,
  source?: string,
): T & {
  funCode: FunDiagnosticCode;
  repairHints: DiagnosticRepairHint[];
} {
  const { funCode, repairHints } = classifyDiagnostic(diagnostic, source);
  return {
    ...diagnostic,
    funCode,
    repairHints,
  };
}

/**
 * Enriches a TypeCheckResult with FunkScript diagnostic codes and repair metadata,
 * omitting ANSI-formatted text fields for clean machine-readable JSON output.
 */
export function enrichCheckResult(
  result: TypeCheckResult,
  sourcesByFile?: Record<string, string>,
): JsonCheckReport {
  const diagnostics: JsonCheckDiagnostic[] = result.diagnostics.map(
    (d: TypeCheckDiagnostic) => {
      const source = sourcesByFile?.[d.file];
      const { funCode, repairHints } = classifyDiagnostic(d, source);
      const entry: JsonCheckDiagnostic = {
        file: d.file,
        line: d.line,
        column: d.column,
        ...(d.endLine !== undefined ? { endLine: d.endLine } : {}),
        ...(d.endColumn !== undefined ? { endColumn: d.endColumn } : {}),
        category: d.category,
        ...(d.code !== undefined ? { code: d.code } : {}),
        message: stripAnsi(d.message),
        funCode,
        repairHints,
      };
      return entry;
    },
  );

  return {
    schemaVersion: 1,
    success: result.success,
    errorCount: result.errorCount,
    warningCount: result.warningCount,
    diagnostics,
  };
}

/**
 * Formats a TypeCheckResult as deterministic, pretty-printed JSON.
 */
export function formatCheckJson(
  result: TypeCheckResult,
  sourcesByFile?: Record<string, string>,
): string {
  return JSON.stringify(enrichCheckResult(result, sourcesByFile), null, 2);
}
