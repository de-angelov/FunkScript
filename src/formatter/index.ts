import { FORMAT_DEFAULTS, type FormatSettings } from "../formatter/settings.js";
import {
  type ASTNode,
  type ArrayExpression,
  type BinaryExpression,
  type BindingDeclaration,
  type BlockStatement,
  type CallExpression,
  type EffectBlockExpression,
  type Expression,
  type FunctionBody,
  type FunctionExpression,
  type Identifier,
  type Literal,
  type MatchExpression,
  type Pattern,
  type Program,
  type RecordEntry,
  type RecordExpression,
  type Statement,
  type StringLiteral,
  type TaggedTemplateExpression,
  type TemplateLiteral,
  type TypeNode,
  type UnaryExpression,
} from "../ast/types.js";
import { Lexer } from "../lexer/lexer.js";
import { KEYWORDS, BANNED_KEYWORDS } from "../lexer/tokens.js";
import { Parser } from "../parser/parser.js";
import {
  convertPipelineStyle,
  type PipelineStyleCompile,
  type SkippedPipelineStage,
} from "../tooling/pipeline-style.js";
import { JsxFormatter } from "./jsx.js";
import { ASSOCIATIVITY, PRECEDENCE } from "./operator-precedence.js";
import { CommentAttachments, type Comment } from "./comments.js";
import {
  formatBindingDeclarationCode,
  formatBindingTargetCode,
  formatFunctionSignatureCode,
  formatTopLevelDeclarationCode,
  formatTypeParametersCode,
} from "./declarations.js";
import {
  formatArrowBodyCode,
  formatBlockStatementCode,
  formatEffectBlockCode,
  formatMatchExpressionCode,
  formatParBlockCode,
  formatPatternCode,
  formatPipelineExpressionCode,
  formatStatementCode,
  tryFormatExpandedPipelineCode,
} from "./statements.js";
export { extractComments, type Comment } from "./comments.js";

const RESERVED_IDENTIFIERS = new Set<string>([
  ...Object.keys(KEYWORDS),
  ...Object.keys(BANNED_KEYWORDS),
]);

export interface FormatOptions extends FormatSettings {
  onPipelineSkip?: (stage: SkippedPipelineStage) => void;
  filename?: string;
}

export class Formatter {
  private indentSize: number;
  private lineWidth: number;
  private readonly filename: string | undefined;
  private inlinePipelineDepth = 0;
  private leadingComments = new Map<ASTNode, Comment[]>();
  private trailingComments = new Map<number, Comment>();
  private readonly listComments: CommentAttachments["lists"];
  private eofComments: Comment[] = [];
  private readonly jsxFormatter: JsxFormatter;

  constructor(
    private source: string,
    private ast: Program,
    options?: FormatOptions,
  ) {
    this.indentSize = options?.indentSize ?? FORMAT_DEFAULTS.indentSize;
    this.lineWidth = options?.lineWidth ?? FORMAT_DEFAULTS.lineWidth;
    this.filename = options?.filename;
    const comments = new CommentAttachments(ast, source);
    this.listComments = comments.lists;
    this.leadingComments = comments.leadingComments;
    this.trailingComments = comments.trailingComments;
    this.eofComments = comments.eofComments;
    this.jsxFormatter = new JsxFormatter(this);
  }

  public get sourceText(): string {
    return this.source;
  }

  public get indentStep(): number {
    return this.indentSize;
  }

  public get maxLineWidth(): number {
    return this.lineWidth;
  }

  public get targetFilename(): string | undefined {
    return this.filename;
  }

  public get trailingCommentsMap(): Map<number, Comment> {
    return this.trailingComments;
  }

  public getIndentSize(): number {
    return this.indentSize;
  }

  public getInlinePipelineDepth(): number {
    return this.inlinePipelineDepth;
  }

  public setInlinePipelineDepth(value: number): void {
    this.inlinePipelineDepth = value;
  }

  public spaces(count: number): string {
    return " ".repeat(Math.max(0, count));
  }

  public escapeStringPart(val: string): string {
    return val
      .replace(/\\/g, "\\\\")
      .replace(/"/g, '\\"')
      .replace(/\n/g, "\\n")
      .replace(/\r/g, "\\r")
      .replace(/\t/g, "\\t")
      .replace(/\{/g, "\\{");
  }

  public formatRecordKey(
    key: Identifier,
    { quoteReserved = true } = {},
  ): string {
    // The parser stores a quoted key's decoded name as an Identifier.
    // Preserve its source spelling so punctuation and escapes stay literal.
    const spelling = this.source.slice(
      key.span.start.offset,
      key.span.end.offset,
    );
    if (spelling.startsWith('"')) return spelling;
    return quoteReserved && RESERVED_IDENTIFIERS.has(key.name)
      ? `"${key.name}"`
      : key.name;
  }

  public formatLeadingComments(node: ASTNode, indentStr: string): string {
    const comments = this.leadingComments.get(node);
    if (!comments || comments.length === 0) return "";

    const lines: string[] = [];
    for (let i = 0; i < comments.length; i++) {
      const c = comments[i];
      if (!c) continue;
      const prev = i > 0 ? comments[i - 1] : undefined;
      if (prev && c.line - prev.line > 1) {
        lines.push("");
      }
      lines.push(`${indentStr}${c.text}`);
    }

    const lastComment = comments[comments.length - 1];
    const nodeSpan = "span" in node ? node.span : undefined;
    const blankAfter =
      nodeSpan && lastComment && nodeSpan.start.line - lastComment.line > 1;

    return lines.join("\n") + "\n" + (blankAfter ? "\n" : "");
  }

  public getTrailingComment(line: number): string {
    const c = this.trailingComments.get(line);
    if (!c) return "";
    this.trailingComments.delete(line);
    return `  ${c.text}`;
  }

  public format(): string {
    let result = "";
    let previousMulti = false;
    for (const [index, decl] of this.ast.body.entries()) {
      const leading = this.formatLeadingComments(decl, "");
      const formatted = formatTopLevelDeclarationCode(this, decl);
      const inner = decl.kind === "ExportDeclaration" ? decl.declaration : decl;
      // Use rendered lines so expanding a declaration does not require a second pass.
      const multi =
        inner.kind === "ServiceDeclaration" ||
        (inner.kind === "SchemaDeclaration" &&
          inner.body.kind !== "TypeSignatureSchema" &&
          inner.body.kind !== "ImportedTsSchema") ||
        ((inner.kind === "BindingDeclaration" ||
          inner.kind === "ExportDefaultDeclaration") &&
          formatted.includes("\n"));
      if (index > 0) {
        const prevDecl = this.ast.body[index - 1];
        const blank = prevDecl
          ? decl.span.start.line - prevDecl.span.end.line > 1
          : false;
        result += previousMulti || multi || blank ? "\n\n" : "\n";
      }
      result +=
        leading + formatted + this.getTrailingComment(decl.span.end.line);
      previousMulti = multi;
    }

    if (this.eofComments.length > 0) {
      if (result.length > 0) result += "\n\n";
      result += this.eofComments.map((c) => c.text).join("\n");
    }

    return result.trimEnd() + "\n";
  }

  public formatBindingDeclaration(
    decl: BindingDeclaration,
    indent = 0,
  ): string {
    return formatBindingDeclarationCode(this, decl, indent);
  }

  private formatFunctionSignature(
    expr: FunctionExpression,
    indent: number,
  ): string {
    return formatFunctionSignatureCode(this, expr, indent);
  }

  public tryFormatExpandedPipeline(
    expr: Expression,
    indent: number,
  ): string | null {
    return tryFormatExpandedPipelineCode(this, expr, indent);
  }

  public formatArrowBody(
    sig: string,
    body: Expression,
    indent: number,
  ): string {
    return formatArrowBodyCode(this, sig, body, indent);
  }

  public formatStatement(stmt: Statement, indent: number): string {
    return formatStatementCode(this, stmt, indent);
  }

  public formatCommentedList<T extends ASTNode>(
    items: readonly T[],
    itemIndent: string,
    formatItem: (item: T, index: number) => string,
    closingLine?: number,
    owner?: ASTNode,
  ): string[] {
    const comments = owner && this.listComments.get(owner);
    const lines: string[] = [];
    const before = (index: number) => {
      for (const comment of comments?.before.get(index) ?? [])
        lines.push(itemIndent + comment.text);
    };
    for (let i = 0; i < items.length; i++) {
      before(i);
      const item = items[i];
      if (!item) continue;
      const itemSpan = "span" in item ? item.span : undefined;
      const leading = this.formatLeadingComments(item, itemIndent);
      const attached = comments?.after.get(i);
      const trailing = attached
        ? "  " + attached.text
        : itemSpan && itemSpan.end.line !== closingLine
          ? this.getTrailingComment(itemSpan.end.line)
          : "";
      lines.push(`${leading}${itemIndent}${formatItem(item, i)}${trailing}`);
      if (i < items.length - 1) {
        const next = items[i + 1];
        const nextSpan = next && "span" in next ? next.span : undefined;
        if (
          nextSpan &&
          itemSpan &&
          !comments?.before.has(i + 1) &&
          nextSpan.start.line - itemSpan.end.line > 1
        ) {
          lines.push("");
        }
      }
    }
    before(items.length);
    return lines;
  }

  public formatBlockStatement(
    stmt: BlockStatement,
    indent: number,
    preserveSingleReturn = false,
  ): string {
    return formatBlockStatementCode(this, stmt, indent, preserveSingleReturn);
  }

  public formatEffectBlock(expr: EffectBlockExpression, indent = 0): string {
    return formatEffectBlockCode(this, expr, indent);
  }

  public formatMatchExpression(expr: MatchExpression, indent = 0): string {
    return formatMatchExpressionCode(this, expr, indent);
  }

  public formatPattern(pat: Pattern): string {
    return formatPatternCode(this, pat);
  }

  public formatRecordExpression(expr: RecordExpression, indent = 0): string {
    const { entries } = expr;
    const commented = this.listComments.has(expr);
    if (!entries.length && !commented) return "{}";
    const childIndent = indent + this.indentSize;
    const expanded =
      commented ||
      entries.length >= 3 ||
      (entries[0]?.span.start.line ?? 0) > expr.span.start.line ||
      entries.some((e) => e.span.end.line > e.span.start.line);
    // Render each subtree once. Measuring by reformatting doubles the work at each level.
    const rendered = expanded
      ? undefined
      : entries.map((e) => this.formatRecordEntry(e, childIndent));
    if (rendered) {
      const inline = `{ ${rendered.join(", ")} }`;
      const limit =
        entries.length >= 2 && entries.some((e) => e.kind === "SpreadEntry")
          ? 50
          : 60;
      if (
        !inline.includes("\n") &&
        indent + inline.length <= Math.min(limit, this.lineWidth)
      )
        return inline;
    }
    const lines = this.formatCommentedList(
      entries,
      this.spaces(childIndent),
      (e, i) => rendered?.[i] ?? this.formatRecordEntry(e, childIndent),
      expr.span.end.line,
      expr,
    );
    return `{\n${lines.join("\n")}\n${this.spaces(indent)}}`;
  }

  private formatRecordEntry(entry: RecordEntry, indent = 0): string {
    switch (entry.kind) {
      case "SpreadEntry":
        return `...${this.formatExpression(entry.argument, indent)}`;
      case "FieldEntry": {
        const key = this.formatRecordKey(entry.key);
        return `${key}: ${this.formatExpression(entry.value, indent)}`;
      }
      case "DotPathEntry":
        return `${entry.path.map((p) => p.name).join(".")}: ${this.formatExpression(entry.value, indent)}`;
      case "ShorthandEntry":
        return entry.key.name;
    }
  }

  private formatCommentedArguments(
    owner: ArrayExpression | CallExpression,
    items: Expression[],
    indent: number,
  ): string {
    const inner = indent + this.indentSize;
    const lines = this.formatCommentedList(
      items,
      this.spaces(inner),
      (item, index) =>
        this.formatExpression(item, inner) +
        (index + 1 < items.length ? "," : ""),
      owner.span.end.line,
      owner,
    );
    return "\n" + lines.join("\n") + "\n" + this.spaces(indent);
  }

  private formatArrayExpression(expr: ArrayExpression, indent = 0): string {
    if (this.listComments.has(expr))
      return (
        "[" + this.formatCommentedArguments(expr, expr.elements, indent) + "]"
      );
    if (expr.elements.length === 0) return "[]";

    const childIndent = indent + this.indentSize;
    const elements = expr.elements.map((e) =>
      this.formatExpression(e, childIndent),
    );
    const multiline =
      (expr.elements[0]?.span.start.line ?? 0) > expr.span.start.line ||
      expr.elements.some((e) => e.span.end.line > e.span.start.line);
    if (!multiline) {
      const inline = elements.join(", ");
      if (
        indent + inline.length + 2 <= this.lineWidth &&
        !inline.includes("\n")
      )
        return `[${inline}]`;
    }
    const elemIndent = this.spaces(childIndent);
    const closingIndent = this.spaces(indent);
    const lines = elements.map((element) => elemIndent + element);
    return `[\n${lines.join(",\n")}\n${closingIndent}]`;
  }

  private formatBinaryExpression(
    expr: BinaryExpression,
    indent = 0,
    parentOp?: string,
    isRightSide?: boolean,
  ): string {
    const currentPrec = PRECEDENCE[expr.operator] ?? 0;
    const parentPrec = parentOp ? (PRECEDENCE[parentOp] ?? 0) : 0;

    let needsParens = false;
    if (parentOp) {
      if (currentPrec < parentPrec) {
        needsParens = true;
      } else if (currentPrec === parentPrec) {
        const associativity = ASSOCIATIVITY[parentOp] ?? "left";
        if (
          (associativity === "left" && isRightSide) ||
          (associativity === "right" && !isRightSide)
        ) {
          needsParens = true;
        }
      }
    }

    const left = this.formatBinaryOperand(
      expr.left,
      indent,
      expr.operator,
      false,
    );
    const right = this.formatBinaryOperand(
      expr.right,
      indent,
      expr.operator,
      true,
    );
    const res = `${left} ${expr.operator} ${right}`;
    const logical = expr.operator === "and" || expr.operator === "or";
    const sourceBreak = expr.left.span.end.line < expr.right.span.start.line;
    if (logical && sourceBreak) {
      const broken = `${left}\n${this.spaces(indent)}${expr.operator} ${right}`;
      return needsParens ? `(${broken})` : broken;
    }
    return needsParens ? `(${res})` : res;
  }

  private formatBinaryOperand(
    expr: Expression,
    indent: number,
    parentOp: string,
    isRightSide: boolean,
  ): string {
    if (expr.kind === "BinaryExpression") {
      return this.formatBinaryExpression(expr, indent, parentOp, isRightSide);
    }
    if (expr.kind === "PipelineExpression") {
      return `(${formatPipelineExpressionCode(this, expr, indent)})`;
    }
    if (expr.kind === "MatchExpression") {
      return `(${this.formatMatchExpression(expr, indent)})`;
    }
    return this.formatExpression(expr, indent);
  }

  private formatUnaryExpression(expr: UnaryExpression, indent = 0): string {
    const op = expr.operator === "not" ? "not " : "-";
    let arg: string;
    if (
      expr.argument.kind === "BinaryExpression" ||
      expr.argument.kind === "PipelineExpression" ||
      expr.argument.kind === "MatchExpression"
    ) {
      arg = `(${this.formatExpression(expr.argument, indent)})`;
    } else {
      arg = this.formatExpression(expr.argument, indent);
    }
    return `${op}${arg}`;
  }

  private formatCallExpression(expr: CallExpression, indent = 0): string {
    let callee: string;
    if (expr.callee.kind === "FunctionExpression") {
      callee = `(${this.formatExpression(expr.callee, indent)})`;
    } else {
      callee = this.formatExpression(expr.callee, indent);
    }

    if (this.listComments.has(expr))
      return (
        callee +
        "(" +
        this.formatCommentedArguments(expr, expr.args, indent) +
        ")"
      );
    if (expr.args.length === 0) return `${callee}()`;

    const lastArg = expr.args[expr.args.length - 1];
    const isMultilineBlock =
      lastArg !== undefined &&
      lastArg.kind === "FunctionExpression" &&
      (lastArg.body.kind === "BlockStatement" ||
        lastArg.body.kind === "MatchExpression" ||
        lastArg.body.kind === "EffectBlockExpression" ||
        lastArg.body.kind === "ParBlockExpression" ||
        (lastArg.body.kind === "PipelineExpression" &&
          this.tryFormatExpandedPipeline(lastArg.body, indent) !== null));

    if (isMultilineBlock) {
      const formattedLast = this.formatExpression(lastArg, indent);
      const firstLine = formattedLast.split("\n")[0] ?? "";
      const close =
        formattedLast.endsWith("}") && firstLine.includes("{")
          ? ")"
          : `\n${this.spaces(indent)})`;
      if (expr.args.length === 1) {
        return `${callee}(${formattedLast}${close}`;
      }
      const otherArgs = expr.args
        .slice(0, -1)
        .map((a) => this.formatExpression(a, indent))
        .join(", ");
      return `${callee}(${otherArgs}, ${formattedLast}${close}`;
    }

    const args = expr.args
      .map((a) => this.formatExpression(a, indent))
      .join(", ");
    return `${callee}(${args})`;
  }

  public formatExpression(expr: Expression, indent = 0): string {
    switch (expr.kind) {
      case "PipelineExpression":
        return formatPipelineExpressionCode(this, expr, indent);
      case "BinaryExpression":
        return this.formatBinaryExpression(expr, indent);
      case "UnaryExpression":
        return this.formatUnaryExpression(expr, indent);
      case "CallExpression":
        return this.formatCallExpression(expr, indent);
      case "ServiceLayerExpression": {
        const service = this.formatExpression(expr.service, indent);
        if (expr.implementation.kind === "RecordExpression") {
          return `${service} ${this.formatRecordExpression(expr.implementation, indent)}`;
        }
        const inner = indent + this.indentSize;
        const lines = this.formatCommentedList(
          [expr.implementation],
          this.spaces(inner),
          (implementation) =>
            this.formatEffectBlock(
              { ...implementation, unscoped: false },
              inner,
            ),
        );
        return `${service} {\n${lines.join("\n")}\n${this.spaces(indent)}}`;
      }
      case "MemberExpression":
        return `${this.formatExpression(expr.object, indent)}.${expr.property.name}`;
      case "IndexExpression":
        return `${this.formatExpression(expr.object, indent)}[${this.formatExpression(expr.index, indent)}]`;
      case "RecordExpression":
        return this.formatRecordExpression(expr, indent);
      case "ArrayExpression":
        return this.formatArrayExpression(expr, indent);
      case "FunctionExpression":
        return this.formatFunctionExpression(expr, indent);
      case "MutBlockExpression":
        return `mut (${expr.draftParam.name}) =>\n${this.formatFunctionBody(expr.body, indent + this.indentSize)}`;
      case "MatchExpression":
        return this.formatMatchExpression(expr, indent);
      case "EffectBlockExpression":
        return this.formatEffectBlock(expr, indent);
      case "ParBlockExpression":
        return formatParBlockCode(this, expr, indent);
      case "TypedHole":
        return expr.label
          ? `??? "${this.escapeStringPart(expr.label)}"`
          : "???";
      case "Placeholder":
        return "_";
      case "NumberLiteral":
        return expr.raw ?? expr.value.toString();
      case "RegexLiteral":
        return expr.raw;
      case "BooleanLiteral":
        return expr.value ? "true" : "false";
      case "StringLiteral":
      case "TemplateLiteral":
        return this.formatStringLiteral(expr);
      case "TaggedTemplateExpression":
        return this.formatTaggedTemplateExpression(expr, indent);
      case "Identifier":
      case "UpperIdentifier":
        return expr.name;
      case "JSXElement":
        return this.jsxFormatter.formatJsxElement(expr, indent);
      case "JSXSelfClosingElement":
        return this.jsxFormatter.formatJsxSelfClosingElement(expr, indent);
      case "JsExpression":
        return `js ${this.formatExpression(expr.expression, indent)}`;
      case "TsEscapeExpression":
        return this.formatTsEscape(expr.code);
      case "SpreadElement":
        return `...${this.formatExpression(expr.argument, indent)}`;
    }
  }

  private formatFunctionBody(body: FunctionBody, indent: number): string {
    if (body.kind === "BlockStatement") {
      return this.formatBlockStatement(body, indent);
    }
    return `${this.spaces(indent)}${this.formatExpression(body, indent)}`;
  }

  public formatStringLiteral(literal: StringLiteral | TemplateLiteral): string {
    const template = literal.kind === "TemplateLiteral";
    const quote = template ? "`" : '"';
    let result = quote;
    for (const part of literal.parts) {
      if (part.kind === "StringRawPart")
        result += template ? part.value : this.escapeStringPart(part.value);
      else
        result +=
          (template ? "${" : "{") +
          this.formatExpression(part.expression, 0) +
          "}";
    }
    return result + quote;
  }

  private formatTaggedTemplateExpression(
    expr: TaggedTemplateExpression,
    indent: number,
  ): string {
    const tag = this.formatExpression(expr.tag, indent);
    let typeArgs = "";
    if (expr.typeArguments && expr.typeArguments.length > 0) {
      typeArgs =
        "<" +
        expr.typeArguments.map((t) => this.formatType(t)).join(", ") +
        ">";
    }
    return `${tag}${typeArgs}${this.formatStringLiteral(expr.template)}`;
  }

  public formatLiteral(lit: Literal): string {
    switch (lit.kind) {
      case "NumberLiteral":
        return lit.raw ?? lit.value.toString();
      case "BooleanLiteral":
        return lit.value ? "true" : "false";
      case "StringLiteral":
        return this.formatStringLiteral(lit);
    }
  }

  private formatFunctionExpression(
    expr: FunctionExpression,
    indent = 0,
  ): string {
    const sig = this.formatFunctionSignature(expr, indent);
    if (expr.body.kind === "BlockStatement") {
      if (expr.body.statements.length === 1 && !expr.body.finalExpression) {
        const single = expr.body.statements[0];
        const singleExpr =
          single?.kind === "ReturnStatement"
            ? single.argument
            : single?.kind === "ExpressionStatement"
              ? single.expression
              : null;
        if (singleExpr) {
          return this.formatArrowBody(sig, singleExpr, indent);
        }
      } else if (
        expr.body.statements.length === 0 &&
        expr.body.finalExpression
      ) {
        const expandedFinal = this.tryFormatExpandedPipeline(
          expr.body.finalExpression,
          indent,
        );
        if (expandedFinal !== null) {
          return `${sig}\n${this.spaces(indent + this.indentSize)}${expandedFinal}`;
        }
        const bodyStartsWithBrace =
          this.source.length === 0 ||
          this.source[expr.body.span?.start.offset ?? -1] === "{";
        if (!bodyStartsWithBrace) {
          const body = this.formatBlockStatement(
            expr.body,
            indent + this.indentSize,
          );
          return `${sig}\n${body}`;
        }
      }
      const body = this.formatBlockStatement(
        expr.body,
        indent + this.indentSize,
      );
      if (this.source.length === 0) {
        return body
          ? `${sig} {\n${body}\n${this.spaces(indent)}}`
          : `${sig} {}`;
      }
      return `${sig}\n${body}`;
    } else {
      return this.formatArrowBody(sig, expr.body, indent);
    }
  }

  public formatType(node: TypeNode, indent = 0): string {
    switch (node.kind) {
      case "QualifiedTypeReferenceNode": {
        const args = node.typeArgs?.length
          ? `<${node.typeArgs.map((arg) => this.formatType(arg, indent)).join(", ")}>`
          : "";
        return `${node.parts.map((part) => part.name).join(".")}${args}`;
      }
      case "TypeReferenceNode": {
        const typeArgs =
          node.typeArgs && node.typeArgs.length > 0
            ? `<${node.typeArgs.map((t) => this.formatType(t, indent)).join(", ")}>`
            : "";
        return `${(node.name.name[0] ?? "").toUpperCase()}${node.name.name.slice(1)}${typeArgs}`;
      }
      case "FunctionTypeNode": {
        const params = node.params
          .map((p) => {
            const rest = p.isRest ? "..." : "";
            const typeStr = p.typeAnnotation
              ? this.formatType(p.typeAnnotation, indent)
              : "Unknown";
            return p.name
              ? `${rest}${formatBindingTargetCode(this, p.name)}: ${typeStr}`
              : `${rest}${typeStr}`;
          })
          .join(", ");
        return `${formatTypeParametersCode(this, node.typeParams)}(${params}) => ${this.formatType(node.returnType, indent)}`;
      }
      case "EffectTypeNode": {
        const args = [this.formatType(node.success, indent)];
        if (node.error) {
          args.push(this.formatType(node.error, indent));
          if (node.requirements) {
            args.push(this.formatType(node.requirements, indent));
          }
        }
        return `Effect<${args.join(", ")}>`;
      }
      case "RecordTypeNode": {
        if (node.fields.length === 0) return "{}";
        const isMultiline =
          node.fields.length >= 3 ||
          node.span.start.line !== node.span.end.line;
        const inlineFields = node.fields
          .map((f) => {
            const key = this.formatRecordKey(f.name);
            return `${key}: ${this.formatType(f.typeAnnotation, indent)}${f.defaultValue ? ` = ${this.formatExpression(f.defaultValue, indent)}` : ""}`;
          })
          .join(", ");
        const maxInline = Math.min(60, this.lineWidth);
        if (
          !isMultiline &&
          indent + inlineFields.length + 4 <= maxInline &&
          !inlineFields.includes("\n")
        ) {
          return `{ ${inlineFields} }`;
        }
        const fieldIndent = this.spaces(indent + this.indentSize);
        const closingIndent = this.spaces(indent);
        const fields = node.fields
          .map((f) => {
            const key = this.formatRecordKey(f.name);
            return `${fieldIndent}${key}: ${this.formatType(f.typeAnnotation, indent + this.indentSize)}${f.defaultValue ? ` = ${this.formatExpression(f.defaultValue, indent + this.indentSize)}` : ""}`;
          })
          .join("\n");
        return `{\n${fields}\n${closingIndent}}`;
      }
      case "ArrayTypeNode":
        return `Array<${this.formatType(node.elementType, indent)}>`;
      case "UnionTypeNode":
        return node.types.map((t) => this.formatType(t, indent)).join(" | ");
      case "IntersectionTypeNode":
        return node.types.map((t) => this.formatType(t, indent)).join(" & ");
      case "LiteralTypeNode":
        return JSON.stringify(node.value);
      case "TypeQueryNode":
        return `typeof ${this.formatExpression(node.expr, indent)}`;
      case "IndexedAccessTypeNode":
        return `${this.formatType(node.objectType, indent)}[${this.formatType(node.indexType, indent)}]`;
      case "ParenthesizedTypeNode":
        return `(${this.formatType(node.typeNode, indent)})`;
      case "TsEscapeTypeNode":
        return this.formatTsEscape(node.code);
    }
  }

  public formatTsEscape(code: string): string {
    return code.includes("\n") ? `ts {\n${code}\n}` : `ts { ${code} }`;
  }
}

export function format(source: string, options?: FormatOptions): string {
  return formatWithDetails(source, options).text;
}

export function formatWithDetails(
  source: string,
  options?: FormatOptions,
  compile?: PipelineStyleCompile,
): { text: string; skippedStages: SkippedPipelineStage[] } {
  const filename = options?.filename ?? "<anonymous>";
  const parse = (input: string) =>
    new Parser(new Lexer(input, filename).tokenize(), filename).parse();
  const ast = parse(source);
  // Type-aware shortening is optional for incomplete or unresolvable source;
  // formatting itself must remain available while editing.
  let input = source;
  let skippedStages: SkippedPipelineStage[] = [];
  try {
    const conversion = convertPipelineStyle(
      source,
      filename,
      options?.pipelineStyle ?? FORMAT_DEFAULTS.pipelineStyle,
      { ast, ...(compile !== undefined ? { compile } : {}) },
    );
    input = conversion.text;
    skippedStages = conversion.skippedStages;
  } catch {
    // Preserve the original stage whenever its resolution cannot be proven.
  }
  for (const stage of skippedStages) options?.onPipelineSkip?.(stage);
  const formatter = new Formatter(
    input,
    input === source ? ast : parse(input),
    options,
  );
  return { text: formatter.format(), skippedStages };
}

export function checkFormat(
  source: string,
  options?: FormatOptions,
): { isFormatted: boolean; formatted: string } {
  const formatted = format(source, options);
  return {
    isFormatted: formatted === source,
    formatted,
  };
}
