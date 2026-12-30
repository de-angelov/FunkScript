import { collectBindingNames } from "../ast/bindings.js";
import type {
  RecordPattern,
  RecordPatternField,
  TypeNode,
} from "../ast/types.js";
import type { RecordFieldInfo } from "./match.js";

interface ParameterBinding {
  name: string;
  optional: boolean;
  type: TypeNode | undefined;
  field?: RecordPatternField | undefined;
  fields?: Map<string, RecordFieldInfo> | undefined;
}

/** Propagate optionality through nested records, including rest and array bindings. */
export function recordParameterBindings(
  pattern: RecordPattern,
  fields: Map<string, RecordFieldInfo> | undefined,
  type: TypeNode | undefined,
  fieldType: (
    parent: TypeNode | undefined,
    key: string,
  ) => TypeNode | undefined,
): ParameterBinding[] {
  const bindings: ParameterBinding[] = [];
  function visit(
    record: RecordPattern,
    members: Map<string, RecordFieldInfo> | undefined,
    parent: TypeNode | undefined,
    inherited: boolean,
  ): void {
    for (const field of record.fields) {
      const key = field.key.name;
      if (field.isRest) {
        bindings.push({ name: key, optional: inherited, type: undefined });
        continue;
      }
      const info = members?.get(key);
      const optional = inherited || info?.optional === true;
      const memberType = fieldType(parent, key);
      const target = field.pattern;
      if (target?.kind === "RecordPattern") {
        visit(target, info?.fields, memberType, optional);
      } else if (target?.kind === "ArrayPattern") {
        const element =
          memberType?.kind === "ArrayTypeNode"
            ? memberType.elementType
            : undefined;
        for (const name of collectBindingNames(target))
          bindings.push({ name, optional, type: element });
      } else {
        const name =
          target?.kind === "VariablePattern" ? target.name.name : key;
        bindings.push({
          name,
          optional,
          type: memberType,
          field,
          fields: info?.fields,
        });
      }
    }
  }
  visit(pattern, fields, type, false);
  return bindings;
}
