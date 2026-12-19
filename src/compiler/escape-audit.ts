import * as Effect from "effect/Effect";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import type {
  BindingDeclaration,
  BindingTarget,
  BlockStatement,
  EffectStatement,
  Expression,
  FunctionBody,
  JSXAttribute,
  JSXChild,
  MatchArm,
  Pattern,
  Program,
  SchemaBody,
  Span,
  Statement,
  TopLevelDeclaration,
  TypeNode,
} from "../ast/types.js";
import { declarationFields } from "../ast/fields.js";
import { Lexer } from "../lexer/lexer.js";
import { Parser } from "../parser/parser.js";

export type EscapeHatchKind =
  "raw-ts" | "js-interop" | "wildcard-match" | "typed-hole";

export interface EscapeHatchFinding {
  kind: EscapeHatchKind;
  file: string;
  line: number;
  column: number;
  declaration?: string;
  snippet: string;
}

export interface EscapeAuditCounts {
  rawTs: number;
  jsInterop: number;
  wildcardMatch: number;
  typedHole: number;
  total: number;
}

export interface EscapeAuditFileReport {
  file: string;
  counts: EscapeAuditCounts;
  findings: EscapeHatchFinding[];
}

export interface EscapeAuditReport {
  schemaVersion: 1;
  counts: EscapeAuditCounts;
  files: EscapeAuditFileReport[];
}

const MAX_SNIPPET_LENGTH = 120;

function emptyCounts(): EscapeAuditCounts {
  return {
    rawTs: 0,
    jsInterop: 0,
    wildcardMatch: 0,
    typedHole: 0,
    total: 0,
  };
}

function incrementCounts(
  counts: EscapeAuditCounts,
  kind: EscapeHatchKind,
): void {
  counts.total += 1;
  switch (kind) {
    case "raw-ts":
      counts.rawTs += 1;
      break;
    case "js-interop":
      counts.jsInterop += 1;
      break;
    case "wildcard-match":
      counts.wildcardMatch += 1;
      break;
    case "typed-hole":
      counts.typedHole += 1;
      break;
  }
}

function mergeCounts(
  target: EscapeAuditCounts,
  addition: EscapeAuditCounts,
): void {
  target.rawTs += addition.rawTs;
  target.jsInterop += addition.jsInterop;
  target.wildcardMatch += addition.wildcardMatch;
  target.typedHole += addition.typedHole;
  target.total += addition.total;
}

function truncateSnippet(text: string): string {
  const normalized = text.trim();
  if (normalized.length <= MAX_SNIPPET_LENGTH) {
    return normalized;
  }
  return `${normalized.slice(0, MAX_SNIPPET_LENGTH - 3)}...`;
}

function extractLineSnippet(sourceLines: string[], span: Span): string {
  const lineText = sourceLines[span.start.line - 1] ?? "";
  return truncateSnippet(lineText);
}

function extractSpanSnippet(
  source: string,
  sourceLines: string[],
  span: Span,
  fallback: string,
): string {
  const start = span.start.offset;
  const end = span.end.offset;
  if (start >= 0 && end > start && end <= source.length) {
    const raw = source.slice(start, end);
    const firstLine = raw.split(/\r?\n/)[0]?.trim() ?? "";
    if (firstLine.length > 0) {
      return truncateSnippet(firstLine);
    }
  }
  const lineText = extractLineSnippet(sourceLines, span);
  return lineText.length > 0 ? lineText : truncateSnippet(fallback);
}

function isWildcardArmPattern(pattern: Pattern): boolean {
  if (pattern.kind === "WildcardPattern") {
    return true;
  }
  if (pattern.kind === "OrPattern") {
    return pattern.patterns.some((part) => isWildcardArmPattern(part));
  }
  return false;
}

function collectBindingTargetNames(target: BindingTarget | Pattern): string[] {
  switch (target.kind) {
    case "Identifier":
    case "UpperIdentifier":
      return [target.name];
    case "VariablePattern":
      return [target.name.name];
    case "RestPattern":
      return collectBindingTargetNames(target.argument);
    case "RecordPattern":
      return target.fields.flatMap((field) =>
        field.pattern
          ? collectBindingTargetNames(field.pattern)
          : [field.key.name],
      );
    case "ArrayPattern":
      return target.elements.flatMap((elem) => collectBindingTargetNames(elem));
    case "OrPattern":
      return target.patterns.flatMap((part) => collectBindingTargetNames(part));
    case "WildcardPattern":
    case "LiteralPattern":
    case "ConstructorPattern":
      return [];
  }
}

function formatBindingDeclarationName(
  target: BindingTarget,
): string | undefined {
  if (target.kind === "Identifier" || target.kind === "UpperIdentifier") {
    return target.name;
  }
  const names = collectBindingTargetNames(target);
  return names.length > 0 ? names.join(", ") : undefined;
}

class EscapeAuditVisitor {
  public readonly findings: EscapeHatchFinding[] = [];
  private readonly sourceLines: string[];

  constructor(
    private readonly source: string,
    private readonly filename: string,
    private readonly fullSource = false,
  ) {
    this.sourceLines = source.split(/\r?\n/);
  }

  public visitProgram(program: Program): void {
    for (const decl of program.body) {
      this.visitTopLevelDeclaration(decl, undefined);
    }
  }

  private addFinding(
    kind: EscapeHatchKind,
    span: Span,
    declaration: string | undefined,
    snippet: string,
  ): void {
    const finding: EscapeHatchFinding = {
      kind,
      file: this.filename,
      line: span.start.line,
      column: span.start.column,
      snippet: this.fullSource
        ? this.source.slice(span.start.offset, span.end.offset)
        : snippet,
    };
    if (declaration !== undefined) {
      finding.declaration = declaration;
    }
    this.findings.push(finding);
  }

  private visitTopLevelDeclaration(
    decl: TopLevelDeclaration,
    declaration: string | undefined,
  ): void {
    switch (decl.kind) {
      case "ImportDeclaration":
      case "ExportFromDeclaration":
      case "AsDeclaration":
        return;
      case "ExportDeclaration":
        this.visitTopLevelDeclaration(decl.declaration, declaration);
        return;
      case "ExportDefaultDeclaration":
        this.visitExpression(decl.expression, declaration);
        return;
      case "TsEscapeDeclaration":
        this.addFinding(
          "raw-ts",
          decl.span,
          declaration,
          extractSpanSnippet(
            this.source,
            this.sourceLines,
            decl.span,
            `ts { ${decl.code.trim()} }`,
          ),
        );
        return;
      case "SchemaDeclaration": {
        const declName = decl.id.name;
        this.visitSchemaBody(decl.body, declName);
        return;
      }
      case "ErrorDeclaration":
      case "ServiceDeclaration": {
        const declName = decl.id.name;
        for (const field of declarationFields(decl) ?? []) {
          this.visitTypeNode(field.typeAnnotation, declName);
        }
        return;
      }
      case "BindingDeclaration":
        this.visitBindingDeclaration(decl, declaration);
        return;
      case "WhenStatement":
        this.visitExpression(decl.condition, declaration);
        this.visitFunctionBody(decl.consequent, declaration);
        return;
    }
  }

  private visitBindingDeclaration(
    decl: BindingDeclaration,
    enclosingDeclaration: string | undefined,
  ): void {
    const declName =
      formatBindingDeclarationName(decl.id) ?? enclosingDeclaration;
    if (decl.isJs) {
      this.addFinding(
        "js-interop",
        decl.span,
        declName,
        extractLineSnippet(this.sourceLines, decl.span) ||
          `js ${declName ?? "..."}`,
      );
    }
    if (decl.typeAnnotation) {
      this.visitTypeNode(decl.typeAnnotation, declName);
    }
    this.visitExpression(decl.init, declName);
  }

  private visitSchemaBody(body: SchemaBody, declaration: string): void {
    switch (body.kind) {
      case "RecordSchema":
        for (const field of body.fields) {
          this.visitTypeNode(field.typeAnnotation, declaration);
          if (field.refinement) {
            this.visitExpression(field.refinement, declaration);
          }
          if (field.defaultValue) {
            this.visitExpression(field.defaultValue, declaration);
          }
        }
        return;
      case "TaggedUnionSchema":
        for (const variant of body.variants) {
          for (const field of variant.fields) {
            this.visitTypeNode(field.typeAnnotation, declaration);
          }
        }
        return;
      case "StructuralUnionSchema":
        for (const member of body.members) {
          this.visitTypeNode(member, declaration);
        }
        return;
      case "RefinementSchema":
        this.visitTypeNode(body.baseType, declaration);
        this.visitExpression(body.refinement, declaration);
        return;
      case "TypeSignatureSchema":
        this.visitTypeNode(body.signature, declaration);
        return;
      case "TsDerivedSchema":
        this.visitTypeNode(body.targetType, declaration);
        return;
      case "ImportedTsSchema":
        this.visitTypeNode(body.typeNode, declaration);
        for (const arg of body.typeArgs) {
          this.visitTypeNode(arg, declaration);
        }
        for (const arg of body.typeArguments) {
          this.visitTypeNode(arg, declaration);
        }
        return;
    }
  }

  private visitTypeNode(node: TypeNode, declaration: string | undefined): void {
    switch (node.kind) {
      case "TsEscapeTypeNode":
        this.addFinding(
          "raw-ts",
          node.span,
          declaration,
          extractSpanSnippet(
            this.source,
            this.sourceLines,
            node.span,
            `ts { ${node.code.trim()} }`,
          ),
        );
        return;
      case "TypeReferenceNode":
      case "QualifiedTypeReferenceNode":
        if (node.typeArgs) {
          for (const arg of node.typeArgs) {
            this.visitTypeNode(arg, declaration);
          }
        }
        return;
      case "FunctionTypeNode":
        if (node.typeParams) {
          for (const tp of node.typeParams) {
            if (tp.constraint) {
              this.visitTypeNode(tp.constraint, declaration);
            }
          }
        }
        for (const param of node.params) {
          if (param.typeAnnotation) {
            this.visitTypeNode(param.typeAnnotation, declaration);
          }
          if (param.defaultValue) {
            this.visitExpression(param.defaultValue, declaration);
          }
        }
        this.visitTypeNode(node.returnType, declaration);
        return;
      case "EffectTypeNode":
        this.visitTypeNode(node.success, declaration);
        if (node.error) {
          this.visitTypeNode(node.error, declaration);
        }
        if (node.requirements) {
          this.visitTypeNode(node.requirements, declaration);
        }
        return;
      case "RecordTypeNode":
        for (const field of node.fields) {
          this.visitTypeNode(field.typeAnnotation, declaration);
          if (field.defaultValue) {
            this.visitExpression(field.defaultValue, declaration);
          }
        }
        return;
      case "ArrayTypeNode":
        this.visitTypeNode(node.elementType, declaration);
        return;
      case "UnionTypeNode":
      case "IntersectionTypeNode":
        for (const member of node.types) {
          this.visitTypeNode(member, declaration);
        }
        return;
      case "TypeQueryNode":
        this.visitExpression(node.expr, declaration);
        return;
      case "IndexedAccessTypeNode":
        this.visitTypeNode(node.objectType, declaration);
        this.visitTypeNode(node.indexType, declaration);
        return;
      case "ParenthesizedTypeNode":
        this.visitTypeNode(node.typeNode, declaration);
        return;
      case "LiteralTypeNode":
        return;
    }
  }

  private visitFunctionBody(
    body: FunctionBody,
    declaration: string | undefined,
  ): void {
    if (body.kind === "BlockStatement") {
      this.visitBlockStatement(body, declaration);
      return;
    }
    this.visitExpression(body, declaration);
  }

  private visitBlockStatement(
    block: BlockStatement,
    declaration: string | undefined,
  ): void {
    for (const stmt of block.statements) {
      this.visitStatement(stmt, declaration);
    }
    if (block.finalExpression) {
      this.visitExpression(block.finalExpression, declaration);
    }
  }

  private visitStatement(
    stmt: Statement,
    declaration: string | undefined,
  ): void {
    switch (stmt.kind) {
      case "BindingDeclaration":
        this.visitBindingDeclaration(stmt, declaration);
        return;
      case "AssignmentStatement":
        if (stmt.target.kind === "IndexExpression") {
          this.visitExpression(stmt.target, declaration);
        }
        this.visitExpression(stmt.value, declaration);
        return;
      case "ExpressionStatement":
        this.visitExpression(stmt.expression, declaration);
        return;
      case "ReturnStatement":
        this.visitExpression(stmt.argument, declaration);
        return;
      case "WhenStatement":
        this.visitExpression(stmt.condition, declaration);
        this.visitFunctionBody(stmt.consequent, declaration);
        return;
    }
  }

  private visitEffectStatement(
    stmt: EffectStatement,
    declaration: string | undefined,
  ): void {
    switch (stmt.kind) {
      case "EffectBindStatement":
        this.visitExpression(stmt.effect, declaration);
        return;
      case "EffectDiscardStatement":
        this.visitExpression(stmt.effect, declaration);
        return;
      case "EffectControlFlowStatement":
        this.visitExpression(stmt.statement, declaration);
        return;
      case "BindingDeclaration":
      case "AssignmentStatement":
      case "WhenStatement":
        this.visitStatement(stmt, declaration);
        return;
    }
  }

  private visitMatchArm(arm: MatchArm, declaration: string | undefined): void {
    if (isWildcardArmPattern(arm.pattern)) {
      this.addFinding(
        "wildcard-match",
        arm.span,
        declaration,
        extractSpanSnippet(
          this.source,
          this.sourceLines,
          arm.span,
          "| _ => ...",
        ),
      );
    }
    this.visitPattern(arm.pattern, declaration);
    if (arm.guard) {
      this.visitExpression(arm.guard, declaration);
    }
    this.visitFunctionBody(arm.body, declaration);
  }

  private visitPattern(
    pattern: Pattern,
    declaration: string | undefined,
  ): void {
    switch (pattern.kind) {
      case "WildcardPattern":
      case "VariablePattern":
        return;
      case "LiteralPattern": {
        const rawExpr = (pattern.literal as { rawExpr?: Expression }).rawExpr;
        if (rawExpr) {
          this.visitExpression(rawExpr, declaration);
        } else if (pattern.literal.kind === "StringLiteral") {
          for (const part of pattern.literal.parts) {
            if (part.kind === "StringInterpolationPart") {
              this.visitExpression(part.expression, declaration);
            }
          }
        }
        return;
      }
      case "ConstructorPattern":
        for (const arg of pattern.args) {
          this.visitPattern(arg, declaration);
        }
        return;
      case "RecordPattern":
        for (const field of pattern.fields) {
          if (field.pattern) {
            this.visitPattern(field.pattern, declaration);
          }
        }
        return;
      case "ArrayPattern":
        for (const elem of pattern.elements) {
          this.visitPattern(elem, declaration);
        }
        return;
      case "RestPattern":
        this.visitPattern(pattern.argument, declaration);
        return;
      case "OrPattern":
        for (const part of pattern.patterns) {
          this.visitPattern(part, declaration);
        }
        return;
    }
  }

  private visitJsxChild(
    child: JSXChild,
    declaration: string | undefined,
  ): void {
    switch (child.kind) {
      case "JSXText":
        return;
      case "JSXExpressionContainer":
        this.visitExpression(child.expression, declaration);
        return;
      case "JSXElement":
      case "JSXSelfClosingElement":
        this.visitExpression(child, declaration);
        return;
    }
  }

  private visitExpression(
    expr: Expression,
    declaration: string | undefined,
  ): void {
    switch (expr.kind) {
      case "NumberLiteral":
      case "RegexLiteral":
      case "Identifier":
      case "UpperIdentifier":
      case "Placeholder":
        return;
      case "BooleanLiteral":
        if (expr.rawExpr) {
          this.visitExpression(expr.rawExpr, declaration);
        }
        return;
      case "StringLiteral":
      case "TemplateLiteral":
        for (const part of expr.parts) {
          if (part.kind === "StringInterpolationPart") {
            this.visitExpression(part.expression, declaration);
          }
        }
        return;
      case "TaggedTemplateExpression":
        this.visitExpression(expr.tag, declaration);
        if (expr.typeArguments) {
          for (const typeArg of expr.typeArguments) {
            this.visitTypeNode(typeArg, declaration);
          }
        }
        this.visitExpression(expr.template, declaration);
        return;
      case "SpreadElement":
        this.visitExpression(expr.argument, declaration);
        return;
      case "TypedHole":
        this.addFinding(
          "typed-hole",
          expr.span,
          declaration,
          extractSpanSnippet(
            this.source,
            this.sourceLines,
            expr.span,
            expr.label ? `??? "${expr.label}"` : "???",
          ),
        );
        return;
      case "TsEscapeExpression":
        this.addFinding(
          "raw-ts",
          expr.span,
          declaration,
          extractSpanSnippet(
            this.source,
            this.sourceLines,
            expr.span,
            `ts { ${expr.code.trim()} }`,
          ),
        );
        return;
      case "JsExpression":
        this.addFinding(
          "js-interop",
          expr.span,
          declaration,
          extractSpanSnippet(
            this.source,
            this.sourceLines,
            expr.span,
            "js ...",
          ),
        );
        this.visitExpression(expr.expression, declaration);
        return;
      case "PipelineExpression":
        this.visitExpression(expr.left, declaration);
        if (expr.right.kind === "Identifier" && expr.right.name === "js") {
          const snippet =
            expr.span.start.line === expr.right.span.start.line
              ? extractSpanSnippet(
                  this.source,
                  this.sourceLines,
                  expr.span,
                  "|> js",
                )
              : extractLineSnippet(this.sourceLines, expr.right.span) ||
                "|> js";
          this.addFinding("js-interop", expr.right.span, declaration, snippet);
          return;
        }
        this.visitExpression(expr.right, declaration);
        return;
      case "BinaryExpression":
        this.visitExpression(expr.left, declaration);
        this.visitExpression(expr.right, declaration);
        return;
      case "UnaryExpression":
        this.visitExpression(expr.argument, declaration);
        return;
      case "CallExpression":
        this.visitExpression(expr.callee, declaration);
        for (const arg of expr.args) {
          this.visitExpression(arg, declaration);
        }
        return;
      case "ServiceLayerExpression":
        this.visitExpression(expr.service, declaration);
        this.visitExpression(expr.implementation, declaration);
        return;
      case "MemberExpression":
        this.visitExpression(expr.object, declaration);
        return;
      case "IndexExpression":
        this.visitExpression(expr.object, declaration);
        this.visitExpression(expr.index, declaration);
        return;
      case "RecordExpression":
        for (const entry of expr.entries) {
          if (entry.kind === "SpreadEntry") {
            this.visitExpression(entry.argument, declaration);
          } else if (
            entry.kind === "FieldEntry" ||
            entry.kind === "DotPathEntry"
          ) {
            this.visitExpression(entry.value, declaration);
          }
        }
        return;
      case "ArrayExpression":
        for (const elem of expr.elements) {
          this.visitExpression(elem, declaration);
        }
        return;
      case "FunctionExpression":
        if (expr.typeParams) {
          for (const tp of expr.typeParams) {
            if (tp.constraint) {
              this.visitTypeNode(tp.constraint, declaration);
            }
          }
        }
        for (const param of expr.params) {
          if (param.typeAnnotation) {
            this.visitTypeNode(param.typeAnnotation, declaration);
          }
          if (param.defaultValue) {
            this.visitExpression(param.defaultValue, declaration);
          }
        }
        if (expr.returnType) {
          this.visitTypeNode(expr.returnType, declaration);
        }
        this.visitFunctionBody(expr.body, declaration);
        return;
      case "MutBlockExpression":
        this.visitFunctionBody(expr.body, declaration);
        return;
      case "MatchExpression":
        if (expr.scrutinee) {
          this.visitExpression(expr.scrutinee, declaration);
        }
        for (const arm of expr.arms) {
          this.visitMatchArm(arm, declaration);
        }
        return;
      case "EffectBlockExpression":
        for (const stmt of expr.body) {
          this.visitEffectStatement(stmt, declaration);
        }
        this.visitExpression(expr.finalExpression, declaration);
        return;
      case "ParBlockExpression":
        if (expr.concurrency) {
          this.visitExpression(expr.concurrency, declaration);
        }
        for (const stmt of expr.body) {
          this.visitEffectStatement(stmt, declaration);
        }
        this.visitExpression(expr.finalExpression, declaration);
        return;
      case "JSXSelfClosingElement":
        if (expr.name.kind === "MemberExpression") {
          this.visitExpression(expr.name, declaration);
        }
        this.visitJsxAttributes(expr.attributes, declaration);
        return;
      case "JSXElement":
        if (expr.openingElement.name.kind === "MemberExpression") {
          this.visitExpression(expr.openingElement.name, declaration);
        }
        this.visitJsxAttributes(expr.openingElement.attributes, declaration);
        for (const child of expr.children) {
          this.visitJsxChild(child, declaration);
        }
        return;
    }
  }

  private visitJsxAttributes(
    attributes: JSXAttribute[],
    declaration: string | undefined,
  ): void {
    for (const attr of attributes) {
      if (attr.kind === "JSXSpreadAttribute") {
        this.visitExpression(attr.argument, declaration);
        continue;
      }
      if (attr.value) {
        if (attr.value.kind === "JSXExpressionContainer") {
          this.visitExpression(attr.value.expression, declaration);
        } else {
          this.visitExpression(attr.value, declaration);
        }
      }
    }
  }
}

/**
 * Audits a single FunkScript source string for AST-level escape hatches.
 */
export function auditEscapeHatches(
  source: string,
  filename: string = "<anonymous>",
  fullSource = false,
): EscapeAuditFileReport {
  const lexer = new Lexer(source, filename);
  const tokens = lexer.tokenize();
  const parser = new Parser(tokens, filename, source);
  const ast = parser.parse();

  const visitor = new EscapeAuditVisitor(source, filename, fullSource);
  visitor.visitProgram(ast);

  const findings = visitor.findings.sort(
    (a, b) => a.line - b.line || a.column - b.column,
  );
  const counts = emptyCounts();
  for (const finding of findings) {
    incrementCounts(counts, finding.kind);
  }

  return {
    file: filename,
    counts,
    findings,
  };
}

/**
 * Audits a map of virtual FunkScript files and aggregates counts into a report.
 */
export function auditEscapeHatchesVirtualFiles(
  virtualInputFiles: Record<string, string>,
): EscapeAuditReport {
  const counts = emptyCounts();
  const files: EscapeAuditFileReport[] = [];

  for (const [file, source] of Object.entries(virtualInputFiles)) {
    const fileReport = auditEscapeHatches(source, file);
    files.push(fileReport);
    mergeCounts(counts, fileReport.counts);
  }

  return {
    schemaVersion: 1,
    counts,
    files,
  };
}

/**
 * Reads and audits FunkScript files on disk as an Effect.
 */
export function auditEscapeHatchesFiles(
  files: string[],
): Effect.Effect<EscapeAuditReport, Error> {
  return Effect.gen(function* () {
    const virtualFiles: Record<string, string> = {};

    for (const filePath of files) {
      const fullPath = path.isAbsolute(filePath)
        ? filePath
        : path.resolve(process.cwd(), filePath);
      const content = yield* Effect.tryPromise({
        try: () => fs.readFile(fullPath, "utf-8"),
        catch: (err: unknown) =>
          new Error(
            `Failed to read file '${filePath}': ${err instanceof Error ? err.message : String(err)}`,
          ),
      });
      virtualFiles[filePath] = content;
    }

    return yield* Effect.try({
      try: () => auditEscapeHatchesVirtualFiles(virtualFiles),
      catch: (err: unknown) =>
        err instanceof Error ? err : new Error(String(err)),
    });
  });
}

/**
 * Formats an escape-hatch audit report as human-readable text or JSON.
 */
export function formatEscapeAudit(
  report: EscapeAuditReport,
  options?: { json?: boolean },
): string {
  if (options?.json) {
    return JSON.stringify(report, null, 2);
  }

  const lines: string[] = [];
  const allFindings = report.files.flatMap((f) => f.findings);

  if (allFindings.length === 0) {
    lines.push(
      `No escape hatches found across ${report.files.length} file(s).`,
    );
  } else {
    for (const finding of allFindings) {
      const declPart = finding.declaration ? ` (${finding.declaration})` : "";
      lines.push(
        `${finding.file}:${finding.line}:${finding.column} [${finding.kind}]${declPart}: ${finding.snippet}`,
      );
    }
    lines.push("");
    lines.push(
      `Summary: ${report.counts.total} escape hatch(es) across ${report.files.length} file(s) ` +
        `(raw-ts: ${report.counts.rawTs}, js-interop: ${report.counts.jsInterop}, ` +
        `wildcard-match: ${report.counts.wildcardMatch}, typed-hole: ${report.counts.typedHole})`,
    );
  }

  return lines.join("\n");
}
