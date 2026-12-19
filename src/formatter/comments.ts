export interface Comment {
  text: string;
  line: number;
  col: number;
  isTrailing: boolean;
}

export function extractComments(
  source: string,
  regexEnds?: ReadonlyMap<number, number>,
): Comment[] {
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
    const end = regexEnds?.get(i);
    if (end !== undefined) {
      col += end - i;
      i = end - 1;
      lineHasCode = true;
      continue;
    }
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

import type { ASTNode, Expression, Program } from "../ast/types.js";
import { walkAst } from "../ast/walk.js";

export class CommentAttachments {
  readonly leadingComments = new Map<ASTNode, Comment[]>();
  readonly trailingComments = new Map<number, Comment>();
  readonly eofComments: Comment[] = [];

  constructor(
    private readonly ast: Program,
    source: string,
  ) {
    this.attachComments(source);
  }
  private attachComments(source: string): void {
    const regexEnds = new Map<number, number>();
    const standaloneComments: Comment[] = [];
    const rawCodeRanges: Array<{ start: number; end: number }> = [];
    walkAst(this.ast, (node) => {
      if (node.kind === "RegexLiteral")
        regexEnds.set(node.span.start.offset, node.span.end.offset);
      if (
        node.kind === "TsEscapeDeclaration" ||
        node.kind === "TsEscapeExpression" ||
        node.kind === "TsEscapeTypeNode" ||
        node.kind === "AsDeclaration"
      ) {
        rawCodeRanges.push({
          start: node.span.start.line,
          end: node.span.end.line,
        });
        return false;
      }
      if (node.kind === "ImportDeclaration") {
        // Import formatting handles comments within the declaration itself.
        // The end line is excluded so a trailing declaration comment is handled normally.
        if (node.span.end.line > node.span.start.line) {
          rawCodeRanges.push({
            start: node.span.start.line,
            end: node.span.end.line - 1,
          });
        }
      }
    });

    for (const c of extractComments(source, regexEnds)) {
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
    node: ASTNode,
    commentLine: number,
  ): ASTNode | null {
    const children = this.getNodeChildren(node);
    if (!children || children.length === 0) {
      return null;
    }

    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      if (!child || !("span" in child) || !child.span) continue;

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

  private getNodeChildren(node: ASTNode): readonly ASTNode[] | null {
    switch (node.kind) {
      case "Program":
        return node.body;
      case "ExportDeclaration":
        return [node.declaration];
      case "ExportDefaultDeclaration":
        return [node.expression];
      case "BindingDeclaration":
        return [node.init];
      case "SchemaDeclaration":
        return this.getNodeChildren(node.body);
      case "TsDerivedSchema":
        return [node.targetType];
      case "RecordSchema":
        return node.fields;
      case "TaggedUnionSchema":
        return node.variants;
      case "ImportedTsSchema":
        return node.typeArguments ?? [];
      case "ServiceDeclaration":
        return node.members;
      case "ErrorDeclaration":
        return node.fields;
      case "BlockStatement":
        return [
          ...node.statements,
          ...(node.finalExpression ? [node.finalExpression] : []),
        ];
      case "WhenStatement":
        return node.consequent ? [node.consequent] : [];
      case "EffectBlockExpression":
        return [
          ...node.body,
          ...(node.finalExpression ? [node.finalExpression] : []),
        ];
      case "MatchExpression":
        return node.arms;
      case "MatchArm":
        return [node.body];
      case "FunctionExpression": {
        if (node.body.kind === "BlockStatement") {
          return [
            ...node.body.statements,
            ...(node.body.finalExpression ? [node.body.finalExpression] : []),
          ];
        }
        return [node.body];
      }
      case "RecordExpression":
        return node.entries;
      case "ServiceLayerExpression":
        return [node.implementation];
      case "PipelineExpression": {
        const steps: ASTNode[] = [];
        let curr: Expression = node;
        while (curr.kind === "PipelineExpression") {
          steps.unshift(curr.right);
          curr = curr.left;
        }
        steps.unshift(curr);
        return steps;
      }
      default:
        return null;
    }
  }
}
