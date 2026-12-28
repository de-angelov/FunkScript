import type {
  BindingTarget,
  Identifier,
  Pattern,
  UpperIdentifier,
} from "../../ast/types.js";

export type BindingName = Identifier | UpperIdentifier;

/** Collect the lexical value names introduced by a binding target or pattern. */
export function bindingNames(target: BindingTarget | Pattern): BindingName[] {
  switch (target.kind) {
    case "Identifier":
    case "UpperIdentifier":
      return [target];
    case "VariablePattern":
      return [target.name];
    case "RecordPattern":
      return target.fields.flatMap((field) =>
        field.pattern ? bindingNames(field.pattern) : [field.key],
      );
    case "ArrayPattern":
      return target.elements.flatMap(bindingNames);
    case "ConstructorPattern":
      return target.args.flatMap(bindingNames);
    case "OrPattern":
      return target.patterns.flatMap(bindingNames);
    case "RestPattern":
      return bindingNames(target.argument);
    default:
      return [];
  }
}
