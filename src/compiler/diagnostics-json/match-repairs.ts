import type {
  MatchExpression,
  Program,
  TaggedUnionSchema,
} from "../../ast/types.js";
import { walkAst } from "../../ast/walk.js";
import { FunkScriptError } from "../../errors.js";
import { Lexer } from "../../lexer/lexer.js";
import { Parser } from "../../parser/parser.js";
import { findBalancedEnd, splitTopLevel } from "./common.js";

function extractTopLevelObjectFields(objectType: string): string[] {
  const trimmed = objectType.trim();
  if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) return [];
  const inner = trimmed.slice(1, -1);
  const props = splitTopLevel(inner, ";");
  const fields: string[] = [];
  for (const prop of props) {
    const m =
      /^(?:readonly\s+)?([\p{ID_Start}_$][\p{ID_Continue}$]*)\s*\??\s*:/u.exec(
        prop.trim(),
      );
    if (m?.[1] && m[1] !== "_tag") {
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

export function inferMissingArmsFromSource(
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
      if (!(error instanceof FunkScriptError)) throw error;
      // Fall back to diagnostic message parsing when source cannot be parsed.
    }
  }

  const tagMatch = /Missing variant:\s*'([^']+)'/.exec(message);
  if (tagMatch) {
    return [`| ${tagMatch[1]} => ???`];
  }
  return ["| _ => ???"];
}

export function findMatchInsertPoint(
  lines: string[],
  startLine: number,
): { line: number; column: number; indent: string } | null {
  const startIdx = Math.max(0, startLine - 1);
  let firstArmIdx = -1;

  for (let i = startIdx; i < lines.length; i++) {
    const trimmed = lines[i]?.trimStart() ?? "";
    if (trimmed.startsWith("| ")) {
      firstArmIdx = i;
      break;
    }
    if (i > startIdx && trimmed === "}") {
      break;
    }
  }

  if (firstArmIdx === -1) return null;

  const armIndentMatch = /^(\s*)/.exec(lines[firstArmIdx] ?? "");
  const armIndent = armIndentMatch?.[1] ?? "";
  let lastArmIdx = firstArmIdx;

  for (let i = firstArmIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (line === undefined) continue;
    const trimmed = line.trim();
    if (trimmed === "") {
      let nextNonEmpty = i + 1;
      while (
        nextNonEmpty < lines.length &&
        lines[nextNonEmpty]?.trim() === ""
      ) {
        nextNonEmpty++;
      }
      if (
        nextNonEmpty < lines.length &&
        lines[nextNonEmpty]?.startsWith(`${armIndent}| `)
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
    column: (lines[lastArmIdx]?.length ?? 0) + 1,
    indent: armIndent,
  };
}
