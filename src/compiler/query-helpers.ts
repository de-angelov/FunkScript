import * as ts from "typescript71/ast";
import {
  TypeFlags,
  TypeFormatFlags,
  type Checker,
  type Type,
} from "typescript71/sync";
import type {
  BindingTarget,
  Pattern,
  Program,
  Span,
  StringLiteral,
} from "../ast/types.js";
import type { EffectChannelInfo, TopLevelDeclEntry } from "./query-types.js";

export function toVirtualTsPath(fullFunPath: string): string {
  const ext = fullFunPath.endsWith(".funx") ? ".tsx" : ".ts";
  return `${fullFunPath}${ext}`;
}

export function cleanTypeString(typeText: string): string {
  return typeText.replace(/\b([A-Z][A-Za-z0-9_]*)\$Class\b/g, "$1");
}

export function formatType(
  checker: Checker,
  type: Type,
  enclosingNode?: ts.Node,
): string {
  return cleanTypeString(
    checker.typeToString(type, enclosingNode, TypeFormatFlags.NoTruncation),
  );
}

function extractStringLiteralValue(lit: StringLiteral): string {
  const fromParts = lit.parts
    .map((p) => (p.kind === "StringRawPart" ? p.value : ""))
    .join("");
  if (fromParts.length > 0) return fromParts;
  if (
    (lit.raw.startsWith('"') && lit.raw.endsWith('"')) ||
    (lit.raw.startsWith("'") && lit.raw.endsWith("'"))
  ) {
    return lit.raw.slice(1, -1);
  }
  return lit.raw;
}

export function collectImports(ast: Program): string[] {
  const imports: string[] = [];
  for (const item of ast.body) {
    if (item.kind === "ImportDeclaration") {
      imports.push(extractStringLiteralValue(item.source));
    }
  }
  return imports;
}

export function collectTopLevelDeclarations(ast: Program): TopLevelDeclEntry[] {
  const entries: TopLevelDeclEntry[] = [];
  for (const item of ast.body) {
    if (item.kind === "ExportDeclaration") {
      entries.push({ exported: true, decl: item.declaration });
    } else if (
      item.kind === "SchemaDeclaration" ||
      item.kind === "ErrorDeclaration" ||
      item.kind === "ServiceDeclaration" ||
      item.kind === "BindingDeclaration"
    ) {
      entries.push({ exported: false, decl: item });
    }
  }
  return entries;
}

export function collectBindingTargetLocations(
  target: BindingTarget | Pattern,
): Array<{ name: string; span: Span }> {
  switch (target.kind) {
    case "Identifier":
    case "UpperIdentifier":
      return [{ name: target.name, span: target.span }];
    case "VariablePattern":
      return [{ name: target.name.name, span: target.name.span }];
    case "RestPattern":
      return collectBindingTargetLocations(target.argument);
    case "RecordPattern":
      return target.fields.flatMap((field) =>
        field.pattern
          ? collectBindingTargetLocations(field.pattern)
          : [{ name: field.key.name, span: field.key.span }],
      );
    case "ArrayPattern":
      return target.elements.flatMap((elem) =>
        collectBindingTargetLocations(elem),
      );
    case "OrPattern":
      return target.patterns.flatMap((part) =>
        collectBindingTargetLocations(part),
      );
    case "WildcardPattern":
    case "LiteralPattern":
    case "ConstructorPattern":
      return [];
  }
}

export function getEffectTypeArguments(
  type: Type,
  checker: Checker,
): readonly Type[] | undefined {
  if (!type.isTypeReference()) return undefined;
  const symbol = type.getSymbol() ?? type.getAliasSymbol();
  if (symbol?.name !== "Effect") return undefined;
  const args = checker.getTypeArguments(type);
  if (args.length !== 3) return undefined;
  if (
    symbol.declarations.length === 0 ||
    symbol.declarations.some(({ path: file }) => file.includes("effect")) ||
    checker.getPropertyOfType(type, "pipe")
  ) {
    return args;
  }
  return undefined;
}

function collectUnionMembers(
  type: Type,
  checker: Checker,
  enclosingNode?: ts.Node,
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();

  const visit = (t: Type): void => {
    if ((t.flags & TypeFlags.Never) !== 0) {
      return;
    }
    if (t.isUnionType()) {
      const members = t.getTypes().map((member) => ({
        member,
        declaration: (member.getSymbol() ?? member.getAliasSymbol())
          ?.declarations[0],
      }));
      const file = members[0]?.declaration?.path;
      // Preserve source declaration order for services declared in the same file.
      if (
        file &&
        members.every(({ declaration }) => declaration?.path === file)
      ) {
        const ordered = members.map(({ member, declaration }) => ({
          member,
          offset: declaration?.resolve()?.pos ?? 0,
        }));
        ordered.sort((left, right) => left.offset - right.offset);
        for (const { member } of ordered) visit(member);
      } else {
        for (const { member } of members) visit(member);
      }
      return;
    }
    const formatted = formatType(checker, t, enclosingNode);
    if (formatted === "never" || seen.has(formatted)) {
      return;
    }
    seen.add(formatted);
    out.push(formatted);
  };

  visit(type);
  return out;
}

export function decomposeEffectType(
  type: Type,
  checker: Checker,
  enclosingNode?: ts.Node,
): EffectChannelInfo | undefined {
  let args = getEffectTypeArguments(type, checker);
  if (!args) {
    const [call] = type.getCallSignatures();
    if (call && type.getConstructSignatures().length === 0) {
      args = getEffectTypeArguments(call.getReturnType(), checker);
    }
  }
  if (!args) return undefined;

  const [success, error, requirements] = args;
  return {
    success: formatType(checker, success, enclosingNode),
    error: formatType(checker, error, enclosingNode),
    requirements: collectUnionMembers(requirements, checker, enclosingNode),
  };
}

function collectBindingNamesFromTsNode(
  nameNode: ts.BindingName,
  variables: Map<string, ts.Identifier>,
): void {
  if (ts.isIdentifier(nameNode)) {
    variables.set(nameNode.text, nameNode);
    return;
  }
  for (const element of nameNode.elements) {
    if (ts.isBindingElement(element) && element.name) {
      collectBindingNamesFromTsNode(element.name, variables);
    }
  }
}

export function findTopLevelDeclarationsInTs(sourceFile: ts.SourceFile): {
  variables: Map<string, ts.Identifier>;
  typeAliases: Map<string, ts.TypeAliasDeclaration>;
  classes: Map<string, ts.ClassDeclaration>;
} {
  const variables = new Map<string, ts.Identifier>();
  const typeAliases = new Map<string, ts.TypeAliasDeclaration>();
  const classes = new Map<string, ts.ClassDeclaration>();

  for (const stmt of sourceFile.statements) {
    if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        collectBindingNamesFromTsNode(decl.name, variables);
      }
    } else if (ts.isTypeAliasDeclaration(stmt)) {
      typeAliases.set(stmt.name.text, stmt);
    } else if (ts.isClassDeclaration(stmt) && stmt.name) {
      classes.set(stmt.name.text, stmt);
    }
  }

  return { variables, typeAliases, classes };
}
