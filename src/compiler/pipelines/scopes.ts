import type { BindingTable } from "../../semantic/binder.js";
import { collectBindingNames } from "../../ast/bindings.js";
import {
  type BindingTarget,
  type BlockStatement,
  type EffectBlockExpression,
  type FunctionExpression,
  type MatchArm,
  type Pattern,
  type PipelineExpression,
  type Program,
} from "../../ast/types.js";
import { type CompanionModule } from "./resolution.js";
import { PIPELINE_COMPANION_CATALOG } from "./catalog.js";
import { isAstNode, walkAst } from "../../ast/walk.js";
import { unrollPipeline } from "./collection.js";

function addBindingNames(
  target: BindingTarget | Pattern,
  names: Set<string>,
): void {
  for (const name of collectBindingNames(target)) names.add(name);
}

export function analyzePipelineScopes(
  ast: Program,
  bindingTable?: BindingTable,
) {
  const schemaNames = new Set<string>();
  const localBindings = new Set<string>();

  for (const decl of ast.body) {
    if (decl.kind === "SchemaDeclaration") {
      schemaNames.add(decl.id.name);
    } else if (
      decl.kind === "ExportDeclaration" &&
      decl.declaration.kind === "SchemaDeclaration"
    ) {
      schemaNames.add(decl.declaration.id.name);
    } else if (decl.kind === "BindingDeclaration") {
      addBindingNames(decl.id, localBindings);
    } else if (
      decl.kind === "ExportDeclaration" &&
      decl.declaration.kind === "BindingDeclaration"
    ) {
      addBindingNames(decl.declaration.id, localBindings);
    } else if (decl.kind === "ImportDeclaration") {
      if (decl.defaultBinding) localBindings.add(decl.defaultBinding.name);
      if (decl.namespaceBinding) localBindings.add(decl.namespaceBinding.name);
      for (const spec of decl.specifiers) {
        localBindings.add(spec.local.name);
      }
    }
  }

  const pipelineBindingNames = new Map<
    number,
    { name: string; scopeId: number; isAssignment: boolean }
  >();
  const scopeParent = new Map<number, number>();
  const scopeDeclaredNames = new Map<number, Set<string>>();
  const pipelineScopeIds = new Map<number, number>();
  const bindingCompanions = new Map<number, Map<string, CompanionModule>>();
  const pipelineScopeBindings = new Map<number, Set<string>>();
  let nextScopeId = 1;

  const isShadowed = (offset: number, name: string): boolean => {
    if (bindingTable) {
      const scopeId = bindingTable.scopeAtOffset(offset);
      return bindingTable.lookupInScope(scopeId, name, "value") !== undefined;
    }
    return (
      localBindings.has(name) ||
      Boolean(pipelineScopeBindings.get(offset)?.has(name))
    );
  };

  function scopeBindings(
    node:
      FunctionExpression | BlockStatement | EffectBlockExpression | MatchArm,
  ) {
    const names = new Set<string>();
    if (node.kind === "FunctionExpression") {
      for (const param of node.params) addBindingNames(param.name, names);
    } else if (node.kind === "MatchArm" && node.pattern)
      addBindingNames(node.pattern, names);
    const root = node.kind === "FunctionExpression" ? node.body : node;
    walkAst(root, (child) => {
      if (
        child !== root &&
        (child.kind === "FunctionExpression" ||
          child.kind === "BlockStatement" ||
          child.kind === "EffectBlockExpression" ||
          child.kind === "MatchArm")
      )
        return false;
      if (
        child.kind === "BindingDeclaration" ||
        child.kind === "EffectBindStatement"
      )
        addBindingNames(child.id, names);
    });
    return names;
  }
  scopeDeclaredNames.set(0, new Set(localBindings));

  const collectPipelineScopes = (
    node: unknown,
    inherited: ReadonlySet<string> = new Set(),
    currentScopeId = 0,
  ): void => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach((child) =>
        collectPipelineScopes(child, inherited, currentScopeId),
      );
      return;
    }
    let scope = inherited;
    let nextScope = currentScopeId;
    if (isAstNode(node)) {
      if (
        node.kind === "FunctionExpression" ||
        node.kind === "BlockStatement" ||
        node.kind === "EffectBlockExpression" ||
        node.kind === "MatchArm"
      ) {
        nextScope = nextScopeId++;
        scopeParent.set(nextScope, currentScopeId);
        const declared = scopeBindings(node);
        scopeDeclaredNames.set(nextScope, declared);
        scope = new Set([...inherited, ...declared]);
      }

      if (
        node.kind === "BindingDeclaration" &&
        node.id.kind === "Identifier" &&
        node.init.kind === "PipelineExpression"
      ) {
        pipelineBindingNames.set(node.init.span.start.offset, {
          name: node.id.name,
          scopeId: nextScope,
          isAssignment: false,
        });
      } else if (
        node.kind === "AssignmentStatement" &&
        node.target.kind === "Identifier" &&
        node.value.kind === "PipelineExpression"
      ) {
        pipelineBindingNames.set(node.value.span.start.offset, {
          name: node.target.name,
          scopeId: nextScope,
          isAssignment: true,
        });
      }

      if (node.kind === "PipelineExpression") {
        pipelineScopeIds.set(node.span.start.offset, nextScope);
        for (const stage of unrollPipeline(node).slice(1)) {
          const names =
            pipelineScopeBindings.get(stage.span.start.offset) ??
            new Set<string>();
          for (const name of scope) names.add(name);
          pipelineScopeBindings.set(stage.span.start.offset, names);
        }
      } else if (node.kind === "CallExpression") {
        const offset = node.span.start.offset;
        const names = pipelineScopeBindings.get(offset) ?? new Set<string>();
        for (const name of scope) names.add(name);
        pipelineScopeBindings.set(offset, names);
      }
    }
    for (const [key, child] of Object.entries(node)) {
      if (key === "span") continue;
      if (Array.isArray(child))
        child.forEach((item) => collectPipelineScopes(item, scope, nextScope));
      else if (child && typeof child === "object")
        collectPipelineScopes(child, scope, nextScope);
    }
  };
  collectPipelineScopes(ast, new Set(localBindings), 0);

  const lookupBindingCompanion = (
    offset: number,
    name: string,
  ): CompanionModule | undefined => {
    let sid: number | undefined = pipelineScopeIds.get(offset) ?? 0;
    while (sid !== undefined) {
      const map = bindingCompanions.get(sid);
      if (map?.has(name)) return map.get(name);
      if (scopeDeclaredNames.get(sid)?.has(name)) return undefined;
      sid = scopeParent.get(sid);
    }
    return undefined;
  };

  function recordBinding(
    pipeline: PipelineExpression,
    currentCompanion: string | undefined,
  ) {
    const bindingInfo = pipelineBindingNames.get(pipeline.span.start.offset);
    if (
      bindingInfo &&
      currentCompanion &&
      (currentCompanion in PIPELINE_COMPANION_CATALOG ||
        currentCompanion === "Number" ||
        currentCompanion === "Duration" ||
        currentCompanion === "Struct")
    ) {
      let targetScopeId = bindingInfo.scopeId;
      if (bindingInfo.isAssignment) {
        let sid: number | undefined = bindingInfo.scopeId;
        while (sid !== undefined) {
          if (scopeDeclaredNames.get(sid)?.has(bindingInfo.name)) {
            targetScopeId = sid;
            break;
          }
          sid = scopeParent.get(sid);
        }
      }
      let scopeMap = bindingCompanions.get(targetScopeId);
      if (!scopeMap) {
        scopeMap = new Map();
        bindingCompanions.set(targetScopeId, scopeMap);
      }
      scopeMap.set(bindingInfo.name, currentCompanion as CompanionModule);
    }
  }
  return {
    schemaNames,
    isShadowed,
    lookupBindingCompanion,
    recordBinding,
    resetBindings: () => bindingCompanions.clear(),
  };
}
