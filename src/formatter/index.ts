import { FORMAT_DEFAULTS, type FormatSettings } from "../formatter/settings.js";
import { isJSNullishType } from "../ast/fields.js";
import {
  type ASTNode,
  type ArrayExpression,
  type BinaryExpression,
  type BindingDeclaration,
  type BindingTarget,
  type BlockStatement,
  type CallExpression,
  type EffectBlockExpression,
  type EffectStatement,
  type ErrorDeclaration,
  type Expression,
  type FunctionBody,
  type FunctionExpression,
  type Identifier,
  type ImportDeclaration,
  type Literal,
  type MatchArm,
  type MatchExpression,
  type ParBlockExpression,
  type Pattern,
  type PipelineExpression,
  type Program,
  type RecordEntry,
  type RecordExpression,
  type RecordSchema,
  type SchemaBody,
  type SchemaDeclaration,
  type ServiceDeclaration,
  type Statement,
  type StringLiteral,
  type TaggedTemplateExpression,
  type TaggedUnionSchema,
  type TemplateLiteral,
  type TopLevelDeclaration,
  type TypeNode,
  type TypeParameter,
  type UnaryExpression,
  type WhenStatement,
} from "../ast/types.js";
import { renderExportFrom, renderSourceImport } from "../emitter/imports.js";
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
import {
  CommentAttachments,
  parItems,
  extractComments,
  type Comment,
} from "./comments.js";
export { extractComments, type Comment } from "./comments.js";

const RESERVED_IDENTIFIERS = new Set<string>([
  ...Object.keys(KEYWORDS),
  ...Object.keys(BANNED_KEYWORDS),
]);

export interface FormatOptions extends FormatSettings {
  onPipelineSkip?: (stage: SkippedPipelineStage) => void;
  filename?: string;
}

interface PipelineStep {
  deferred: boolean;
  expr: Expression;
}

interface PipelineChain {
  head: Expression;
  steps: PipelineStep[];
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

  private escapeStringPart(val: string): string {
    return val
      .replace(/\\/g, "\\\\")
      .replace(/"/g, '\\"')
      .replace(/\n/g, "\\n")
      .replace(/\r/g, "\\r")
      .replace(/\t/g, "\\t")
      .replace(/\{/g, "\\{");
  }

  private formatRecordKey(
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

  private formatLeadingComments(node: ASTNode, indentStr: string): string {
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

  private getTrailingComment(line: number): string {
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
      const formatted = this.formatTopLevelDeclaration(decl);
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

  private formatTopLevelDeclaration(decl: TopLevelDeclaration): string {
    switch (decl.kind) {
      case "ExportDeclaration":
        return `export ${this.formatDeclaration(decl.declaration)}`;
      case "ExportDefaultDeclaration":
        return `export default ${this.formatExpression(decl.expression, 0)}`;
      case "ImportDeclaration":
        return this.formatImportDeclaration(decl);
      case "ExportFromDeclaration": {
        const part = decl.source.parts[0];
        const value = part && part.kind === "StringRawPart" ? part.value : "";
        return renderExportFrom(
          decl,
          `"${this.escapeStringPart(value)}"`,
        ).slice(0, -1);
      }
      case "SchemaDeclaration":
      case "ErrorDeclaration":
      case "ServiceDeclaration":
      case "BindingDeclaration":
      case "WhenStatement":
        return this.formatDeclaration(decl);
      case "TsEscapeDeclaration":
        return this.formatTsEscape(decl.code);
      case "AsDeclaration": {
        const prefix = decl.serviceName ? `as ${decl.serviceName.name}` : "as";
        return decl.code.includes("\n")
          ? `${prefix} {\n${decl.code}\n}`
          : `${prefix} { ${decl.code} }`;
      }
    }
  }

  private formatDeclaration(
    decl:
      | SchemaDeclaration
      | ErrorDeclaration
      | ServiceDeclaration
      | BindingDeclaration
      | WhenStatement,
  ): string {
    switch (decl.kind) {
      case "SchemaDeclaration":
        return this.formatSchemaDeclaration(decl, 0);
      case "ErrorDeclaration":
        return this.formatErrorDeclaration(decl);
      case "ServiceDeclaration":
        return this.formatServiceDeclaration(decl, 0);
      case "BindingDeclaration":
        return this.formatBindingDeclaration(decl, 0);
      case "WhenStatement":
        return this.formatStatement(decl, 0);
    }
  }

  private formatImportDeclaration(decl: ImportDeclaration): string {
    const original = this.source.slice(
      decl.span.start.offset,
      decl.span.end.offset,
    );
    const firstPart = decl.source.parts[0];
    const rawVal =
      firstPart && firstPart.kind === "StringRawPart" ? firstPart.value : "";
    const source = `"${this.escapeStringPart(rawVal)}"`;
    const rendered = renderSourceImport(decl, source).slice(0, -1);
    const comments = extractComments(original);
    if (comments.length === 0) return rendered;

    // Line comments need a multiline import so they stay next to their specifier.
    const open = rendered.indexOf("{");
    const close = rendered.indexOf("}", open);
    if (open < 0 || close < 0) return original;
    const lines = [rendered.slice(0, open + 1)];
    const indent = this.spaces(this.indentSize);
    let commentIndex = 0;
    const position = (comment: Comment) => ({
      line: comment.line + decl.span.start.line - 1,
      column:
        comment.line === 1
          ? comment.col + decl.span.start.column - 1
          : comment.col,
    });
    const before = (comment: Comment, line: number, column: number) => {
      const pos = position(comment);
      return pos.line < line || (pos.line === line && pos.column < column);
    };
    for (const specifier of decl.specifiers) {
      while (commentIndex < comments.length) {
        const candidate = comments[commentIndex];
        if (
          !candidate ||
          !before(
            candidate,
            specifier.span.start.line,
            specifier.span.start.column,
          )
        ) {
          break;
        }
        commentIndex++;
        if (
          candidate.isTrailing &&
          position(candidate).line === decl.span.start.line
        ) {
          lines[0] += `  ${candidate.text}`;
        } else {
          lines.push(`${indent}${candidate.text}`);
        }
      }
      const name = specifier.imported.name;
      const alias =
        specifier.local.name === name ? "" : ` as ${specifier.local.name}`;
      let line = `${indent}${specifier.isTypeOnly ? "type " : ""}${name}${alias},`;
      const trailingComment = comments[commentIndex];
      if (
        trailingComment &&
        trailingComment.isTrailing &&
        position(trailingComment).line === specifier.span.end.line
      ) {
        line += `  ${trailingComment.text}`;
        commentIndex++;
      }
      lines.push(line);
    }
    while (commentIndex < comments.length) {
      const restComment = comments[commentIndex++];
      if (restComment) lines.push(`${indent}${restComment.text}`);
    }
    lines.push(rendered.slice(close));
    return lines.join("\n");
  }

  private formatTypeParameters(
    typeParams: TypeParameter[] | undefined,
  ): string {
    if (!typeParams || typeParams.length === 0) return "";
    return `<${typeParams
      .map((param) =>
        param.constraint
          ? `${param.name.name} extends ${this.formatType(param.constraint)}`
          : param.name.name,
      )
      .join(", ")}>`;
  }

  private formatSchemaDeclaration(decl: SchemaDeclaration, indent = 0): string {
    if (decl.body.kind === "ImportedTsSchema") {
      return `${decl.id.name} = ${decl.body.adapterName}(${this.formatType(decl.body.typeNode, indent)})`;
    }
    const prefix = "schema ";
    const typeParams = this.formatTypeParameters(decl.typeParams);
    const body = this.formatSchemaBody(decl.body, indent);
    const sep = body.startsWith("\n") ? " =" : " = ";
    return `${prefix}${decl.id.name}${typeParams}${sep}${body}`;
  }

  private formatSchemaBody(
    body: Exclude<SchemaBody, { kind: "ImportedTsSchema" }>,
    indent = 0,
  ): string {
    switch (body.kind) {
      case "RecordSchema":
        return this.formatRecordSchema(body, indent);
      case "TaggedUnionSchema":
        return this.formatTaggedUnionSchema(body, indent);
      case "StructuralUnionSchema":
        return (
          "\n" +
          body.members
            .map(
              (member) =>
                `${this.spaces(indent + this.indentSize)}| ${this.formatType(member, indent + this.indentSize)}`,
            )
            .join("\n")
        );
      case "RefinementSchema":
        return `${this.formatType(body.baseType)} |> ${this.formatExpression(body.refinement, indent)}`;
      case "TypeSignatureSchema":
        return this.formatType(body.signature);
    }
  }

  private formatRecordSchema(schema: RecordSchema, indent = 0): string {
    if (schema.fields.length === 0) return "{}";
    const fieldIndent = this.spaces(indent + this.indentSize);
    const closingIndent = this.spaces(indent);
    const fields = schema.fields
      .map((f) => {
        const leading = this.formatLeadingComments(f, fieldIndent);
        const trailing = this.getTrailingComment(f.span.end.line);
        const refinement = f.refinement
          ? ` |> ${this.formatExpression(f.refinement, indent + this.indentSize)}`
          : "";
        const def = f.defaultValue
          ? ` = ${this.formatExpression(f.defaultValue, indent + this.indentSize)}`
          : "";
        const key = this.formatRecordKey(f.name, { quoteReserved: false });
        const explicitKey = f.optional && !isJSNullishType(f.typeAnnotation);
        const suffix = explicitKey ? " |> optionalKey" : "";
        return `${leading}${fieldIndent}${key}: ${this.formatType(f.typeAnnotation, indent + this.indentSize)}${refinement}${suffix}${def}${trailing}`;
      })
      .join("\n");
    return `{\n${fields}\n${closingIndent}}`;
  }

  private formatTaggedUnionSchema(
    schema: TaggedUnionSchema,
    indent = 0,
  ): string {
    const variantIndent = this.spaces(indent + this.indentSize);
    const variants = schema.variants
      .map((v) => {
        const leading = this.formatLeadingComments(v, variantIndent);
        const trailing = this.getTrailingComment(v.span.end.line);
        const fields =
          v.fields.length > 0
            ? `(${v.fields.map((f) => `${f.name.name}: ${this.formatType(f.typeAnnotation)}`).join(", ")})`
            : "";
        return `${leading}${variantIndent}| ${v.name.name}${fields}${trailing}`;
      })
      .join("\n");
    return `\n${variants}`;
  }

  private formatErrorDeclaration(decl: ErrorDeclaration): string {
    if (decl.payload)
      return `error ${decl.id.name} = ${decl.payload.name.name}`;
    const typeParams = this.formatTypeParameters(decl.typeParams);
    if (decl.fields.length === 0) {
      return `error ${decl.id.name}${typeParams} = {}`;
    }
    const fieldIndent = this.spaces(this.indentSize);
    const fields = decl.fields
      .map((f) => {
        const leading = this.formatLeadingComments(f, fieldIndent);
        const trailing = this.getTrailingComment(f.span.end.line);
        return `${leading}${fieldIndent}${f.name.name}: ${this.formatType(f.typeAnnotation)}${trailing}`;
      })
      .join("\n");
    return `error ${decl.id.name}${typeParams} = {\n${fields}\n}`;
  }

  private formatServiceDeclaration(
    decl: ServiceDeclaration,
    indent = 0,
  ): string {
    let tag = "";
    if (decl.customTag) {
      const firstPart = decl.customTag.parts[0];
      const rawVal =
        firstPart && firstPart.kind === "StringRawPart" ? firstPart.value : "";
      tag = ` "${this.escapeStringPart(rawVal)}"`;
    }
    const typeParams = this.formatTypeParameters(decl.typeParams);
    const memberIndent = this.spaces(indent + this.indentSize);
    const members = decl.members
      .map((m) => {
        const leading = this.formatLeadingComments(m, memberIndent);
        const trailing = this.getTrailingComment(m.span.end.line);
        return `${leading}${memberIndent}${m.name.name}: ${this.formatType(m.typeAnnotation)}${trailing}`;
      })
      .join("\n");
    if (decl.members.length === 0) {
      return `service ${decl.id.name}${typeParams}${tag} = {}`;
    }
    return `service ${decl.id.name}${typeParams}${tag} = {\n${members}\n${this.spaces(indent)}}`;
  }

  private formatBindingDeclaration(
    decl: BindingDeclaration,
    indent = 0,
  ): string {
    const js = decl.isJs ? "js " : "";
    const modifier = decl.isMut
      ? "mut "
      : decl.init.kind === "FunctionExpression" && decl.init.isTailrec
        ? "tailrec "
        : "";
    const typeAnn = decl.typeAnnotation
      ? `: ${this.formatType(decl.typeAnnotation)}`
      : "";
    const idStr =
      decl.id.kind === "Identifier" || decl.id.kind === "UpperIdentifier"
        ? decl.id.name
        : this.formatPattern(decl.id);
    const prefix = `${js}${modifier}${idStr}${typeAnn} =`;
    const init = this.formatBindingInit(decl, indent);
    return `${prefix}${init}`;
  }

  private formatBindingTarget(target: BindingTarget): string {
    return target.kind === "Identifier" || target.kind === "UpperIdentifier"
      ? target.name
      : this.formatPattern(target);
  }

  private formatFunctionSignature(
    expr: FunctionExpression,
    indent: number,
  ): string {
    const typeParams = this.formatTypeParameters(expr.typeParams);
    const params = expr.params
      .map((p) => {
        const rest = p.isRest ? "..." : "";
        const type = p.typeAnnotation
          ? `: ${this.formatType(p.typeAnnotation)}`
          : "";
        const defaultValue = p.defaultValue
          ? ` = ${this.formatExpression(p.defaultValue, indent)}`
          : "";
        return `${rest}${this.formatBindingTarget(p.name)}${type}${defaultValue}`;
      })
      .join(", ");
    const ret = expr.returnType ? `: ${this.formatType(expr.returnType)}` : "";
    const isArrowOnly =
      expr.params.length === 0 &&
      !expr.returnType &&
      expr.span &&
      this.source.slice(expr.span.start.offset, expr.span.start.offset + 2) ===
        "=>";
    return isArrowOnly ? `=>` : `${typeParams}(${params})${ret} =>`;
  }

  private formatBindingInit(decl: BindingDeclaration, indent = 0): string {
    const init = decl.init;
    if (init.kind === "FunctionExpression") {
      const sig = " " + this.formatFunctionSignature(init, indent);
      if (init.body.kind === "BlockStatement") {
        const body = this.formatBlockStatement(
          init.body,
          indent + this.indentSize,
        );
        return `${sig}\n${body}`;
      }
      const expanded = this.tryFormatExpandedPipeline(init.body, indent);
      if (expanded !== null) {
        return `${sig}\n${this.spaces(indent + this.indentSize)}${expanded}`;
      }
      return this.formatArrowBody(sig, init.body, indent);
    }

    if (init.kind === "RecordExpression") {
      const record = this.formatRecordExpression(init, indent);
      if (init.span.start.line > decl.span.start.line && !record.includes("\n"))
        return `\n${this.spaces(indent + this.indentSize)}${record}`;
      return " " + record;
    }

    const expandedPipeline = this.tryFormatExpandedPipeline(init, indent);
    if (expandedPipeline !== null) {
      return `\n${this.spaces(indent + this.indentSize)}${expandedPipeline}`;
    }

    if (init.kind === "EffectBlockExpression") {
      const block = this.formatEffectBlock(init, indent + this.indentSize);
      if (
        init.span.start.line === decl.span.start.line &&
        !block.includes("\n")
      ) {
        return ` ${block}`;
      }
      return `\n${this.spaces(indent + this.indentSize)}${block}`;
    }

    if (init.kind === "MatchExpression") {
      const isSingleLine =
        init.arms.length > 0 &&
        init.arms[0]?.span.start.line === init.span.start.line &&
        init.arms.every((a) => a.body.kind !== "BlockStatement");
      if (!isSingleLine) {
        return `\n${this.spaces(indent + this.indentSize)}${this.formatMatchExpression(init, indent + this.indentSize)}`;
      }
    }

    if (init.span.start.line > decl.span.start.line) {
      return `\n${this.spaces(indent + this.indentSize)}${this.formatExpression(init, indent + this.indentSize)}`;
    }

    if (
      init.kind === "BinaryExpression" &&
      (init.operator === "and" || init.operator === "or")
    ) {
      const formatted = this.formatExpression(init, indent + this.indentSize);
      if (formatted.includes("\n")) {
        return `\n${this.spaces(indent + this.indentSize)}${formatted}`;
      }
      return ` ${formatted}`;
    }

    return ` ${this.formatExpression(init, indent)}`;
  }

  private unrollPipeline(expr: PipelineExpression): PipelineChain {
    const steps: PipelineStep[] = [];
    let curr: Expression = expr;
    while (curr.kind === "PipelineExpression") {
      steps.unshift({ deferred: curr.deferred ?? false, expr: curr.right });
      curr = curr.left;
    }
    return { head: curr, steps };
  }

  private shouldExpandPipeline(chain: PipelineChain, indent: number): boolean {
    const lastStep = chain.steps[chain.steps.length - 1]?.expr;
    if (
      this.inlinePipelineDepth > 0 &&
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
    )
      return true;
    const text = `${this.formatExpression(chain.head, indent)} |> ${this.formatExpression(firstStep, indent)}`;
    const maxInline = Math.min(80, this.lineWidth);
    return text.includes("\n") || indent + text.length > maxInline;
  }

  private tryFormatExpandedPipeline(
    expr: Expression,
    indent: number,
  ): string | null {
    if (expr.kind !== "PipelineExpression") return null;
    const pipelineIndent = indent + this.indentSize;
    if (!this.shouldExpandPipeline(this.unrollPipeline(expr), pipelineIndent)) {
      return null;
    }
    return this.formatPipelineExpression(expr, pipelineIndent);
  }

  private formatPrefixedRhs(
    prefix: string,
    expr: Expression,
    indent: number,
  ): string {
    const expanded = this.tryFormatExpandedPipeline(expr, indent);
    if (expanded !== null) {
      return `${prefix}\n${this.spaces(indent + this.indentSize)}${expanded}`;
    }
    return `${prefix} ${this.formatExpression(expr, indent)}`;
  }

  private formatArrowBody(
    sig: string,
    body: Expression,
    indent: number,
  ): string {
    if (body.kind === "RecordExpression") {
      return `${sig} ${this.formatArrowExpression(body, indent)}`;
    }
    return this.formatPrefixedRhs(sig, body, indent);
  }

  private formatPipelineExpression(
    expr: PipelineExpression,
    indent = 0,
  ): string {
    const chain = this.unrollPipeline(expr);
    const isMulti = this.shouldExpandPipeline(chain, indent);
    const head = this.formatExpression(chain.head, indent);

    if (!isMulti) {
      const rest = chain.steps
        .map(
          (step) =>
            `${step.deferred ? "|>>" : "|>"} ${this.formatExpression(step.expr, indent)}`,
        )
        .join(" ");
      return `${head} ${rest}`;
    }

    const stepIndent = this.spaces(indent);
    const steps = chain.steps
      .map((step) => {
        const op = step.deferred ? "|>>" : "|>";
        const trailing = this.getTrailingComment(step.expr.span.end.line);
        return `${stepIndent}${op} ${this.formatExpression(step.expr, indent)}${trailing}`;
      })
      .join("\n");

    return `${head}\n${steps}`;
  }

  private formatTarget(
    target:
      | Identifier
      | import("../ast/types.js").DotPathExpression
      | import("../ast/types.js").IndexExpression,
  ): string {
    if (target.kind === "Identifier") {
      return target.name;
    }
    if (target.kind === "IndexExpression")
      return this.formatExpression(target, 0);
    return target.path.map((p) => p.name).join(".");
  }

  private formatStatement(stmt: Statement, indent: number): string {
    switch (stmt.kind) {
      case "BindingDeclaration":
        return this.formatBindingDeclaration(stmt, indent);
      case "AssignmentStatement":
        return this.formatPrefixedRhs(
          `${this.formatTarget(stmt.target)} =`,
          stmt.value,
          indent,
        );
      case "ExpressionStatement":
        return (
          this.tryFormatExpandedPipeline(stmt.expression, indent) ??
          this.formatExpression(stmt.expression, indent)
        );
      case "ReturnStatement":
        return this.formatPrefixedRhs("=>", stmt.argument, indent);
      case "WhenStatement":
        if (stmt.isEarlyReturn) {
          return this.formatPrefixedRhs(
            `when (${this.formatExpression(stmt.condition, indent)}) =>`,
            stmt.consequent as Expression,
            indent,
          );
        }
        return `when (${this.formatExpression(stmt.condition, indent)}) {\n${this.formatBlockStatement(stmt.consequent as BlockStatement, indent + this.indentSize, true)}\n${this.spaces(indent)}}`;
    }
  }

  private formatCommentedList<T extends ASTNode>(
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

  private formatBlockStatement(
    stmt: BlockStatement,
    indent: number,
    preserveSingleReturn = false,
  ): string {
    const lines: string[] = [];
    const lineIndent = this.spaces(indent);
    const blockLeading = this.formatLeadingComments(stmt, lineIndent);
    if (blockLeading) {
      lines.push(blockLeading.trimEnd());
    }

    const isSingleReturn =
      !preserveSingleReturn &&
      stmt.statements.length === 1 &&
      stmt.statements[0]?.kind === "ReturnStatement" &&
      !stmt.finalExpression;

    const items: ASTNode[] = stmt.finalExpression
      ? [...stmt.statements, stmt.finalExpression]
      : stmt.statements;
    lines.push(
      ...this.formatCommentedList(items, lineIndent, (_item, i) => {
        if (i >= stmt.statements.length) {
          return this.formatExpression(stmt.finalExpression!, indent);
        }
        const s = stmt.statements[i]!;
        return isSingleReturn && s.kind === "ReturnStatement"
          ? this.formatExpression(s.argument, indent)
          : this.formatStatement(s, indent);
      }),
    );

    return lines.join("\n");
  }

  private formatEffectBlock(expr: EffectBlockExpression, indent = 0): string {
    const innerIndent = indent + this.indentSize;
    const stmtIndent = this.spaces(innerIndent);
    const items = expr.hasReturnBind
      ? expr.body
      : [...expr.body, expr.finalExpression];
    const prefix = expr.unscoped ? "effect (unscoped)" : "effect";
    const end = expr.closingBraceEnd ?? expr.span.end;
    const comment = this.trailingComments.get(end.line);
    const closingComment =
      comment &&
      comment.col >= end.column &&
      this.source
        .slice(end.offset, end.offset + comment.col - end.column)
        .trim() === ""
        ? this.getTrailingComment(end.line)
        : "";
    const keepInline =
      expr.hasReturnBind &&
      expr.body.length === 1 &&
      expr.span.start.line === end.line;

    const lines = this.formatCommentedList(
      items,
      stmtIndent,
      (_item, i) => {
        if (i === expr.body.length) {
          return `=> ${this.formatExpression(expr.finalExpression, innerIndent)}`;
        }
        const arrow =
          expr.hasReturnBind && i === expr.body.length - 1 ? "=> " : "";
        return arrow + this.formatEffectStatement(expr.body[i]!, innerIndent);
      },
      end.line,
    );

    if (keepInline && lines[0] && !lines[0].includes("\n")) {
      const inline = `${prefix} { ${lines[0].trimStart()} }`;
      if (indent + inline.length + closingComment.length <= this.lineWidth)
        return inline + closingComment;
    }

    return `${prefix} {\n${lines.join("\n")}\n${this.spaces(indent)}}${closingComment}`;
  }

  private formatParBlock(expr: ParBlockExpression, indent = 0): string {
    const innerIndent = indent + this.indentSize;
    const stmtIndent = this.spaces(innerIndent);
    const lines = this.formatCommentedList(
      parItems(expr),
      stmtIndent,
      (_item, i) =>
        i < expr.body.length
          ? this.formatEffectStatement(expr.body[i]!, innerIndent)
          : `=> ${this.formatExpression(expr.finalExpression, innerIndent)}`,
      expr.span.end.line,
      expr,
    );

    const opt = expr.concurrency
      ? ` (${this.formatExpression(expr.concurrency)})`
      : "";
    return `par${opt} {\n${lines.join("\n")}\n${this.spaces(indent)}}`;
  }

  private formatEffectStatement(stmt: EffectStatement, indent: number): string {
    switch (stmt.kind) {
      case "EffectBindStatement": {
        const idStr =
          stmt.id.kind === "Identifier"
            ? stmt.id.name
            : this.formatPattern(stmt.id);
        return `${idStr} <- ${this.formatExpression(stmt.effect, indent)}`;
      }
      case "EffectDiscardStatement":
        return `_ <- ${this.formatExpression(stmt.effect, indent)}`;
      case "BindingDeclaration":
        return this.formatBindingDeclaration(stmt, indent);
      case "AssignmentStatement":
        return `${this.formatTarget(stmt.target)} = ${this.formatExpression(stmt.value, indent)}`;
      case "EffectControlFlowStatement":
        return this.formatExpression(stmt.statement, indent);
      case "WhenStatement":
        return this.formatStatement(stmt, indent);
    }
  }

  private formatMatchExpression(expr: MatchExpression, indent = 0): string {
    const keyword = expr.isCatch ? "catch" : "match";
    const isSingleLine =
      expr.arms.length > 0 &&
      expr.arms[0]?.span.start.line === expr.span.start.line &&
      expr.arms.every((a) => a.body.kind !== "BlockStatement");

    if (isSingleLine) {
      const scrutinee = expr.scrutinee
        ? ` ${this.formatExpression(expr.scrutinee, indent)}`
        : "";
      const arms = expr.arms.map((a) => this.formatMatchArmInline(a)).join(" ");
      return `${keyword}${scrutinee} ${arms}`;
    }

    const scrutinee = expr.scrutinee
      ? ` ${this.formatExpression(expr.scrutinee, indent)}`
      : "";
    const arms = expr.arms
      .map((a) => this.formatMatchArm(a, indent + this.indentSize))
      .join("\n");
    return `${keyword}${scrutinee}\n${arms}`;
  }

  private formatMatchArm(arm: MatchArm, indent: number): string {
    const armIndent = this.spaces(indent);
    const leading = this.formatLeadingComments(arm, armIndent);
    const trailing = this.getTrailingComment(arm.span.end.line);
    const pat = this.formatPattern(arm.pattern);
    const guard = arm.guard
      ? ` when ${this.formatExpression(arm.guard, indent + this.indentSize)}`
      : "";

    if (arm.body.kind === "BlockStatement") {
      const bodyIndent = indent + this.indentSize * 2;
      const body = this.formatBlockStatement(arm.body, bodyIndent);
      return `${leading}${armIndent}| ${pat}${guard} =>\n${body}${trailing}`;
    } else {
      if (arm.body.kind === "PipelineExpression") {
        const bodyIndent = indent + this.indentSize;
        const body = this.formatExpression(arm.body, bodyIndent);
        if (body.includes("\n")) {
          return `${leading}${armIndent}| ${pat}${guard} =>\n${this.spaces(bodyIndent)}${body}${trailing}`;
        }
      }
      const body = this.formatArrowExpression(arm.body, indent);
      return `${leading}${armIndent}| ${pat}${guard} => ${body}${trailing}`;
    }
  }

  private formatMatchArmInline(arm: MatchArm): string {
    const pat = this.formatPattern(arm.pattern);
    const guard = arm.guard
      ? ` when ${this.formatExpression(arm.guard, 0)}`
      : "";
    const body =
      arm.body.kind === "BlockStatement"
        ? this.formatBlockStatement(arm.body, 0)
        : this.formatArrowExpression(arm.body, 0);
    return `| ${pat}${guard} => ${body}`;
  }

  private formatArrowExpression(body: Expression, indent: number): string {
    const text = this.formatExpression(body, indent);
    if (body.kind !== "RecordExpression") return text;
    // Keep the parser's record-versus-block decision after changing line breaks.
    const fragment = text.replaceAll(`\n${this.spaces(indent)}`, "\n");
    const parser = new Parser(new Lexer(fragment, this.filename).tokenize());
    return parser.isBraceBlock() ? `(${text})` : text;
  }

  private formatPattern(pat: Pattern): string {
    switch (pat.kind) {
      case "WildcardPattern":
        return "_";
      case "LiteralPattern": {
        if (pat.literal.kind === "BooleanLiteral" && pat.literal.rawExpr) {
          return this.formatExpression(pat.literal.rawExpr, 0);
        }
        return this.formatLiteral(pat.literal);
      }
      case "VariablePattern":
        return pat.name.name;
      case "ConstructorPattern": {
        const args =
          pat.args.length > 0
            ? `(${pat.args.map((a) => this.formatPattern(a)).join(", ")})`
            : "";
        return `${pat.constructorName.name}${args}`;
      }
      case "RecordPattern":
        return `{ ${pat.fields.map((f) => (f.isRest ? `...${f.key.name}` : f.pattern ? `${f.key.name}: ${this.formatPattern(f.pattern)}` : f.key.name)).join(", ")} }`;
      case "ArrayPattern":
        return `[${pat.elements.map((e) => this.formatPattern(e)).join(", ")}]`;
      case "RestPattern":
        return `...${this.formatPattern(pat.argument)}`;
      case "OrPattern":
        return pat.patterns.map((p) => this.formatPattern(p)).join(" | ");
    }
  }

  private formatRecordExpression(expr: RecordExpression, indent = 0): string {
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
      return `(${this.formatPipelineExpression(expr, indent)})`;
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
        return this.formatPipelineExpression(expr, indent);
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
        return this.formatParBlock(expr, indent);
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

  private formatLiteral(lit: Literal): string {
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
              ? `${rest}${this.formatBindingTarget(p.name)}: ${typeStr}`
              : `${rest}${typeStr}`;
          })
          .join(", ");
        return `${this.formatTypeParameters(node.typeParams)}(${params}) => ${this.formatType(node.returnType, indent)}`;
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

  private formatTsEscape(code: string): string {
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
