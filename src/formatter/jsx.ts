import type {
  Expression,
  JSXAttribute,
  JSXChild,
  JSXElement,
  JSXSelfClosingElement,
  StringLiteral,
} from "../ast/types.js";
import { formatJsxTagName } from "../parser/jsx.js";

export interface FormatterJsxContext {
  getIndentSize(): number;
  getInlinePipelineDepth(): number;
  setInlinePipelineDepth(value: number): void;
  spaces(count: number): string;
  formatExpression(expression: Expression, indent: number): string;
  formatStringLiteral(literal: StringLiteral): string;
}

export class JsxFormatter {
  constructor(private readonly context: FormatterJsxContext) {}

  public formatJsxAttribute(attr: JSXAttribute, indent: number): string {
    if (attr.kind === "JSXSpreadAttribute") {
      return `{...${this.context.formatExpression(attr.argument, indent)}}`;
    }

    const name = attr.name.name;
    if (attr.value === undefined) {
      return name;
    }
    if (attr.value.kind === "StringLiteral") {
      return `${name}=${this.context.formatStringLiteral(attr.value)}`;
    }
    if (attr.value.kind === "JSXExpressionContainer") {
      return `${name}=${this.formatJsxExpressionContainer(
        attr.value.expression,
        attr.value.span,
        indent,
      )}`;
    }
    return `${name}=${this.formatJsxExpressionContainer(
      attr.value,
      attr.value.span,
      indent,
    )}`;
  }

  public formatJsxExpressionContainer(
    expression: Expression,
    span: { start: { line: number }; end: { line: number } },
    indent: number,
  ): string {
    const isSingleLine = span.start.line === span.end.line;
    if (isSingleLine)
      this.context.setInlinePipelineDepth(
        this.context.getInlinePipelineDepth() + 1,
      );
    try {
      return `{${this.context.formatExpression(expression, indent)}}`;
    } finally {
      if (isSingleLine)
        this.context.setInlinePipelineDepth(
          this.context.getInlinePipelineDepth() - 1,
        );
    }
  }

  public formatJsxOpeningTag(
    tagName: string,
    attributes: JSXAttribute[],
    startLine: number,
    endLine: number,
    indent: number,
    selfClosing: boolean,
  ): string {
    if (tagName === "") {
      return selfClosing ? "< />" : "<>";
    }

    const closeToken = selfClosing ? "/>" : ">";
    if (attributes.length === 0) {
      return selfClosing ? `<${tagName} />` : `<${tagName}>`;
    }

    const attrIndentCount = indent + this.context.getIndentSize();
    const formattedAttrs = attributes.map((attr) =>
      this.formatJsxAttribute(attr, attrIndentCount),
    );
    const isMultiline =
      endLine > startLine || formattedAttrs.some((a) => a.includes("\n"));

    if (!isMultiline) {
      return selfClosing
        ? `<${tagName} ${formattedAttrs.join(" ")} />`
        : `<${tagName} ${formattedAttrs.join(" ")}>`;
    }

    const attrIndent = this.context.spaces(attrIndentCount);
    const closeIndent = this.context.spaces(indent);
    const attrLines = formattedAttrs.map((a) => `${attrIndent}${a}`).join("\n");
    return `<${tagName}\n${attrLines}\n${closeIndent}${closeToken}`;
  }

  public formatJsxSelfClosingElement(
    el: JSXSelfClosingElement,
    indent = 0,
  ): string {
    const tagName = formatJsxTagName(el.name);
    return this.formatJsxOpeningTag(
      tagName,
      el.attributes,
      el.span.start.line,
      el.span.end.line,
      indent,
      true,
    );
  }

  public formatJsxChild(child: JSXChild, indent: number): string {
    switch (child.kind) {
      case "JSXText":
        return child.value;
      case "JSXExpressionContainer":
        return this.formatJsxExpressionContainer(
          child.expression,
          child.span,
          indent,
        );
      case "JSXElement":
        return this.formatJsxElement(child, indent);
      case "JSXSelfClosingElement":
        return this.formatJsxSelfClosingElement(child, indent);
    }
  }

  public getJsxChildLineGap(prev: JSXChild, curr: JSXChild): number {
    if (prev.kind === "JSXText") {
      const prevRaw = prev.raw ?? prev.value;
      const trailingMatch = prevRaw.match(/((?:\r?\n\s*)+)$/);
      if (!trailingMatch?.[1]) return 0;
      const newlineCount = (trailingMatch[1].match(/\n/g) ?? []).length;
      return Math.max(1, newlineCount);
    }
    if (curr.kind === "JSXText") {
      const currRaw = curr.raw ?? curr.value;
      const leadingMatch = currRaw.match(/^((?:\s*\r?\n)+)/);
      if (!leadingMatch?.[1]) return 0;
      const newlineCount = (leadingMatch[1].match(/\n/g) ?? []).length;
      return Math.max(1, newlineCount);
    }
    return Math.max(0, curr.span.start.line - prev.span.end.line);
  }

  public formatJsxElement(el: JSXElement, indent = 0): string {
    const tagName = formatJsxTagName(el.openingElement.name);
    const openTag = this.formatJsxOpeningTag(
      tagName,
      el.openingElement.attributes,
      el.openingElement.span.start.line,
      el.openingElement.span.end.line,
      indent,
      false,
    );
    const closeTag = tagName === "" ? "</>" : `</${tagName}>`;

    if (el.children.length === 0) {
      return `${openTag}${closeTag}`;
    }

    const childIndentCount = indent + this.context.getIndentSize();
    const formattedChildren = el.children.map((child) => ({
      node: child,
      text: this.formatJsxChild(child, childIndentCount),
    }));

    const isMultiline =
      el.span.end.line > el.span.start.line ||
      openTag.includes("\n") ||
      formattedChildren.some((c) => c.text.includes("\n"));

    if (!isMultiline) {
      return `${openTag}${formattedChildren.map((c) => c.text).join("")}${closeTag}`;
    }

    const childIndent = this.context.spaces(childIndentCount);
    const closeIndent = this.context.spaces(indent);
    const lines: string[] = [];
    let currentLine = "";

    const flushLine = () => {
      if (currentLine.length > 0) {
        lines.push(`${childIndent}${currentLine}`);
        currentLine = "";
      }
    };

    for (let i = 0; i < formattedChildren.length; i++) {
      const curr = formattedChildren[i];
      if (!curr) continue;
      if (i === 0) {
        currentLine = curr.text;
        continue;
      }

      const prev = formattedChildren[i - 1];
      if (!prev) continue;
      const gap = this.getJsxChildLineGap(prev.node, curr.node);
      const mustStayInline =
        gap === 0 && !prev.text.includes("\n") && !curr.text.includes("\n");

      if (mustStayInline) {
        currentLine += curr.text;
      } else {
        flushLine();
        if (gap > 1) {
          lines.push("");
        }
        currentLine = curr.text;
      }
    }
    flushLine();

    return `${openTag}\n${lines.join("\n")}\n${closeIndent}${closeTag}`;
  }
}
