import { PIPELINE_COMPANION_CATALOG } from "../semantic/pipeline-catalog.js";
import { BANNED_INSTANCE_METHODS } from "../semantic/banned-methods.js";
export { BANNED_INSTANCE_METHODS };

export const EFFECT_MODULE_NAMES = new Set([
  ...Object.keys(PIPELINE_COMPANION_CATALOG),
  "Context",
  "Data",
  "Duration",
  "Equal",
  "Number",
  "pipe",
]);

export const BANNED_OBJECT_STATIC_METHODS = new Map<string, string>([
  ["keys", "Record.keys(...)"],
  ["values", "Record.values(...)"],
  ["entries", "Record.toEntries(...)"],
  ["fromEntries", "Record.fromEntries(...)"],
  ["assign", "Record.union(...) or object spread '{ ...a, ...b }'"],
  [
    "freeze",
    "plain record literals '{ ... }' (FunkScript records are already immutable)",
  ],
  ["hasOwn", "Record.has(...)"],
]);

// `Date` has both a call signature and a construct signature in TypeScript, so
// type-directed `constructorCalls` skips it; `Map`/`WeakMap` keep the 1-arg cast.
export const AUTO_NEW_CONSTRUCTORS = new Set(["Date"]);

export const NATIVE_CONSTRUCTOR_NAMES = new Set([
  "Number",
  "String",
  "Boolean",
  "Array",
]);

export function isEffectModule(moduleName: string): boolean {
  return EFFECT_MODULE_NAMES.has(moduleName);
}
