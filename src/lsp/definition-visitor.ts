import {
  Scope,
  definePatternInScope,
  moduleScope,
  MemberIndex,
} from "./definition-scope.js";
import type {
  Statement,
  EffectStatement,
  BlockStatement,
  Expression,
  FunctionBody,
  JSXAttribute,
  JSXTagName,
  NodeBase,
  Pattern,
  Program,
  Span,
  TopLevelDeclaration,
  TypeNode,
} from "../ast/types.js";
import { declarationFields } from "../ast/fields.js";
export function isPositionInSpan(
  posLine: number,
  posCol: number,
  span: Span,
): boolean {
  if (posLine < span.start.line || posLine > span.end.line) {
    return false;
  }
  if (posLine === span.start.line && posCol < span.start.column) {
    return false;
  }
  if (posLine === span.end.line && posCol > span.end.column) {
    return false;
  }
  return true;
}

export interface DefinitionMatch {
  originNode: NodeBase;
  declarationNode: NodeBase;
  targetIdentifierNode: NodeBase;
}

export class DefinitionFinder {
  private found: DefinitionMatch | null = null;
  private members!: MemberIndex;

  constructor(
    private posLine: number,
    private posCol: number,
  ) {}

  public find(program: Program): DefinitionMatch | null {
    this.found = null;
    this.members = new MemberIndex(program);
    const rootScope = moduleScope(program);

    for (const decl of program.body) {
      this.visitTopLevelDeclaration(decl, rootScope);
      if (this.found) return this.found;
    }

    return this.found;
  }

  private isCursorIn(node: NodeBase): boolean {
    return isPositionInSpan(this.posLine, this.posCol, node.span);
  }

  private visitTopLevelDeclaration(
    topDecl: TopLevelDeclaration,
    scope: Scope,
  ): void {
    if (this.found) return;

    if (topDecl.kind === "ExportDeclaration") {
      this.visitDeclaration(topDecl.declaration, scope, topDecl);
    } else {
      this.visitDeclaration(topDecl, scope, topDecl);
    }
  }

  private visitDeclaration(
    decl: TopLevelDeclaration,
    scope: Scope,
    outerNode: NodeBase,
  ): void {
    if (this.found) return;

    switch (decl.kind) {
      case "BindingDeclaration": {
        if (this.isCursorIn(decl.id)) {
          this.found = {
            originNode: decl.id,
            declarationNode: outerNode,
            targetIdentifierNode: decl.id,
          };
          return;
        }
        if (decl.typeAnnotation) {
          this.visitTypeNode(decl.typeAnnotation, scope);
        }
        this.visitExpression(decl.init, scope);
        break;
      }

      case "SchemaDeclaration": {
        if (this.isCursorIn(decl.id)) {
          this.found = {
            originNode: decl.id,
            declarationNode: outerNode,
            targetIdentifierNode: decl.id,
          };
          return;
        }

        const schemaScope = new Scope(scope);
        if (decl.typeParams) {
          for (const tp of decl.typeParams) {
            if (this.isCursorIn(tp.name)) {
              this.found = {
                originNode: tp.name,
                declarationNode: tp,
                targetIdentifierNode: tp.name,
              };
              return;
            }
            if (tp.constraint) this.visitTypeNode(tp.constraint, schemaScope);
            schemaScope.define(tp.name.name, tp, tp.name, "type");
          }
        }

        if (decl.body.kind === "RecordSchema") {
          for (const field of decl.body.fields) {
            if (this.isCursorIn(field.name)) {
              this.found = {
                originNode: field.name,
                declarationNode: field,
                targetIdentifierNode: field.name,
              };
              return;
            }
            this.visitTypeNode(field.typeAnnotation, schemaScope);
            if (field.defaultValue) {
              this.visitExpression(field.defaultValue, schemaScope);
            }
          }
        } else if (decl.body.kind === "TaggedUnionSchema") {
          for (const variant of decl.body.variants) {
            if (this.isCursorIn(variant.name)) {
              this.found = {
                originNode: variant.name,
                declarationNode: variant,
                targetIdentifierNode: variant.name,
              };
              return;
            }
            for (const field of variant.fields) {
              if (this.isCursorIn(field.name)) {
                this.found = {
                  originNode: field.name,
                  declarationNode: field,
                  targetIdentifierNode: field.name,
                };
                return;
              }
              this.visitTypeNode(field.typeAnnotation, schemaScope);
            }
          }
        } else if (decl.body.kind === "RefinementSchema") {
          this.visitTypeNode(decl.body.baseType, schemaScope);
          this.visitExpression(decl.body.refinement, schemaScope);
        } else if (decl.body.kind === "TypeSignatureSchema") {
          this.visitTypeNode(decl.body.signature, schemaScope);
        } else if (decl.body.kind === "ImportedTsSchema") {
          this.visitTypeNode(decl.body.typeNode, schemaScope);
        }
        break;
      }

      case "ErrorDeclaration":
      case "ServiceDeclaration": {
        if (this.isCursorIn(decl.id)) {
          this.found = {
            originNode: decl.id,
            declarationNode: outerNode,
            targetIdentifierNode: decl.id,
          };
          return;
        }
        if (decl.kind === "ErrorDeclaration" && decl.payload)
          this.visitTypeNode(decl.payload, scope);
        for (const field of declarationFields(decl) ?? []) {
          if (this.isCursorIn(field.name)) {
            this.found = {
              originNode: field.name,
              declarationNode: field,
              targetIdentifierNode: field.name,
            };
            return;
          }
          this.visitTypeNode(field.typeAnnotation, scope);
        }
        break;
      }

      case "ExportDefaultDeclaration": {
        this.visitExpression(decl.expression, scope);
        break;
      }

      case "ExportFromDeclaration": {
        for (const spec of decl.specifiers) {
          if (this.isCursorIn(spec.imported)) {
            this.found = {
              originNode: spec.imported,
              declarationNode: spec,
              targetIdentifierNode: spec.imported,
            };
            return;
          }
          if (this.isCursorIn(spec.local)) {
            this.found = {
              originNode: spec.local,
              declarationNode: spec,
              targetIdentifierNode: spec.local,
            };
            return;
          }
        }
        break;
      }

      case "ImportDeclaration": {
        for (const binding of [decl.defaultBinding, decl.namespaceBinding]) {
          if (binding && this.isCursorIn(binding)) {
            this.found = {
              originNode: binding,
              declarationNode: decl,
              targetIdentifierNode: binding,
            };
            return;
          }
        }
        for (const spec of decl.specifiers) {
          if (this.isCursorIn(spec.imported)) {
            this.found = {
              originNode: spec.imported,
              declarationNode: spec,
              targetIdentifierNode: spec.imported,
            };
            return;
          }
          if (spec.local && this.isCursorIn(spec.local)) {
            this.found = {
              originNode: spec.local,
              declarationNode: spec,
              targetIdentifierNode: spec.local,
            };
            return;
          }
        }
        break;
      }
    }
  }

  private visitExpression(expr: Expression, scope: Scope): void {
    if (this.found) return;

    switch (expr.kind) {
      case "Identifier":
      case "UpperIdentifier": {
        if (this.isCursorIn(expr)) {
          const sym = scope.lookup(expr.name);
          if (sym) {
            this.found = {
              originNode: expr,
              declarationNode: sym.declarationNode,
              targetIdentifierNode: sym.identifierNode,
            };
          }
        }
        break;
      }

      case "PipelineExpression":
      case "BinaryExpression": {
        this.visitExpression(expr.left, scope);
        this.visitExpression(expr.right, scope);
        break;
      }

      case "UnaryExpression": {
        this.visitExpression(expr.argument, scope);
        break;
      }

      case "CallExpression": {
        this.visitExpression(expr.callee, scope);
        for (const arg of expr.args) {
          this.visitExpression(arg, scope);
        }
        break;
      }

      case "ServiceLayerExpression": {
        this.visitExpression(expr.service, scope);
        this.visitExpression(expr.implementation, scope);
        break;
      }

      case "MemberExpression": {
        this.visitExpression(expr.object, scope);
        if (this.isCursorIn(expr.property)) {
          const mem = this.members.lookup(
            expr.property.name,
            expr.object,
            scope,
          );
          if (mem) {
            this.found = {
              originNode: expr.property,
              declarationNode: mem.declarationNode,
              targetIdentifierNode: mem.identifierNode,
            };
            return;
          }
          const sym = scope.lookup(expr.property.name);
          if (sym) {
            this.found = {
              originNode: expr.property,
              declarationNode: sym.declarationNode,
              targetIdentifierNode: sym.identifierNode,
            };
            return;
          }
        }
        break;
      }

      case "IndexExpression": {
        this.visitExpression(expr.object, scope);
        this.visitExpression(expr.index, scope);
        break;
      }

      case "RecordExpression": {
        for (const entry of expr.entries) {
          switch (entry.kind) {
            case "SpreadEntry":
              this.visitExpression(entry.argument, scope);
              break;
            case "FieldEntry":
              if (this.isCursorIn(entry.key)) {
                const mem = this.members.lookup(entry.key.name);
                if (mem) {
                  this.found = {
                    originNode: entry.key,
                    declarationNode: mem.declarationNode,
                    targetIdentifierNode: mem.identifierNode,
                  };
                  return;
                }
              }
              this.visitExpression(entry.value, scope);
              break;
            case "DotPathEntry":
              this.visitMemberPath(entry.path);
              this.visitExpression(entry.value, scope);
              break;
            case "ShorthandEntry": {
              if (this.isCursorIn(entry.key)) {
                const sym = scope.lookup(entry.key.name);
                if (sym) {
                  this.found = {
                    originNode: entry.key,
                    declarationNode: sym.declarationNode,
                    targetIdentifierNode: sym.identifierNode,
                  };
                  return;
                }
              }
              break;
            }
          }
        }
        break;
      }

      case "ArrayExpression": {
        for (const elem of expr.elements) {
          this.visitExpression(elem, scope);
        }
        break;
      }

      case "SpreadElement": {
        this.visitExpression(expr.argument, scope);
        break;
      }

      case "FunctionExpression": {
        const fnScope = new Scope(scope);
        if (expr.typeParams) {
          for (const tp of expr.typeParams) {
            if (this.isCursorIn(tp.name)) {
              this.found = {
                originNode: tp.name,
                declarationNode: tp,
                targetIdentifierNode: tp.name,
              };
              return;
            }
            if (tp.constraint) this.visitTypeNode(tp.constraint, fnScope);
            fnScope.define(tp.name.name, tp, tp.name, "type");
          }
        }

        for (const param of expr.params) {
          if (
            param.name.kind === "Identifier" ||
            param.name.kind === "UpperIdentifier"
          ) {
            if (this.isCursorIn(param.name)) {
              this.found = {
                originNode: param.name,
                declarationNode: param,
                targetIdentifierNode: param.name,
              };
              return;
            }
            fnScope.define(param.name.name, param, param.name, "parameter");
          } else {
            definePatternInScope(param.name, fnScope, param, "variable");
            this.collectAndVisitPattern(param.name, fnScope);
          }
          if (param.typeAnnotation) {
            this.visitTypeNode(param.typeAnnotation, fnScope);
          }
        }

        if (expr.returnType) {
          this.visitTypeNode(expr.returnType, fnScope);
        }

        this.visitFunctionBody(expr.body, fnScope);
        break;
      }

      case "MutBlockExpression": {
        const mutScope = new Scope(scope);
        if (this.isCursorIn(expr.draftParam)) {
          this.found = {
            originNode: expr.draftParam,
            declarationNode: expr.draftParam,
            targetIdentifierNode: expr.draftParam,
          };
          return;
        }
        mutScope.define(
          expr.draftParam.name,
          expr.draftParam,
          expr.draftParam,
          "parameter",
        );
        this.visitFunctionBody(expr.body, mutScope);
        break;
      }

      case "MatchExpression": {
        if (expr.scrutinee) {
          this.visitExpression(expr.scrutinee, scope);
        }
        for (const arm of expr.arms) {
          const armScope = new Scope(scope);
          this.collectAndVisitPattern(arm.pattern, armScope);
          if (this.found) return;
          if (arm.guard) {
            this.visitExpression(arm.guard, armScope);
          }
          this.visitFunctionBody(arm.body, armScope);
          if (this.found) return;
        }
        break;
      }

      case "JsExpression":
        this.visitExpression(expr.expression, scope);
        break;
      case "ParBlockExpression":
      case "EffectBlockExpression": {
        if (expr.kind === "ParBlockExpression" && expr.concurrency)
          this.visitExpression(expr.concurrency, scope);
        this.visitStatements(expr.body, expr.finalExpression, scope);
        break;
      }

      case "JSXElement": {
        this.visitJsxTagName(expr.openingElement.name, scope);
        if (this.found) return;
        this.visitJsxAttributes(expr.openingElement.attributes, scope);
        if (this.found) return;
        for (const child of expr.children) {
          if (
            child.kind === "JSXElement" ||
            child.kind === "JSXSelfClosingElement"
          ) {
            this.visitExpression(child, scope);
          } else if (child.kind === "JSXExpressionContainer") {
            this.visitExpression(child.expression, scope);
          }
          if (this.found) return;
        }
        if (expr.closingElement) {
          this.visitJsxTagName(expr.closingElement.name, scope);
        }
        break;
      }

      case "JSXSelfClosingElement": {
        this.visitJsxTagName(expr.name, scope);
        if (this.found) return;
        this.visitJsxAttributes(expr.attributes, scope);
        break;
      }

      case "StringLiteral": {
        for (const part of expr.parts) {
          if (part.kind === "StringInterpolationPart") {
            this.visitExpression(part.expression, scope);
          }
        }
        break;
      }

      case "TemplateLiteral": {
        for (const part of expr.parts) {
          if (part.kind === "StringInterpolationPart") {
            this.visitExpression(part.expression, scope);
          }
        }
        break;
      }

      case "TaggedTemplateExpression": {
        this.visitExpression(expr.tag, scope);
        for (const part of expr.template.parts) {
          if (part.kind === "StringInterpolationPart") {
            this.visitExpression(part.expression, scope);
          }
        }
        break;
      }

      default:
        break;
    }
  }

  private visitJsxTagName(tagName: JSXTagName, scope: Scope): void {
    if (this.found) return;
    if (tagName.kind === "MemberExpression") {
      this.visitExpression(tagName, scope);
      return;
    }
    if (this.isCursorIn(tagName)) {
      const sym = scope.lookup(tagName.name);
      if (sym) {
        this.found = {
          originNode: tagName,
          declarationNode: sym.declarationNode,
          targetIdentifierNode: sym.identifierNode,
        };
      }
    }
  }

  private visitJsxAttributes(attributes: JSXAttribute[], scope: Scope): void {
    for (const attr of attributes) {
      if (this.found) return;
      if (attr.kind === "JSXSpreadAttribute") {
        this.visitExpression(attr.argument, scope);
        continue;
      }
      if (!attr.value) continue;
      if (attr.value.kind === "JSXExpressionContainer") {
        this.visitExpression(attr.value.expression, scope);
      } else if (
        attr.value.kind === "Identifier" ||
        attr.value.kind === "UpperIdentifier"
      ) {
        this.visitExpression(attr.value, scope);
      }
    }
  }

  private visitFunctionBody(body: FunctionBody, scope: Scope): void {
    if (this.found) return;
    if (body.kind === "BlockStatement") {
      this.visitBlockStatement(body, scope);
    } else {
      this.visitExpression(body, scope);
    }
  }

  private visitBlockStatement(block: BlockStatement, scope: Scope): void {
    this.visitStatements(block.statements, block.finalExpression, scope);
  }

  private visitStatements(
    statements: readonly (Statement | EffectStatement)[],
    final: Expression | undefined,
    parent: Scope,
  ): void {
    if (this.found) return;
    const scope = new Scope(parent);
    for (const stmt of statements) {
      this.visitStatement(stmt, scope);
      if (this.found) return;
    }
    if (final) this.visitExpression(final, scope);
  }

  private visitStatement(
    stmt: Statement | EffectStatement,
    scope: Scope,
  ): void {
    switch (stmt.kind) {
      case "EffectBindStatement":
      case "BindingDeclaration":
        if (stmt.kind === "BindingDeclaration" && stmt.typeAnnotation)
          this.visitTypeNode(stmt.typeAnnotation, scope);
        this.visitExpression(
          stmt.kind === "BindingDeclaration" ? stmt.init : stmt.effect,
          scope,
        );
        if (this.isCursorIn(stmt.id)) {
          this.found = {
            originNode: stmt.id,
            declarationNode: stmt,
            targetIdentifierNode: stmt.id,
          };
          return;
        }
        definePatternInScope(stmt.id, scope, stmt);
        break;
      case "AssignmentStatement":
        if (stmt.target.kind === "DotPathExpression")
          this.visitMemberPath(stmt.target.path);
        else this.visitExpression(stmt.target, scope);
        this.visitExpression(stmt.value, scope);
        break;
      case "WhenStatement":
        this.visitExpression(stmt.condition, scope);
        if (stmt.consequent.kind === "BlockStatement")
          this.visitBlockStatement(stmt.consequent, scope);
        else this.visitExpression(stmt.consequent, scope);
        break;
      case "ExpressionStatement":
        this.visitExpression(stmt.expression, scope);
        break;
      case "ReturnStatement":
        this.visitExpression(stmt.argument, scope);
        break;
      case "EffectDiscardStatement":
        this.visitExpression(stmt.effect, scope);
        break;
      case "EffectControlFlowStatement":
        this.visitExpression(stmt.statement, scope);
        break;
    }
  }

  private visitMemberPath(
    path: readonly (NodeBase & { name: string })[],
  ): void {
    for (const part of path) {
      if (!this.isCursorIn(part)) continue;
      const member = this.members.lookup(part.name);
      if (member) {
        this.found = {
          originNode: part,
          declarationNode: member.declarationNode,
          targetIdentifierNode: member.identifierNode,
        };
        return;
      }
    }
  }

  private collectAndVisitPattern(pattern: Pattern, scope: Scope): void {
    if (this.found) return;

    switch (pattern.kind) {
      case "VariablePattern": {
        if (this.isCursorIn(pattern.name)) {
          this.found = {
            originNode: pattern.name,
            declarationNode: pattern,
            targetIdentifierNode: pattern.name,
          };
          return;
        }
        scope.define(pattern.name.name, pattern, pattern.name, "variable");
        break;
      }
      case "ConstructorPattern": {
        if (this.isCursorIn(pattern.constructorName)) {
          const sym = scope.lookup(pattern.constructorName.name);
          if (sym) {
            this.found = {
              originNode: pattern.constructorName,
              declarationNode: sym.declarationNode,
              targetIdentifierNode: sym.identifierNode,
            };
            return;
          }
        }
        for (const arg of pattern.args) {
          this.collectAndVisitPattern(arg, scope);
        }
        break;
      }
      case "RecordPattern": {
        for (const field of pattern.fields) {
          if (field.pattern) {
            this.collectAndVisitPattern(field.pattern, scope);
          } else {
            if (this.isCursorIn(field.key)) {
              this.found = {
                originNode: field.key,
                declarationNode: field,
                targetIdentifierNode: field.key,
              };
              return;
            }
            scope.define(field.key.name, field, field.key, "variable");
          }
        }
        break;
      }
      case "ArrayPattern": {
        for (const elem of pattern.elements) {
          this.collectAndVisitPattern(elem, scope);
        }
        break;
      }
      case "OrPattern": {
        for (const sub of pattern.patterns) {
          this.collectAndVisitPattern(sub, scope);
        }
        break;
      }
      default:
        break;
    }
  }

  private visitTypeNode(typeNode: TypeNode, scope: Scope): void {
    if (this.found) return;

    switch (typeNode.kind) {
      case "TypeQueryNode":
        this.visitExpression(typeNode.expr, scope);
        break;
      case "ParenthesizedTypeNode":
        this.visitTypeNode(typeNode.typeNode, scope);
        break;
      case "IndexedAccessTypeNode":
        this.visitTypeNode(typeNode.objectType, scope);
        this.visitTypeNode(typeNode.indexType, scope);
        break;
      case "QualifiedTypeReferenceNode": {
        const root = typeNode.parts[0];
        if (this.isCursorIn(root)) {
          const sym = scope.lookup(root.name);
          if (sym) {
            this.found = {
              originNode: root,
              declarationNode: sym.declarationNode,
              targetIdentifierNode: sym.identifierNode,
            };
            return;
          }
        }
        for (const arg of typeNode.typeArgs ?? [])
          this.visitTypeNode(arg, scope);
        break;
      }
      case "TypeReferenceNode": {
        if (this.isCursorIn(typeNode.name)) {
          const sym = scope.lookup(typeNode.name.name);
          if (sym) {
            this.found = {
              originNode: typeNode.name,
              declarationNode: sym.declarationNode,
              targetIdentifierNode: sym.identifierNode,
            };
            return;
          }
        }
        if (typeNode.typeArgs) {
          for (const arg of typeNode.typeArgs) {
            this.visitTypeNode(arg, scope);
          }
        }
        break;
      }

      case "FunctionTypeNode": {
        const fnTypeScope = new Scope(scope);
        if (typeNode.typeParams) {
          for (const tp of typeNode.typeParams) {
            if (this.isCursorIn(tp.name)) {
              this.found = {
                originNode: tp.name,
                declarationNode: tp,
                targetIdentifierNode: tp.name,
              };
              return;
            }
            if (tp.constraint) this.visitTypeNode(tp.constraint, fnTypeScope);
            fnTypeScope.define(tp.name.name, tp, tp.name, "type");
          }
        }
        for (const param of typeNode.params) {
          if (param.typeAnnotation) {
            this.visitTypeNode(param.typeAnnotation, fnTypeScope);
          }
        }
        this.visitTypeNode(typeNode.returnType, fnTypeScope);
        break;
      }

      case "EffectTypeNode": {
        this.visitTypeNode(typeNode.success, scope);
        if (typeNode.error) {
          this.visitTypeNode(typeNode.error, scope);
        }
        if (typeNode.requirements) {
          this.visitTypeNode(typeNode.requirements, scope);
        }
        break;
      }

      case "RecordTypeNode": {
        for (const field of typeNode.fields) {
          this.visitTypeNode(field.typeAnnotation, scope);
        }
        break;
      }

      case "ArrayTypeNode": {
        this.visitTypeNode(typeNode.elementType, scope);
        break;
      }

      case "UnionTypeNode":
      case "IntersectionTypeNode": {
        for (const t of typeNode.types) {
          this.visitTypeNode(t, scope);
        }
        break;
      }
    }
  }
}
