import type { KernelAnalysis } from "./analysis.js";
import {
  assemblyScriptValueType,
  safeArrayElemName,
} from "../../assemblyscript/types.js";

/** Generate the allocation and accessor functions needed by the JS wrapper. */
export function kernelSource({
  transformed,
  classes,
  allTuples,
  arrayElemTypes,
}: KernelAnalysis): string {
  let compileSource =
    transformed +
    "\nclass BigInt64Array extends Int64Array {}\nclass BigUint64Array extends Uint64Array {}\nexport function __funkscript_reset_heap(): void { __reset(); }\n";

  for (const [clsName, elemTypes] of allTuples) {
    const fieldsDef = elemTypes
      .map((t, fi) => `  _${fi}: ${assemblyScriptValueType(t)};`)
      .join("\n");
    let opDef = "";
    const firstType = elemTypes[0];
    if (firstType !== undefined && elemTypes.every((t) => t === firstType)) {
      const asElem = assemblyScriptValueType(firstType);
      const branches = elemTypes
        .map((_, fi) => `if (index == ${fi}) return this._${fi};`)
        .join(" ");
      opDef = `\n  @operator("[]")\n  __get(index: i32): ${asElem} { ${branches} return this._0; }`;
    }
    compileSource += `class ${clsName} {\n${fieldsDef}${opDef}\n}\n`;

    const ctorParams = elemTypes
      .map((t, fi) => `_${fi}: ${assemblyScriptValueType(t)}`)
      .join(", ");
    const ctorBody = elemTypes.map((_, fi) => `o._${fi} = _${fi};`).join(" ");
    compileSource += `export function __fs_make_${clsName}(${ctorParams}): ${clsName} { const o = changetype<${clsName}>(__new(offsetof<${clsName}>(), idof<${clsName}>())); ${ctorBody} return o; }\n`;

    for (let fi = 0; fi < elemTypes.length; fi++) {
      const t = elemTypes[fi];
      if (!t) continue;
      const asType = assemblyScriptValueType(t);
      compileSource += `export function __fs_get_${clsName}_${fi}(o: ${clsName}): ${asType} { return o._${fi}; }\n`;
    }
  }

  for (const cls of classes.values()) {
    for (const field of cls.fields) {
      const asFieldType = assemblyScriptValueType(field.type);
      compileSource += `export function __fs_get_${cls.name}_${field.name}(obj: ${cls.name}): ${asFieldType} { return obj.${field.name}; }\n`;
    }
    const ctorParams = cls.fields
      .map((f) => {
        const asType = assemblyScriptValueType(f.type);
        return `${f.name}: ${asType}`;
      })
      .join(", ");
    const ctorBody = cls.fields
      .map((f) => `o.${f.name} = ${f.name};`)
      .join(" ");
    compileSource += `export function __fs_make_${cls.name}(${ctorParams}): ${cls.name} { const o = changetype<${cls.name}>(__new(offsetof<${cls.name}>(), idof<${cls.name}>())); ${ctorBody} return o; }\n`;
  }

  for (const elem of arrayElemTypes) {
    const asElem = assemblyScriptValueType(elem);
    const safeElem = safeArrayElemName(elem);
    compileSource += `export function __fs_arr_len_${safeElem}(arr: ${asElem}[]): i32 { return arr.length; }\n`;
    compileSource += `export function __fs_arr_get_${safeElem}(arr: ${asElem}[], i: i32): ${asElem} { return arr[i]; }\n`;
    compileSource += `export function __fs_arr_make_${safeElem}(len: i32): ${asElem}[] { return new Array<${asElem}>(len); }\n`;
    compileSource += `export function __fs_arr_set_${safeElem}(arr: ${asElem}[], i: i32, val: ${asElem}): void { arr[i] = val; }\n`;
  }
  return compileSource;
}
