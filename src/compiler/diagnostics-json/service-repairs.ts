import type { Program } from "../../ast/types.js";
import { walkAst } from "../../ast/walk.js";
import { FunkScriptError } from "../../errors.js";
import { Lexer } from "../../lexer/lexer.js";
import { Parser } from "../../parser/parser.js";
import type { DiagnosticInput, SuggestedEdit } from "./types.js";
import { findBalancedEnd, getLine, splitTopLevel } from "./common.js";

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

export function inferMissingServicesFromSource(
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
    if (!(error instanceof FunkScriptError)) throw error;
    return { matched: true, services: [] };
  }
}

export function extractMissingServices(message: string): string[] {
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

export function toLiveLayerName(serviceType: string): string {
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

export function buildProvideServiceEdits(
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
