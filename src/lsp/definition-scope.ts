import type {
  BindingTarget,
  NodeBase,
  Pattern,
  Program,
} from "../ast/types.js";
import { bindingNames } from "../ast/bindings.js";
import { declarationFields } from "../ast/fields.js";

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

/** Record fields and variant members occupy a separate namespace. */
export function memberScope(program: Program): Scope {
  const members = new Scope();
  for (const item of program.body) {
    const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
    if (
      decl.kind === "SchemaDeclaration" &&
      decl.body.kind === "TaggedUnionSchema"
    ) {
      for (const variant of decl.body.variants) {
        for (const field of variant.fields)
          members.define(field.name.name, field, field.name, "field");
      }
      continue;
    }
    const body = decl.kind === "SchemaDeclaration" ? decl.body : decl;
    if (
      body.kind === "RecordSchema" ||
      body.kind === "ErrorDeclaration" ||
      body.kind === "ServiceDeclaration"
    ) {
      for (const field of declarationFields(body) ?? [])
        members.define(field.name.name, field, field.name, "field");
    }
  }
  return members;
}
