import type { Program } from "../../ast/types.js";
import { walkAst } from "../../ast/walk.js";
import { FunkScriptError } from "../../errors.js";
import { Lexer } from "../../lexer/lexer.js";
import { Parser } from "../../parser/parser.js";
import type { DiagnosticInput, SuggestedEdit } from "./types.js";
import {
  findBalancedEnd,
  getLine,
  hasBalancedDelimiters,
  splitTopLevel,
} from "./common.js";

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
    a: args[0]!,
    e: args[1]!,
    r: args[2]!,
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
  if (friendly?.[1]) {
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
  if (
    !mismatch?.[1] ||
    !mismatch[2] ||
    mismatch[1].trim() !== mismatch[2].trim()
  ) {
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

/** Locate the closing brace of an effect block in one-based source coordinates. */
function findEffectBlockEnd(
  lines: string[],
  startLine: number,
  startColumn: number,
) {
  const text = lines.slice(startLine - 1).join("\n");
  const open = text.indexOf("{", startColumn - 1);
  if (open < 0) return null;
  const end = findBalancedEnd(text, open, "{", "}");
  if (end < 0) return null;
  const prefix = text.slice(0, end + 1).split("\n");
  return {
    line: startLine + prefix.length - 1,
    column: prefix.at(-1)!.length + 1,
  };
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
          const end = findEffectBlockEnd(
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
