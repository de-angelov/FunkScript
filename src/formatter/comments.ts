import type {
  ASTNode,
  Expression,
  Program,
  NodeBase,
  ParBlockExpression,
} from "../ast/types.js";
import { walkAst } from "../ast/walk.js";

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

export function parItems(expr: ParBlockExpression) {
  return expr.hasExplicitReturn
    ? [...expr.body, expr.finalExpression]
    : expr.body;
}

function listItems(node: ASTNode) {
  switch (node.kind) {
    case "ArrayExpression":
      return node.elements;
    case "CallExpression":
      return node.args;
    case "RecordExpression":
      return node.entries;
    case "ParBlockExpression":
      return parItems(node);
  }
}

interface ListComments {
  before: Map<number, Comment[]>;
  after: Map<number, Comment>;
}
export class CommentAttachments {
  readonly lists = new Map<ASTNode, ListComments>();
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
    const lists: Array<{
      owner: ASTNode & NodeBase;
      items: readonly NodeBase[];
      start: number;
    }> = [];
    const regexEnds = new Map<number, number>();
    const standaloneComments: Comment[] = [];
    const rawCodeRanges: Array<{ start: number; end: number }> = [];
    walkAst(this.ast, (node, parent) => {
      // The inferred result record spans the whole par block but has no source fields.
      if (
        parent?.kind === "ParBlockExpression" &&
        !parent.hasExplicitReturn &&
        node === parent.finalExpression
      )
        return false;
      const items = listItems(node);
      if (items && "span" in node) {
        const start =
          node.kind === "CallExpression"
            ? node.callee.span.end.line
            : node.span.start.line;
        if (start < node.span.end.line)
          lists.push({ owner: node, items, start });
      }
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

    // Prefer the innermost list. A line comment either follows the last
    // item ending on its line or precedes the next item (possibly the close).
    lists.reverse();
    for (const c of extractComments(source, regexEnds)) {
      // Comments in raw TypeScript escapes are already preserved verbatim by
      // formatTsEscape; attaching them to surrounding FunkScript nodes duplicates them.
      if (
        rawCodeRanges.some(
          (range) => c.line >= range.start && c.line <= range.end,
        )
      )
        continue;
      const list = lists.find(
        ({ owner, start }) => start <= c.line && c.line < owner.span.end.line,
      );
      if (list) {
        const { owner, items } = list;
        let next = items.findIndex((item) => item.span.start.line > c.line);
        if (next < 0) next = items.length;
        const previous = items[next - 1];
        // A multiline item handles its own interior comments.
        if (!previous || previous.span.end.line <= c.line) {
          const comments = this.lists.get(owner) ?? {
            before: new Map<number, Comment[]>(),
            after: new Map<number, Comment>(),
          };
          if (c.isTrailing && previous?.span.end.line === c.line)
            comments.after.set(next - 1, c);
          else {
            const before = comments.before.get(next) ?? [];
            before.push(c);
            comments.before.set(next, before);
          }
          this.lists.set(owner, comments);
          continue;
        }
      }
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
      case "SchemaExpression":
        return [node.body];
      case "RecordSchema":
        return node.fields;
      case "TaggedUnionSchema":
        return node.variants;
      case "ImportedTsSchema":
        return [node.typeNode];
      case "ExpressionSchema":
        return [node.expression];
      case "ServiceDeclaration":
        return node.members;
      case "ErrorDeclaration":
        return node.payload ? [node.payload] : node.fields;
      case "BlockStatement":
        return [
          ...node.statements,
          ...(node.finalExpression ? [node.finalExpression] : []),
        ];
      case "WhenStatement":
        return node.consequent ? [node.consequent] : [];
      case "EffectBlockExpression":
        return node.hasReturnBind
          ? node.body
          : [...node.body, node.finalExpression];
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
