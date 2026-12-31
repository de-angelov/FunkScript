import { bindProgram, type BindingTable } from "../../semantic/binder.js";
import { type PipelineExpression, type Program } from "../../ast/types.js";
import { type CompanionModule } from "../../semantic/pipeline-resolution.js";
import { PIPELINE_COMPANION_CATALOG } from "../../semantic/pipeline-catalog.js";
import { isAstNode } from "../../ast/walk.js";

export function analyzePipelineScopes(
  ast: Program,
  bindingTable: BindingTable = bindProgram(ast),
) {
  const schemaNames = new Set<string>();
  for (const decl of ast.body) {
    if (decl.kind === "SchemaDeclaration") {
      schemaNames.add(decl.id.name);
    } else if (
      decl.kind === "ExportDeclaration" &&
      decl.declaration.kind === "SchemaDeclaration"
    ) {
      schemaNames.add(decl.declaration.id.name);
    }
  }

  const pipelineBindingNames = new Map<number, number>();
  const bindingCompanions = new Map<number, CompanionModule>();

  const isShadowed = (offset: number, name: string): boolean =>
    bindingTable.lookupAtOffset(offset, name, "value") !== undefined;

  const collectBindings = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(collectBindings);
      return;
    }
    if (isAstNode(node)) {
      if (
        node.kind === "BindingDeclaration" &&
        node.id.kind === "Identifier" &&
        node.init.kind === "PipelineExpression"
      ) {
        const sym = bindingTable.declarationAt(node.id.span.start.offset);
        if (sym) pipelineBindingNames.set(node.init.span.start.offset, sym.id);
      } else if (
        node.kind === "AssignmentStatement" &&
        node.target.kind === "Identifier" &&
        node.value.kind === "PipelineExpression"
      ) {
        const sym = bindingTable.lookupAtOffset(
          node.target.span.start.offset,
          node.target.name,
          "value",
        );
        if (sym) pipelineBindingNames.set(node.value.span.start.offset, sym.id);
      }
    }
    for (const [key, child] of Object.entries(node)) {
      if (key === "span") continue;
      if (Array.isArray(child)) child.forEach(collectBindings);
      else if (child && typeof child === "object") collectBindings(child);
    }
  };
  collectBindings(ast);

  const lookupBindingCompanion = (
    offset: number,
    name: string,
  ): CompanionModule | undefined => {
    const sym = bindingTable.lookupAtOffset(offset, name, "value");
    return sym ? bindingCompanions.get(sym.id) : undefined;
  };

  function recordBinding(
    pipeline: PipelineExpression,
    currentCompanion: string | undefined,
  ) {
    const symId = pipelineBindingNames.get(pipeline.span.start.offset);
    if (
      symId !== undefined &&
      currentCompanion &&
      (currentCompanion in PIPELINE_COMPANION_CATALOG ||
        currentCompanion === "Number" ||
        currentCompanion === "Duration" ||
        currentCompanion === "Struct")
    ) {
      bindingCompanions.set(symId, currentCompanion as CompanionModule);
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
