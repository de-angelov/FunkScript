import type { ASTNode, Program, Span } from "../../ast/types.js";
import { walkAst } from "../../ast/walk.js";
import { bindingNames, type BindingName } from "../../ast/bindings.js";

export interface ShadowingFinding {
  name: string;
  span: Span;
  outerSpan: Span;
}

export const SHADOWING_ACTION =
  "Rename the inner binding or set rules.banShadowing to false in funkscript.config.fun.";

export function shadowingMessage(name: string): string {
  return `Binding '${name}' shadows an outer binding. ${SHADOWING_ACTION}`;
}

interface Scope {
  parent?: Scope;
  bindings: Map<string, BindingName>;
}

function lookupOuter(scope: Scope, name: string): BindingName | undefined {
  for (let current = scope.parent; current; current = current.parent) {
    const binding = current.bindings.get(name);
    if (binding) return binding;
  }
}

function declare(
  scope: Scope,
  names: readonly BindingName[],
  findings: ShadowingFinding[],
  report: boolean,
): void {
  const seen = new Set<string>();
  for (const binding of names) {
    const name = binding.name;
    if (seen.has(name)) continue;
    seen.add(name);
    if (!name || name.startsWith("_")) continue;
    const outer = lookupOuter(scope, name);
    if (outer && report)
      findings.push({ name, span: binding.span, outerSpan: outer.span });
    scope.bindings.set(name, binding);
  }
}

/** Find inner value bindings that reuse a name from an enclosing scope. */
export function findShadowing(program: Program): ShadowingFinding[] {
  const root: Scope = { bindings: new Map() };
  for (const topLevel of program.body) {
    const node =
      topLevel.kind === "ExportDeclaration" ? topLevel.declaration : topLevel;
    if (node.kind === "BindingDeclaration")
      declare(root, bindingNames(node.id), [], false);
    else if (node.kind === "ImportDeclaration") {
      const names: BindingName[] = [];
      if (node.defaultBinding) names.push(node.defaultBinding);
      if (node.namespaceBinding) names.push(node.namespaceBinding);
      for (const specifier of node.specifiers) names.push(specifier.local);
      declare(root, names, [], false);
    } else if (
      node.kind === "SchemaDeclaration" ||
      node.kind === "ErrorDeclaration" ||
      node.kind === "ServiceDeclaration"
    )
      declare(root, [node.id], [], false);
  }

  const findings: ShadowingFinding[] = [];
  const scopes = new WeakMap<ASTNode, Scope>();
  walkAst(program, (node, parent) => {
    const inherited = (parent && scopes.get(parent)) ?? root;
    let scope = inherited;
    if (node.kind === "EffectBindStatement") {
      // The bound target names are not yet in scope while evaluating the RHS effect
      // (including direct or piped `par (n) { ... }` blocks).
      const ownTargets = bindingNames(node.id);
      const filtered = new Map(inherited.bindings);
      for (const target of ownTargets) {
        if (
          filtered.get(target.name)?.span.start.offset ===
          target.span.start.offset
        )
          filtered.delete(target.name);
      }
      scope = inherited.parent
        ? { parent: inherited.parent, bindings: filtered }
        : { bindings: filtered };
    } else if (node.kind === "FunctionExpression") {
      scope = { parent: inherited, bindings: new Map() };
      for (const param of node.params)
        declare(scope, bindingNames(param.name), findings, true);
    } else if (
      node.kind === "BlockStatement" ||
      node.kind === "EffectBlockExpression" ||
      node.kind === "ParBlockExpression" ||
      node.kind === "MatchArm" ||
      node.kind === "MutBlockExpression"
    ) {
      let effectiveParent = inherited;
      if (
        node.kind === "ParBlockExpression" &&
        parent?.kind === "BindingDeclaration" &&
        parent.init === node
      ) {
        const ownTargets = bindingNames(parent.id);
        const filtered = new Map(inherited.bindings);
        for (const target of ownTargets) {
          if (
            filtered.get(target.name)?.span.start.offset ===
            target.span.start.offset
          )
            filtered.delete(target.name);
        }
        effectiveParent = inherited.parent
          ? { parent: inherited.parent, bindings: filtered }
          : { bindings: filtered };
      }
      scope = { parent: effectiveParent, bindings: new Map() };
      if (node.kind === "MatchArm")
        declare(scope, bindingNames(node.pattern), findings, true);
      else if (node.kind === "MutBlockExpression")
        declare(scope, [node.draftParam], findings, true);
      else {
        const body =
          node.kind === "BlockStatement" ? node.statements : node.body;
        for (const statement of body) {
          if (
            statement.kind === "BindingDeclaration" ||
            statement.kind === "EffectBindStatement"
          )
            declare(scope, bindingNames(statement.id), findings, true);
        }
      }
    }
    scopes.set(node, scope);
  });
  return findings;
}
