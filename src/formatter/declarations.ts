import { isJSNullishType } from "../ast/fields.js";
import type {
  ASTNode,
  BindingDeclaration,
  BindingTarget,
  BlockStatement,
  EffectBlockExpression,
  ErrorDeclaration,
  Expression,
  FunctionExpression,
  Identifier,
  ImportDeclaration,
  MatchExpression,
  Pattern,
  RecordExpression,
  RecordSchema,
  SchemaBody,
  SchemaDeclaration,
  SchemaExpression,
  ServiceDeclaration,
  Statement,
  TaggedUnionSchema,
  TopLevelDeclaration,
  TypeNode,
  TypeParameter,
  WhenStatement,
} from "../ast/types.js";
import { renderExportFrom, renderSourceImport } from "../emitter/imports.js";
import { extractComments, type Comment } from "./comments.js";

export interface FormatterDeclarationHost {
  readonly sourceText: string;
  readonly indentStep: number;
  spaces(count: number): string;
  escapeStringPart(val: string): string;
  formatRecordKey(
    name: Identifier,
    options?: { quoteReserved?: boolean },
  ): string;
  formatLeadingComments(node: ASTNode, indentStr: string): string;
  getTrailingComment(line: number): string;
  formatExpression(expr: Expression, indent?: number): string;
  formatType(node: TypeNode, indent?: number): string;
  formatTsEscape(code: string): string;
  formatStatement(stmt: Statement, indent: number): string;
  formatBlockStatement(
    stmt: BlockStatement,
    indent: number,
    preserveSingleReturn?: boolean,
  ): string;
  formatRecordExpression(expr: RecordExpression, indent?: number): string;
  formatEffectBlock(expr: EffectBlockExpression, indent?: number): string;
  formatMatchExpression(expr: MatchExpression, indent?: number): string;
  formatPattern(pat: Pattern): string;
  tryFormatExpandedPipeline(expr: Expression, indent: number): string | null;
  formatArrowBody(sig: string, body: Expression, indent: number): string;
}

export function isMultiLineTopLevelDeclaration(
  decl: TopLevelDeclaration,
  formatted: string,
): boolean {
  const inner = decl.kind === "ExportDeclaration" ? decl.declaration : decl;
  return (
    inner.kind === "ServiceDeclaration" ||
    (inner.kind === "SchemaDeclaration" &&
      inner.body.kind !== "TypeSignatureSchema" &&
      inner.body.kind !== "ImportedTsSchema" &&
      (inner.body.kind !== "ExpressionSchema" || formatted.includes("\n"))) ||
    ((inner.kind === "BindingDeclaration" ||
      inner.kind === "ExportDefaultDeclaration") &&
      formatted.includes("\n"))
  );
}

export function formatTopLevelDeclarationCode(
  host: FormatterDeclarationHost,
  decl: TopLevelDeclaration,
): string {
  switch (decl.kind) {
    case "ExportDeclaration":
      return `export ${formatDeclarationCode(host, decl.declaration)}`;
    case "ExportDefaultDeclaration":
      return `export default ${host.formatExpression(decl.expression, 0)}`;
    case "ImportDeclaration":
      return formatImportDeclarationCode(host, decl);
    case "ExportFromDeclaration": {
      const part = decl.source.parts[0];
      const value = part && part.kind === "StringRawPart" ? part.value : "";
      return renderExportFrom(decl, `"${host.escapeStringPart(value)}"`).slice(
        0,
        -1,
      );
    }
    case "SchemaDeclaration":
    case "ErrorDeclaration":
    case "ServiceDeclaration":
    case "BindingDeclaration":
    case "WhenStatement":
      return formatDeclarationCode(host, decl);
    case "TsEscapeDeclaration":
      return host.formatTsEscape(decl.code);
    case "AsDeclaration": {
      const prefix = decl.serviceName ? `as ${decl.serviceName.name}` : "as";
      return decl.code.includes("\n")
        ? `${prefix} {\n${decl.code}\n}`
        : `${prefix} { ${decl.code} }`;
    }
  }
}

function formatDeclarationCode(
  host: FormatterDeclarationHost,
  decl:
    | SchemaDeclaration
    | ErrorDeclaration
    | ServiceDeclaration
    | BindingDeclaration
    | WhenStatement,
): string {
  switch (decl.kind) {
    case "SchemaDeclaration":
      return formatSchemaDeclarationCode(host, decl, 0);
    case "ErrorDeclaration":
      return formatErrorDeclarationCode(host, decl);
    case "ServiceDeclaration":
      return formatServiceDeclarationCode(host, decl, 0);
    case "BindingDeclaration":
      return formatBindingDeclarationCode(host, decl, 0);
    case "WhenStatement":
      return host.formatStatement(decl, 0);
  }
}

function formatImportDeclarationCode(
  host: FormatterDeclarationHost,
  decl: ImportDeclaration,
): string {
  const original = host.sourceText.slice(
    decl.span.start.offset,
    decl.span.end.offset,
  );
  const firstPart = decl.source.parts[0];
  const rawVal =
    firstPart && firstPart.kind === "StringRawPart" ? firstPart.value : "";
  const source = `"${host.escapeStringPart(rawVal)}"`;
  const rendered = renderSourceImport(decl, source).slice(0, -1);
  const comments = extractComments(original);
  if (comments.length === 0) return rendered;

  // Line comments need a multiline import so they stay next to their specifier.
  const open = rendered.indexOf("{");
  const close = rendered.indexOf("}", open);
  if (open < 0 || close < 0) return original;
  const lines = [rendered.slice(0, open + 1)];
  const indent = host.spaces(host.indentStep);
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

export function formatTypeParametersCode(
  host: FormatterDeclarationHost,
  typeParams: TypeParameter[] | undefined,
): string {
  if (!typeParams || typeParams.length === 0) return "";
  return `<${typeParams
    .map((param) =>
      param.constraint
        ? `${param.name.name} extends ${host.formatType(param.constraint)}`
        : param.name.name,
    )
    .join(", ")}>`;
}

export function formatSchemaExpressionCode(
  host: FormatterDeclarationHost,
  expr: SchemaExpression,
  indent = 0,
): string {
  if (expr.body.kind === "RecordSchema") {
    return `schema ${formatRecordSchemaCode(host, expr.body, indent)}`;
  }
  return `schema ${host.formatType(expr.body, indent)}`;
}

function formatSchemaDeclarationCode(
  host: FormatterDeclarationHost,
  decl: SchemaDeclaration,
  indent = 0,
): string {
  if (decl.body.kind === "ImportedTsSchema") {
    return `${decl.id.name} = ${decl.body.adapterName}(${host.formatType(decl.body.typeNode, indent)})`;
  }
  const typeParams = formatTypeParametersCode(host, decl.typeParams);
  const body = formatSchemaBodyCode(
    host,
    decl.body,
    indent,
    decl.span.start.line,
  );
  const sep = body.startsWith("\n") ? " =" : " = ";
  return `schema ${decl.id.name}${typeParams}${sep}${body}`;
}

function formatSchemaBodyCode(
  host: FormatterDeclarationHost,
  body: Exclude<SchemaBody, { kind: "ImportedTsSchema" }>,
  indent = 0,
  declStartLine?: number,
): string {
  switch (body.kind) {
    case "RecordSchema":
      return formatRecordSchemaCode(host, body, indent);
    case "TaggedUnionSchema":
      return formatTaggedUnionSchemaCode(host, body, indent);
    case "StructuralUnionSchema":
      return (
        "\n" +
        body.members
          .map(
            (member) =>
              `${host.spaces(indent + host.indentStep)}| ${host.formatType(member, indent + host.indentStep)}`,
          )
          .join("\n")
      );
    case "RefinementSchema":
      return `${host.formatType(body.baseType)} |> ${host.formatExpression(body.refinement, indent)}`;
    case "TypeSignatureSchema":
      return host.formatType(body.signature);
    case "ExpressionSchema": {
      const expanded = host.tryFormatExpandedPipeline(body.expression, indent);
      if (expanded !== null) {
        return `\n${host.spaces(indent + host.indentStep)}${expanded}`;
      }
      if (
        declStartLine !== undefined &&
        body.expression.span.start.line > declStartLine
      ) {
        return `\n${host.spaces(indent + host.indentStep)}${host.formatExpression(body.expression, indent + host.indentStep)}`;
      }
      return host.formatExpression(body.expression, indent);
    }
  }
}

function formatRecordSchemaCode(
  host: FormatterDeclarationHost,
  schema: RecordSchema,
  indent = 0,
): string {
  if (schema.fields.length === 0) return "{}";
  const fieldIndent = host.spaces(indent + host.indentStep);
  const closingIndent = host.spaces(indent);
  const fields = schema.fields
    .map((f) => {
      const leading = host.formatLeadingComments(f, fieldIndent);
      const trailing = host.getTrailingComment(f.span.end.line);
      const refinement = f.refinement
        ? ` |> ${host.formatExpression(f.refinement, indent + host.indentStep)}`
        : "";
      const def = f.defaultValue
        ? ` = ${host.formatExpression(f.defaultValue, indent + host.indentStep)}`
        : "";
      const key = host.formatRecordKey(f.name, { quoteReserved: false });
      const explicitKey = f.optional && !isJSNullishType(f.typeAnnotation);
      const suffix = explicitKey ? " |> optionalKey" : "";
      return `${leading}${fieldIndent}${key}: ${host.formatType(f.typeAnnotation, indent + host.indentStep)}${refinement}${suffix}${def}${trailing}`;
    })
    .join("\n");
  return `{\n${fields}\n${closingIndent}}`;
}

function formatTaggedUnionSchemaCode(
  host: FormatterDeclarationHost,
  schema: TaggedUnionSchema,
  indent = 0,
): string {
  const variantIndent = host.spaces(indent + host.indentStep);
  const variants = schema.variants
    .map((v) => {
      const leading = host.formatLeadingComments(v, variantIndent);
      const trailing = host.getTrailingComment(v.span.end.line);
      const fields =
        v.fields.length > 0
          ? `(${v.fields.map((f) => `${f.name.name}: ${host.formatType(f.typeAnnotation)}`).join(", ")})`
          : "";
      return `${leading}${variantIndent}| ${v.name.name}${fields}${trailing}`;
    })
    .join("\n");
  return `\n${variants}`;
}

function formatErrorDeclarationCode(
  host: FormatterDeclarationHost,
  decl: ErrorDeclaration,
): string {
  if (decl.payload) return `error ${decl.id.name} = ${decl.payload.name.name}`;
  const typeParams = formatTypeParametersCode(host, decl.typeParams);
  if (decl.fields.length === 0) {
    return `error ${decl.id.name}${typeParams} = {}`;
  }
  const fieldIndent = host.spaces(host.indentStep);
  const fields = decl.fields
    .map((f) => {
      const leading = host.formatLeadingComments(f, fieldIndent);
      const trailing = host.getTrailingComment(f.span.end.line);
      return `${leading}${fieldIndent}${f.name.name}: ${host.formatType(f.typeAnnotation)}${trailing}`;
    })
    .join("\n");
  return `error ${decl.id.name}${typeParams} = {\n${fields}\n}`;
}

function formatServiceDeclarationCode(
  host: FormatterDeclarationHost,
  decl: ServiceDeclaration,
  indent = 0,
): string {
  let tag = "";
  if (decl.customTag) {
    const firstPart = decl.customTag.parts[0];
    const rawVal =
      firstPart && firstPart.kind === "StringRawPart" ? firstPart.value : "";
    tag = ` "${host.escapeStringPart(rawVal)}"`;
  }
  const typeParams = formatTypeParametersCode(host, decl.typeParams);
  const memberIndent = host.spaces(indent + host.indentStep);
  const members = decl.members
    .map((m) => {
      const leading = host.formatLeadingComments(m, memberIndent);
      const trailing = host.getTrailingComment(m.span.end.line);
      return `${leading}${memberIndent}${m.name.name}: ${host.formatType(m.typeAnnotation)}${trailing}`;
    })
    .join("\n");
  if (decl.members.length === 0) {
    return `service ${decl.id.name}${typeParams}${tag} = {}`;
  }
  return `service ${decl.id.name}${typeParams}${tag} = {\n${members}\n${host.spaces(indent)}}`;
}

export function formatBindingDeclarationCode(
  host: FormatterDeclarationHost,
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
    ? `: ${host.formatType(decl.typeAnnotation)}`
    : "";
  const idStr =
    decl.id.kind === "Identifier" || decl.id.kind === "UpperIdentifier"
      ? decl.id.name
      : host.formatPattern(decl.id);
  const prefix = `${js}${modifier}${idStr}${typeAnn} =`;
  const init = formatBindingInitCode(host, decl, indent);
  return `${prefix}${init}`;
}

export function formatBindingTargetCode(
  host: FormatterDeclarationHost,
  target: BindingTarget,
): string {
  return target.kind === "Identifier" || target.kind === "UpperIdentifier"
    ? target.name
    : host.formatPattern(target);
}

export function formatFunctionSignatureCode(
  host: FormatterDeclarationHost,
  expr: FunctionExpression,
  indent: number,
): string {
  const typeParams = formatTypeParametersCode(host, expr.typeParams);
  const params = expr.params
    .map((p) => {
      const rest = p.isRest ? "..." : "";
      const type = p.typeAnnotation
        ? `: ${host.formatType(p.typeAnnotation)}`
        : "";
      const defaultValue = p.defaultValue
        ? ` = ${host.formatExpression(p.defaultValue, indent)}`
        : "";
      return `${rest}${formatBindingTargetCode(host, p.name)}${type}${defaultValue}`;
    })
    .join(", ");
  const ret = expr.returnType ? `: ${host.formatType(expr.returnType)}` : "";
  const isArrowOnly =
    expr.params.length === 0 &&
    !expr.returnType &&
    expr.span &&
    host.sourceText.slice(
      expr.span.start.offset,
      expr.span.start.offset + 2,
    ) === "=>";
  return isArrowOnly ? `=>` : `${typeParams}(${params})${ret} =>`;
}

function formatBindingInitCode(
  host: FormatterDeclarationHost,
  decl: BindingDeclaration,
  indent = 0,
): string {
  const init = decl.init;
  if (init.kind === "FunctionExpression") {
    const sig = " " + formatFunctionSignatureCode(host, init, indent);
    if (init.body.kind === "BlockStatement") {
      const body = host.formatBlockStatement(
        init.body,
        indent + host.indentStep,
      );
      return `${sig}\n${body}`;
    }
    const expanded = host.tryFormatExpandedPipeline(init.body, indent);
    if (expanded !== null) {
      return `${sig}\n${host.spaces(indent + host.indentStep)}${expanded}`;
    }
    return host.formatArrowBody(sig, init.body, indent);
  }

  if (init.kind === "RecordExpression") {
    const record = host.formatRecordExpression(init, indent);
    if (init.span.start.line > decl.span.start.line && !record.includes("\n")) {
      return `\n${host.spaces(indent + host.indentStep)}${record}`;
    }
    return " " + record;
  }

  const expandedPipeline = host.tryFormatExpandedPipeline(init, indent);
  if (expandedPipeline !== null) {
    return `\n${host.spaces(indent + host.indentStep)}${expandedPipeline}`;
  }

  if (init.kind === "EffectBlockExpression") {
    const block = host.formatEffectBlock(init, indent + host.indentStep);
    if (
      init.span.start.line === decl.span.start.line &&
      !block.includes("\n")
    ) {
      return ` ${block}`;
    }
    return `\n${host.spaces(indent + host.indentStep)}${block}`;
  }

  if (init.kind === "MatchExpression") {
    const isSingleLine =
      init.arms.length > 0 &&
      init.arms[0]?.span.start.line === init.span.start.line &&
      init.arms.every((a) => a.body.kind !== "BlockStatement");
    if (!isSingleLine) {
      return `\n${host.spaces(indent + host.indentStep)}${host.formatMatchExpression(init, indent + host.indentStep)}`;
    }
  }

  if (init.span.start.line > decl.span.start.line) {
    return `\n${host.spaces(indent + host.indentStep)}${host.formatExpression(init, indent + host.indentStep)}`;
  }

  if (
    init.kind === "BinaryExpression" &&
    (init.operator === "and" || init.operator === "or")
  ) {
    const formatted = host.formatExpression(init, indent + host.indentStep);
    if (formatted.includes("\n")) {
      return `\n${host.spaces(indent + host.indentStep)}${formatted}`;
    }
    return ` ${formatted}`;
  }

  return ` ${host.formatExpression(init, indent)}`;
}
