export interface Comment {
  text: string;
  line: number;
  col: number;
  isTrailing: boolean;
}

export function extractComments(source: string): Comment[] {
  const comments: Comment[] = [];
  let inString = false;
  let inTemplate = false;
  let escape = false;
  let line = 1;
  let col = 1;
  let lineHasCode = false;
  const braceStack: (
    "string" | "template" | "interpolation" | "template_interpolation" | "brace"
  )[] = [];

  for (let i = 0; i < source.length; i++) {
    const c = source[i];

    if (c === "\n") {
      line++;
      col = 1;
      lineHasCode = false;
      continue;
    }

    if (inString) {
      if (escape) {
        escape = false;
      } else if (c === "\\") {
        escape = true;
      } else if (c === '"') {
        inString = false;
        if (
          braceStack.length > 0 &&
          braceStack[braceStack.length - 1] === "string"
        ) {
          braceStack.pop();
        }
      } else if (c === "{") {
        braceStack.push("interpolation");
        inString = false;
      }
      col++;
      continue;
    }

    if (inTemplate) {
      if (escape) {
        escape = false;
      } else if (c === "\\") {
        escape = true;
      } else if (c === "`") {
        inTemplate = false;
        if (
          braceStack.length > 0 &&
          braceStack[braceStack.length - 1] === "template"
        ) {
          braceStack.pop();
        }
      } else if (c === "$" && source[i + 1] === "{") {
        braceStack.push("template_interpolation");
        inTemplate = false;
        i++;
        col++;
      } else if (c === "{") {
        braceStack.push("template_interpolation");
        inTemplate = false;
      }
      col++;
      continue;
    }

    if (c === '"') {
      inString = true;
      braceStack.push("string");
      lineHasCode = true;
      col++;
      continue;
    }

    if (c === "`") {
      inTemplate = true;
      braceStack.push("template");
      lineHasCode = true;
      col++;
      continue;
    }

    if (c === "{") {
      braceStack.push("brace");
      lineHasCode = true;
      col++;
      continue;
    }

    if (c === "}" && braceStack.length > 0) {
      const top = braceStack[braceStack.length - 1];
      if (top === "brace") {
        braceStack.pop();
        lineHasCode = true;
        col++;
        continue;
      }
      if (top === "interpolation") {
        braceStack.pop();
        inString = true;
        col++;
        continue;
      }
      if (top === "template_interpolation") {
        braceStack.pop();
        inTemplate = true;
        col++;
        continue;
      }
    }

    if (c === "/" && source[i + 1] === "/") {
      let end = i;
      while (
        end < source.length &&
        source[end] !== "\n" &&
        source[end] !== "\r"
      ) {
        end++;
      }
      const rawText = source.slice(i, end).trimEnd();
      let text = rawText;
      if (rawText.startsWith("//")) {
        const afterSlashes = rawText.slice(2);
        if (afterSlashes.length > 0 && !afterSlashes.startsWith(" ")) {
          text = "// " + afterSlashes;
        }
      }
      comments.push({
        text,
        line,
        col,
        isTrailing: lineHasCode,
      });
      col += end - i;
      i = end - 1;
      continue;
    }

    if (c !== " " && c !== "\t" && c !== "\r") {
      lineHasCode = true;
    }
    col++;
  }

  return comments;
}

import type { Program, Span } from "../ast/types.js";
import { walkAst } from "../ast/walk.js";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AstInspectNode = { kind: string; span?: Span; [key: string]: any };

export class CommentAttachments {
  readonly leadingComments = new Map<AstInspectNode, Comment[]>();
  readonly trailingComments = new Map<number, Comment>();
  readonly eofComments: Comment[] = [];
  private readonly comments: Comment[];
  constructor(
    private readonly ast: Program,
    source: string,
  ) {
    this.comments = extractComments(source);
    this.attachComments();
  }
  private attachComments(): void {
    const standaloneComments: Comment[] = [];
    const rawCodeRanges: Array<{ start: number; end: number }> = [];
    walkAst(this.ast, (node) => {
      const kind = node.kind;
      if (
        (kind === "TsEscapeDeclaration" ||
          kind === "TsEscapeExpression" ||
          kind === "TsEscapeTypeNode" ||
          kind === "AsDeclaration") &&
        node.span &&
        typeof node.span === "object"
      ) {
        const span = node.span as {
          start?: { line?: number };
          end?: { line?: number };
        };
        if (
          typeof span.start?.line === "number" &&
          typeof span.end?.line === "number"
        ) {
          rawCodeRanges.push({ start: span.start.line, end: span.end.line });
        }
        return false;
      }
      if (kind === "ImportDeclaration" && node.span) {
        const span = node.span as Span;
        // Import formatting handles comments within the declaration itself.
        // The end line is excluded so a trailing declaration comment is handled normally.
        if (span.end.line > span.start.line) {
          rawCodeRanges.push({
            start: span.start.line,
            end: span.end.line - 1,
          });
        }
      }
    });

    for (const c of this.comments) {
      // Comments in raw TypeScript escapes are already preserved verbatim by
      // formatTsEscape; attaching them to surrounding FunkScript nodes duplicates them.
      if (
        rawCodeRanges.some(
          (range) => c.line >= range.start && c.line <= range.end,
        )
      )
        continue;
      if (c.isTrailing) {
        this.trailingComments.set(c.line, c);
      } else {
        standaloneComments.push(c);
      }
    }

    for (const c of standaloneComments) {
      const target = this.findCommentTarget(this.ast, c.line);
      if (target) {
        let list = this.leadingComments.get(target);
        if (!list) {
          list = [];
          this.leadingComments.set(target, list);
        }
        list.push(c);
      } else {
        this.eofComments.push(c);
      }
    }
  }

  private findCommentTarget(
    node: AstInspectNode,
    commentLine: number,
  ): AstInspectNode | null {
    const children = this.getNodeChildren(node);
    if (!children || children.length === 0) {
      return null;
    }

    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      if (!child || !child.span) continue;

      if (commentLine <= child.span.start.line) {
        return child;
      }

      const inner = this.findCommentTarget(child, commentLine);
      if (inner) {
        return inner;
      }
    }

    return null;
  }

  private getNodeChildren(node: AstInspectNode): AstInspectNode[] | null {
    if (!node) return null;
    const n = node as {
      body?: unknown;
      declaration?: AstInspectNode;
      expression?: AstInspectNode;
      init?: AstInspectNode;
      targetType?: AstInspectNode;
      fields?: AstInspectNode[];
      variants?: AstInspectNode[];
      typeArguments?: AstInspectNode[];
      members?: AstInspectNode[];
      statements?: AstInspectNode[];
      finalExpression?: AstInspectNode;
      arms?: AstInspectNode[];
      entries?: AstInspectNode[];
      left?: AstInspectNode;
      right?: AstInspectNode;
      consequent?: AstInspectNode;
    };
    switch (node.kind) {
      case "Program":
        return n.body as AstInspectNode[];
      case "ExportDeclaration":
        return [n.declaration!];
      case "ExportDefaultDeclaration":
        return [n.expression!];
      case "BindingDeclaration":
        return [n.init!];
      case "SchemaDeclaration":
        return this.getNodeChildren(n.body as AstInspectNode);
      case "TsDerivedSchema":
        return [n.targetType!];
      case "RecordSchema":
        return n.fields!;
      case "TaggedUnionSchema":
        return n.variants!;
      case "ImportedTsSchema":
        return n.typeArguments!;
      case "ServiceDeclaration":
        return n.members!;
      case "BlockStatement":
        return [
          ...(n.statements ?? []),
          ...(n.finalExpression ? [n.finalExpression] : []),
        ];
      case "WhenStatement":
        return n.consequent ? [n.consequent] : [];
      case "EffectBlockExpression":
        return [
          ...((n.body as AstInspectNode[] | undefined) ?? []),
          ...(n.finalExpression ? [n.finalExpression] : []),
        ];
      case "MatchExpression":
        return n.arms!;
      case "MatchArm":
        return [n.body as AstInspectNode];
      case "FunctionExpression": {
        const body = n.body as
          | {
              kind?: string;
              statements?: AstInspectNode[];
              finalExpression?: AstInspectNode;
            }
          | undefined;
        if (body?.kind === "BlockStatement") {
          return [
            ...(body.statements ?? []),
            ...(body.finalExpression ? [body.finalExpression] : []),
          ];
        }
        return [n.body as AstInspectNode];
      }
      case "RecordExpression":
        return n.entries!;
      case "PipelineExpression": {
        const steps: AstInspectNode[] = [];
        let curr: AstInspectNode = node;
        while (curr.kind === "PipelineExpression") {
          const pipeNode = curr as {
            left?: AstInspectNode;
            right?: AstInspectNode;
          };
          steps.unshift(pipeNode.right!);
          curr = pipeNode.left!;
        }
        steps.unshift(curr);
        return steps;
      }
      default:
        return null;
    }
  }
}
