import { bindingNames } from "./bindings.js";
import type { Program, BindingTarget, Pattern, Expression } from "./types.js";
import { walkAst } from "./walk.js";

/** Record lexical value bindings, excluding imports. A local initializer can
 * still reference an outer binding of the same name. */
export function localBindings(program: Program) {
  type Binding = {
    start: number;
    end: number;
    initializer?: Expression | undefined;
  };
  const ranges = new Map<string, Binding[]>();
  const declarations = new Set<number>();
  function bind(
    target: BindingTarget | Pattern,
    start: number,
    end: number,
    initializer?: Expression,
  ) {
    for (const id of bindingNames(target)) {
      declarations.add(id.span.start.offset);
      const entries = ranges.get(id.name) ?? [];
      entries.push({ start, end, initializer });
      ranges.set(id.name, entries);
    }
  }
  walkAst(program, (node, parent) => {
    switch (node.kind) {
      case "BindingDeclaration":
      case "EffectBindStatement": {
        if (!parent || !("span" in parent)) break;
        const initializer =
          node.kind === "BindingDeclaration" &&
          !node.isMut &&
          node.id.kind === "Identifier"
            ? node.init
            : undefined;
        if (parent.kind === "Program" || parent.kind === "ExportDeclaration")
          bind(node.id, 0, Infinity, initializer);
        else
          bind(
            node.id,
            node.span.end.offset,
            parent.span.end.offset,
            initializer,
          );
        break;
      }
      case "FunctionExpression":
        for (const param of node.params)
          bind(
            param.name,
            node.body.span.start.offset,
            node.body.span.end.offset,
          );
        break;
      case "MatchArm":
        bind(node.pattern, node.pattern.span.end.offset, node.span.end.offset);
        break;
    }
  });
  return (name: string, offset: number) => {
    if (declarations.has(offset))
      return { start: offset, end: offset, initializer: undefined };
    const entries = ranges.get(name);
    if (!entries) return;
    for (let i = entries.length - 1; i >= 0; i--) {
      const binding = entries[i];
      if (binding && binding.start <= offset && offset < binding.end)
        return binding;
    }
  };
}
