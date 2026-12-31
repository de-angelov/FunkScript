import type {
  ASTNode,
  Expression,
  TypeNode,
  BindingTarget,
  NodeBase,
  Pattern,
  Program,
  Span,
} from "../ast/types.js";
import { bindingNames } from "../ast/bindings.js";
import { declarationFields } from "../ast/fields.js";

export function isPositionInSpan(
  posLine: number,
  posCol: number,
  span: Span,
): boolean {
  if (posLine < span.start.line || posLine > span.end.line) return false;
  if (posLine === span.start.line && posCol < span.start.column) return false;
  if (posLine === span.end.line && posCol > span.end.column) return false;
  return true;
}

export interface SymbolDefinition {
  name: string;
  declarationNode: NodeBase;
  identifierNode: NodeBase;
  kind: "function" | "variable" | "type" | "parameter" | "field" | "import";
}

export class Scope {
  private symbols: Map<string, SymbolDefinition> = new Map();

  constructor(public parent: Scope | null = null) {}

  public define(
    name: string,
    declarationNode: NodeBase,
    identifierNode: NodeBase,
    kind: SymbolDefinition["kind"],
  ): void {
    this.symbols.set(name, {
      name,
      declarationNode,
      identifierNode,
      kind,
    });
  }

  public lookup(name: string): SymbolDefinition | undefined {
    const found = this.symbols.get(name);
    if (found) return found;
    if (this.parent) return this.parent.lookup(name);
    return undefined;
  }
}

export function definePatternInScope(
  pat: Pattern | BindingTarget,
  scope: Scope,
  declNode: NodeBase,
  kind: "variable" | "function" = "variable",
): void {
  for (const id of bindingNames(pat)) scope.define(id.name, declNode, id, kind);
}

export function moduleScope(program: Program): Scope {
  const scope = new Scope();
  for (const topDecl of program.body) {
    const decl =
      topDecl.kind === "ExportDeclaration" ? topDecl.declaration : topDecl;
    const declNode = topDecl;

    switch (decl.kind) {
      case "BindingDeclaration": {
        const kind =
          decl.init.kind === "FunctionExpression" ? "function" : "variable";
        definePatternInScope(decl.id, scope, declNode, kind);
        break;
      }
      case "SchemaDeclaration": {
        scope.define(decl.id.name, declNode, decl.id, "type");
        if (decl.body.kind === "TaggedUnionSchema") {
          for (const variant of decl.body.variants) {
            scope.define(variant.name.name, variant, variant.name, "type");
          }
        }
        break;
      }
      case "ErrorDeclaration": {
        scope.define(decl.id.name, declNode, decl.id, "type");
        break;
      }
      case "ServiceDeclaration": {
        scope.define(decl.id.name, declNode, decl.id, "type");
        break;
      }
      case "ImportDeclaration": {
        for (const binding of [decl.defaultBinding, decl.namespaceBinding]) {
          if (binding) scope.define(binding.name, decl, binding, "import");
        }
        for (const spec of decl.specifiers) {
          const idNode = spec.local ?? spec.imported;
          scope.define(idNode.name, spec, idNode, "import");
        }
        break;
      }
    }
  }
  return scope;
}

function annotation(node: NodeBase | undefined): TypeNode | undefined {
  const decl = node as ASTNode | undefined;
  if (!decl) return;
  if (decl.kind === "ExportDeclaration") return annotation(decl.declaration);
  return "typeAnnotation" in decl ? decl.typeAnnotation : undefined;
}

/** Resolve qualified fields by owner. An untyped reference must be unambiguous. */
export class MemberIndex {
  private readonly owners = new Map<
    string,
    Map<string, SymbolDefinition | undefined>
  >();
  private readonly unique = new Map<string, SymbolDefinition | undefined>();
  private readonly aliases = new Map<string, TypeNode>();

  constructor(program: Program) {
    for (const item of program.body) {
      const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
      if (
        decl.kind !== "SchemaDeclaration" &&
        decl.kind !== "ErrorDeclaration" &&
        decl.kind !== "ServiceDeclaration"
      )
        continue;
      const body = decl.kind === "SchemaDeclaration" ? decl.body : decl;
      if (body.kind === "TypeSignatureSchema") {
        this.aliases.set(decl.id.name, body.signature);
        continue;
      }
      const fields =
        body.kind === "TaggedUnionSchema"
          ? body.variants.flatMap((v) => v.fields)
          : body.kind === "RecordSchema" ||
              body.kind === "ErrorDeclaration" ||
              body.kind === "ServiceDeclaration"
            ? (declarationFields(body) ?? [])
            : [];
      const members = new Map<string, SymbolDefinition | undefined>();
      this.owners.set(decl.id.name, members);
      for (const field of fields) {
        const name = field.name.name;
        const symbol: SymbolDefinition = {
          name,
          declarationNode: field,
          identifierNode: field.name,
          kind: "field",
        };
        members.set(name, members.has(name) ? undefined : symbol);
        this.unique.set(name, this.unique.has(name) ? undefined : symbol);
      }
    }
  }

  private ownerType(expr: Expression, scope: Scope): TypeNode | undefined {
    if (expr.kind === "Identifier" || expr.kind === "UpperIdentifier")
      return annotation(scope.lookup(expr.name)?.declarationNode);
    if (expr.kind === "MemberExpression")
      return annotation(
        this.lookup(expr.property.name, expr.object, scope)?.declarationNode,
      );
    return undefined;
  }

  lookup(
    name: string,
    receiver?: Expression,
    scope?: Scope,
  ): SymbolDefinition | undefined {
    let type = receiver && scope && this.ownerType(receiver, scope);
    if (!type) return this.unique.get(name);
    const visited = new Set<TypeNode>();
    while (type && !visited.has(type)) {
      visited.add(type);
      if (type.kind === "ParenthesizedTypeNode") type = type.typeNode;
      else if (type.kind === "TypeReferenceNode") {
        const owner = type.name.name;
        if (this.owners.has(owner)) return this.owners.get(owner)?.get(name);
        type = this.aliases.get(owner);
      } else if (type.kind === "RecordTypeNode") {
        const field = type.fields.find((f) => f.name.name === name);
        return (
          field && {
            name,
            declarationNode: field,
            identifierNode: field.name,
            kind: "field",
          }
        );
      } else break;
    }
    return undefined;
  }
}
