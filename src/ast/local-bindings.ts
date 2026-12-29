import { bindingNames } from "./bindings.js";
import type { Program, BindingTarget, Pattern } from "./types.js";
import { walkAst } from "./walk.js";

/** Record lexical value bindings, excluding imports. A local initializer can
 * still reference an outer binding of the same name. */
export function localBindings(program: Program) {
  const ranges = new Map<string, Array<{ start: number; end: number }>>();
  const declarations = new Set<number>();
  function bind(target: BindingTarget | Pattern, start: number, end: number) {
    for (const id of bindingNames(target)) {
      declarations.add(id.span.start.offset);
      const entries = ranges.get(id.name) ?? [];
      entries.push({ start, end });
      ranges.set(id.name, entries);
    }
  }
  walkAst(program, (node, parent) => {
    switch (node.kind) {
      case "BindingDeclaration":
      case "EffectBindStatement":
        if (!parent || !("span" in parent)) break;
        if (parent.kind === "Program" || parent.kind === "ExportDeclaration")
          bind(node.id, 0, Infinity);
        else bind(node.id, node.span.end.offset, parent.span.end.offset);
        break;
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
  return (name: string, offset: number) =>
    declarations.has(offset) ||
    Boolean(
      ranges
        .get(name)
        ?.some(({ start, end }) => start <= offset && offset < end),
    );
}
