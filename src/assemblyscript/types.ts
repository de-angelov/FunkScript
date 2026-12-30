export interface KernelAnalysis {
  transformed: string;
  classes: Map<
    string,
    { name: string; fields: { name: string; type: string }[] }
  >;
  signatures: {
    name: string;
    params: { type: string; name: string }[];
    result: string;
  }[];
  allTuples: Map<string, string[]>;
  arrayElemTypes: Set<string>;
  kernelUsesHeapOrSimd: boolean;
}

export interface AscModule {
  compileString(
    source: string,
    options: object,
  ): Promise<{
    error: unknown;
    binary: Uint8Array | null;
    stderr: { toString(): string };
  }>;
}

const SCALAR_TYPES = new Set(["i32", "u32", "i64", "u64", "f32", "f64"]);
export const BOOLEAN_TYPES = new Set(["bool", "boolean"]);
export const BIGINT_SCALAR_TYPES = new Set(["i64", "u64"]);
export const TYPED_ARRAY_TYPES = new Set([
  "Float32Array",
  "Float64Array",
  "Int32Array",
  "Uint32Array",
  "Uint8Array",
  "Int8Array",
  "Uint16Array",
  "Int16Array",
  "Uint8ClampedArray",
  "BigInt64Array",
  "BigUint64Array",
  "Int64Array",
  "Uint64Array",
]);

export function parseArrayElementType(t: string): string | null {
  const trimmed = t.trim();
  if (trimmed.endsWith("[]")) return trimmed.slice(0, -2).trim();
  const match = /^Array<(.+)>$/.exec(trimmed);
  if (match?.[1]) return match[1].trim();
  return null;
}

export function parseTupleElementTypeList(t: string): string[] | null {
  const trimmed = t.trim();
  if (!trimmed.startsWith("[") || !trimmed.endsWith("]")) return null;
  const inner = trimmed.slice(1, -1).trim();
  if (inner === "") return [];
  const elements: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i];
    if (c === "[" || c === "<" || c === "{" || c === "(") depth++;
    else if (c === "]" || c === ">" || c === "}" || c === ")") depth--;
    else if (c === "," && depth === 0) {
      elements.push(inner.slice(start, i).trim());
      start = i + 1;
    }
  }
  elements.push(inner.slice(start).trim());
  return elements;
}

export function tupleClassName(elements: string[]): string {
  const sanitize = (s: string) => s.replace(/[^a-zA-Z0-9_]/g, "_");
  return `__fs_tuple_${elements.length}_${elements.map(sanitize).join("_")}`;
}

export function safeArrayElemName(elem: string): string {
  if (BOOLEAN_TYPES.has(elem)) return "bool";
  const tupleElems = parseTupleElementTypeList(elem);
  return tupleElems ? tupleClassName(tupleElems) : elem;
}

type AsTypeDesc =
  | { kind: "void" }
  | { kind: "bool" }
  | { kind: "string" }
  | { kind: "typedArray"; jsType: string }
  | { kind: "struct"; className: string }
  | { kind: "tuple"; elemTypes: string[]; className: string }
  | { kind: "array"; elemType: string; safeElem: string }
  | { kind: "scalar"; type: string; isBigInt: boolean }
  | { kind: "unknown"; type: string };

export function describeAsType(
  type: string,
  classes: ReadonlyMap<string, unknown>,
): AsTypeDesc {
  if (type === "void") return { kind: "void" };
  if (BOOLEAN_TYPES.has(type)) return { kind: "bool" };
  if (type === "string") return { kind: "string" };
  if (TYPED_ARRAY_TYPES.has(type)) {
    return { kind: "typedArray", jsType: toJsTypedArray(type) };
  }
  if (classes.has(type)) return { kind: "struct", className: type };
  const elemTypes = parseTupleElementTypeList(type);
  if (elemTypes) {
    return { kind: "tuple", elemTypes, className: tupleClassName(elemTypes) };
  }
  const elemType = parseArrayElementType(type);
  if (elemType) {
    return { kind: "array", elemType, safeElem: safeArrayElemName(elemType) };
  }
  if (SCALAR_TYPES.has(type)) {
    return {
      kind: "scalar",
      type,
      isBigInt: BIGINT_SCALAR_TYPES.has(type),
    };
  }
  return { kind: "unknown", type };
}

export function isMarshalledDesc(desc: AsTypeDesc): boolean {
  return (
    desc.kind === "typedArray" ||
    desc.kind === "string" ||
    desc.kind === "struct" ||
    desc.kind === "tuple" ||
    desc.kind === "array"
  );
}

export function isHandleEligibleDesc(desc: AsTypeDesc): boolean {
  return (
    desc.kind === "typedArray" ||
    desc.kind === "struct" ||
    desc.kind === "tuple" ||
    desc.kind === "array"
  );
}

export function assemblyScriptValueType(type: string): string {
  if (BOOLEAN_TYPES.has(type)) return "bool";
  const tuple = parseTupleElementTypeList(type);
  return tuple ? tupleClassName(tuple) : type;
}

const toJsTypedArray = (t: string): string =>
  t === "Int64Array"
    ? "BigInt64Array"
    : t === "Uint64Array"
      ? "BigUint64Array"
      : t;
