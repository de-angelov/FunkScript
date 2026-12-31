import type {
  ASTNode,
  BindingDeclaration,
  BlockStatement,
  DotPathExpression,
  EffectBlockExpression,
  EffectStatement,
  Expression,
  Identifier,
  IndexExpression,
  Literal,
  MatchArm,
  MatchExpression,
  ParBlockExpression,
  Pattern,
  PipelineExpression,
  Statement,
} from "../ast/types.js";
import { Lexer } from "../lexer/lexer.js";
import { Parser } from "../parser/parser.js";
import { parItems, type Comment } from "./comments.js";

interface PipelineStep {
  deferred: boolean;
  expr: Expression;
}

interface PipelineChain {
  head: Expression;
  steps: PipelineStep[];
}

export interface FormatterStatementHost {
  readonly sourceText: string;
  readonly indentStep: number;
  readonly maxLineWidth: number;
  readonly targetFilename: string | undefined;
  readonly trailingCommentsMap: Map<number, Comment>;
  getInlinePipelineDepth(): number;
  spaces(count: number): string;
  formatLeadingComments(node: ASTNode, indentStr: string): string;
  getTrailingComment(line: number): string;
  formatCommentedList<T extends ASTNode>(
    items: readonly T[],
    itemIndent: string,
    formatItem: (item: T, index: number) => string,
    closingLine?: number,
    owner?: ASTNode,
  ): string[];
  formatBindingDeclaration(decl: BindingDeclaration, indent?: number): string;
  formatExpression(expr: Expression, indent?: number): string;
  formatLiteral(lit: Literal): string;
}

function unrollPipelineCode(expr: PipelineExpression): PipelineChain {
  const steps: PipelineStep[] = [];
  let curr: Expression = expr;
  while (curr.kind === "PipelineExpression") {
    steps.unshift({ deferred: curr.deferred ?? false, expr: curr.right });
    curr = curr.left;
  }
  return { head: curr, steps };
}

function shouldExpandPipelineCode(
  host: FormatterStatementHost,
  chain: PipelineChain,
  indent: number,
): boolean {
  const lastStep = chain.steps[chain.steps.length - 1]?.expr;
  if (
    host.getInlinePipelineDepth() > 0 &&
    lastStep &&
    chain.head.span.start.line === lastStep.span.end.line
  ) {
    return false;
  }
  if (chain.steps.length > 1) return true;
  const firstStep = chain.steps[0]?.expr;
  if (!firstStep) return false;
  if (
    chain.head.span.end.line < firstStep.span.start.line ||
    chain.head.kind === "EffectBlockExpression"
  ) {
    return true;
  }
  const text = `${host.formatExpression(chain.head, indent)} |> ${host.formatExpression(firstStep, indent)}`;
  const maxInline = Math.min(80, host.maxLineWidth);
  return text.includes("\n") || indent + text.length > maxInline;
}

export function tryFormatExpandedPipelineCode(
  host: FormatterStatementHost,
  expr: Expression,
  indent: number,
): string | null {
  if (expr.kind !== "PipelineExpression") return null;
  const pipelineIndent = indent + host.indentStep;
  if (
    !shouldExpandPipelineCode(host, unrollPipelineCode(expr), pipelineIndent)
  ) {
    return null;
  }
  return formatPipelineExpressionCode(host, expr, pipelineIndent);
}

function formatPrefixedRhsCode(
  host: FormatterStatementHost,
  prefix: string,
  expr: Expression,
  indent: number,
): string {
  const expanded = tryFormatExpandedPipelineCode(host, expr, indent);
  if (expanded !== null) {
    return `${prefix}\n${host.spaces(indent + host.indentStep)}${expanded}`;
  }
  return `${prefix} ${host.formatExpression(expr, indent)}`;
}

export function formatArrowBodyCode(
  host: FormatterStatementHost,
  sig: string,
  body: Expression,
  indent: number,
): string {
  if (body.kind === "RecordExpression") {
    return `${sig} ${formatArrowExpressionCode(host, body, indent)}`;
  }
  return formatPrefixedRhsCode(host, sig, body, indent);
}

export function formatPipelineExpressionCode(
  host: FormatterStatementHost,
  expr: PipelineExpression,
  indent = 0,
): string {
  const chain = unrollPipelineCode(expr);
  const isMulti = shouldExpandPipelineCode(host, chain, indent);
  const head = host.formatExpression(chain.head, indent);

  if (!isMulti) {
    const rest = chain.steps
      .map(
        (step) =>
          `${step.deferred ? "|>>" : "|>"} ${host.formatExpression(step.expr, indent)}`,
      )
      .join(" ");
    return `${head} ${rest}`;
  }

  const stepIndent = host.spaces(indent);
  const steps = chain.steps
    .map((step) => {
      const op = step.deferred ? "|>>" : "|>";
      const trailing = host.getTrailingComment(step.expr.span.end.line);
      return `${stepIndent}${op} ${host.formatExpression(step.expr, indent)}${trailing}`;
    })
    .join("\n");

  return `${head}\n${steps}`;
}

function formatTargetCode(
  host: FormatterStatementHost,
  target: Identifier | DotPathExpression | IndexExpression,
): string {
  if (target.kind === "Identifier") return target.name;
  if (target.kind === "IndexExpression")
    return host.formatExpression(target, 0);
  return target.path.map((p) => p.name).join(".");
}

export function formatStatementCode(
  host: FormatterStatementHost,
  stmt: Statement,
  indent: number,
): string {
  switch (stmt.kind) {
    case "BindingDeclaration":
      return host.formatBindingDeclaration(stmt, indent);
    case "AssignmentStatement":
      return formatPrefixedRhsCode(
        host,
        `${formatTargetCode(host, stmt.target)} =`,
        stmt.value,
        indent,
      );
    case "ExpressionStatement":
      return (
        tryFormatExpandedPipelineCode(host, stmt.expression, indent) ??
        host.formatExpression(stmt.expression, indent)
      );
    case "ReturnStatement":
      return formatPrefixedRhsCode(host, "=>", stmt.argument, indent);
    case "WhenStatement":
      if (stmt.isEarlyReturn) {
        return formatPrefixedRhsCode(
          host,
          `when (${host.formatExpression(stmt.condition, indent)}) =>`,
          stmt.consequent as Expression,
          indent,
        );
      }
      return `when (${host.formatExpression(stmt.condition, indent)}) {\n${formatBlockStatementCode(host, stmt.consequent as BlockStatement, indent + host.indentStep, true)}\n${host.spaces(indent)}}`;
  }
}

export function formatBlockStatementCode(
  host: FormatterStatementHost,
  stmt: BlockStatement,
  indent: number,
  preserveSingleReturn = false,
): string {
  const lines: string[] = [];
  const lineIndent = host.spaces(indent);
  const blockLeading = host.formatLeadingComments(stmt, lineIndent);
  if (blockLeading) lines.push(blockLeading.trimEnd());

  const isSingleReturn =
    !preserveSingleReturn &&
    stmt.statements.length === 1 &&
    stmt.statements[0]?.kind === "ReturnStatement" &&
    !stmt.finalExpression;

  const items: ASTNode[] = stmt.finalExpression
    ? [...stmt.statements, stmt.finalExpression]
    : stmt.statements;
  lines.push(
    ...host.formatCommentedList(items, lineIndent, (_item, i) => {
      if (i >= stmt.statements.length) {
        return host.formatExpression(stmt.finalExpression!, indent);
      }
      const s = stmt.statements[i]!;
      return isSingleReturn && s.kind === "ReturnStatement"
        ? host.formatExpression(s.argument, indent)
        : formatStatementCode(host, s, indent);
    }),
  );

  return lines.join("\n");
}

export function formatEffectBlockCode(
  host: FormatterStatementHost,
  expr: EffectBlockExpression,
  indent = 0,
): string {
  const innerIndent = indent + host.indentStep;
  const stmtIndent = host.spaces(innerIndent);
  const items = expr.hasReturnBind
    ? expr.body
    : [...expr.body, expr.finalExpression];
  const prefix = expr.unscoped ? "effect (unscoped)" : "effect";
  const end = expr.closingBraceEnd ?? expr.span.end;
  const comment = host.trailingCommentsMap.get(end.line);
  const closingComment =
    comment &&
    comment.col >= end.column &&
    host.sourceText
      .slice(end.offset, end.offset + comment.col - end.column)
      .trim() === ""
      ? host.getTrailingComment(end.line)
      : "";
  const keepInline =
    expr.hasReturnBind &&
    expr.body.length === 1 &&
    expr.span.start.line === end.line;

  const lines = host.formatCommentedList(
    items,
    stmtIndent,
    (_item, i) => {
      if (i === expr.body.length) {
        return `=> ${host.formatExpression(expr.finalExpression, innerIndent)}`;
      }
      const arrow =
        expr.hasReturnBind && i === expr.body.length - 1 ? "=> " : "";
      return (
        arrow + formatEffectStatementCode(host, expr.body[i]!, innerIndent)
      );
    },
    end.line,
  );

  if (keepInline && lines[0] && !lines[0].includes("\n")) {
    const inline = `${prefix} { ${lines[0].trimStart()} }`;
    if (indent + inline.length + closingComment.length <= host.maxLineWidth) {
      return inline + closingComment;
    }
  }

  return `${prefix} {\n${lines.join("\n")}\n${host.spaces(indent)}}${closingComment}`;
}

export function formatParBlockCode(
  host: FormatterStatementHost,
  expr: ParBlockExpression,
  indent = 0,
): string {
  const innerIndent = indent + host.indentStep;
  const stmtIndent = host.spaces(innerIndent);
  const lines = host.formatCommentedList(
    parItems(expr),
    stmtIndent,
    (_item, i) =>
      i < expr.body.length
        ? formatEffectStatementCode(host, expr.body[i]!, innerIndent)
        : `=> ${host.formatExpression(expr.finalExpression, innerIndent)}`,
    expr.span.end.line,
    expr,
  );

  const opt = expr.concurrency
    ? ` (${host.formatExpression(expr.concurrency)})`
    : "";
  return `par${opt} {\n${lines.join("\n")}\n${host.spaces(indent)}}`;
}

function formatEffectStatementCode(
  host: FormatterStatementHost,
  stmt: EffectStatement,
  indent: number,
): string {
  switch (stmt.kind) {
    case "EffectBindStatement": {
      const idStr =
        stmt.id.kind === "Identifier"
          ? stmt.id.name
          : formatPatternCode(host, stmt.id);
      return `${idStr} <- ${host.formatExpression(stmt.effect, indent)}`;
    }
    case "EffectDiscardStatement":
      return `_ <- ${host.formatExpression(stmt.effect, indent)}`;
    case "BindingDeclaration":
      return host.formatBindingDeclaration(stmt, indent);
    case "AssignmentStatement":
      return `${formatTargetCode(host, stmt.target)} = ${host.formatExpression(stmt.value, indent)}`;
    case "EffectControlFlowStatement":
      return host.formatExpression(stmt.statement, indent);
    case "WhenStatement":
      return formatStatementCode(host, stmt, indent);
  }
}

export function formatMatchExpressionCode(
  host: FormatterStatementHost,
  expr: MatchExpression,
  indent = 0,
): string {
  const keyword = expr.isCatch ? "catch" : "match";
  const isSingleLine =
    expr.arms.length > 0 &&
    expr.arms[0]?.span.start.line === expr.span.start.line &&
    expr.arms.every((a) => a.body.kind !== "BlockStatement");

  if (isSingleLine) {
    const scrutinee = expr.scrutinee
      ? ` ${host.formatExpression(expr.scrutinee, indent)}`
      : "";
    const arms = expr.arms
      .map((a) => formatMatchArmInlineCode(host, a))
      .join(" ");
    return `${keyword}${scrutinee} ${arms}`;
  }

  const scrutinee = expr.scrutinee
    ? ` ${host.formatExpression(expr.scrutinee, indent)}`
    : "";
  const arms = expr.arms
    .map((a) => formatMatchArmCode(host, a, indent + host.indentStep))
    .join("\n");
  return `${keyword}${scrutinee}\n${arms}`;
}

function formatMatchArmCode(
  host: FormatterStatementHost,
  arm: MatchArm,
  indent: number,
): string {
  const armIndent = host.spaces(indent);
  const leading = host.formatLeadingComments(arm, armIndent);
  const trailing = host.getTrailingComment(arm.span.end.line);
  const pat = formatPatternCode(host, arm.pattern);
  const guard = arm.guard
    ? ` when ${host.formatExpression(arm.guard, indent + host.indentStep)}`
    : "";

  if (arm.body.kind === "BlockStatement") {
    const bodyIndent = indent + host.indentStep * 2;
    const body = formatBlockStatementCode(host, arm.body, bodyIndent);
    return `${leading}${armIndent}| ${pat}${guard} =>\n${body}${trailing}`;
  }
  if (arm.body.kind === "PipelineExpression") {
    const bodyIndent = indent + host.indentStep;
    const body = host.formatExpression(arm.body, bodyIndent);
    if (body.includes("\n")) {
      return `${leading}${armIndent}| ${pat}${guard} =>\n${host.spaces(bodyIndent)}${body}${trailing}`;
    }
  }
  const body = formatArrowExpressionCode(host, arm.body, indent);
  return `${leading}${armIndent}| ${pat}${guard} => ${body}${trailing}`;
}

function formatMatchArmInlineCode(
  host: FormatterStatementHost,
  arm: MatchArm,
): string {
  const pat = formatPatternCode(host, arm.pattern);
  const guard = arm.guard ? ` when ${host.formatExpression(arm.guard, 0)}` : "";
  const body =
    arm.body.kind === "BlockStatement"
      ? formatBlockStatementCode(host, arm.body, 0)
      : formatArrowExpressionCode(host, arm.body, 0);
  return `| ${pat}${guard} => ${body}`;
}

function formatArrowExpressionCode(
  host: FormatterStatementHost,
  body: Expression,
  indent: number,
): string {
  const text = host.formatExpression(body, indent);
  if (body.kind !== "RecordExpression") return text;
  // Keep the parser's record-versus-block decision after changing line breaks.
  const fragment = text.replaceAll(`\n${host.spaces(indent)}`, "\n");
  const parser = new Parser(
    new Lexer(fragment, host.targetFilename).tokenize(),
  );
  return parser.isBraceBlock() ? `(${text})` : text;
}

export function formatPatternCode(
  host: FormatterStatementHost,
  pat: Pattern,
): string {
  switch (pat.kind) {
    case "WildcardPattern":
      return "_";
    case "LiteralPattern":
      return pat.literal.kind === "BooleanLiteral" && pat.literal.rawExpr
        ? host.formatExpression(pat.literal.rawExpr, 0)
        : host.formatLiteral(pat.literal);
    case "VariablePattern":
      return pat.name.name;
    case "ConstructorPattern": {
      const args =
        pat.args.length > 0
          ? `(${pat.args.map((a) => formatPatternCode(host, a)).join(", ")})`
          : "";
      return `${pat.constructorName.name}${args}`;
    }
    case "RecordPattern":
      return `{ ${pat.fields.map((f) => (f.isRest ? `...${f.key.name}` : f.pattern ? `${f.key.name}: ${formatPatternCode(host, f.pattern)}` : f.key.name)).join(", ")} }`;
    case "ArrayPattern":
      return `[${pat.elements.map((e) => formatPatternCode(host, e)).join(", ")}]`;
    case "RestPattern":
      return `...${formatPatternCode(host, pat.argument)}`;
    case "OrPattern":
      return pat.patterns.map((p) => formatPatternCode(host, p)).join(" | ");
  }
}
