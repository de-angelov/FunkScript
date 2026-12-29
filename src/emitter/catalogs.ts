import { PIPELINE_COMPANION_CATALOG } from "../compiler/pipelines/catalog.js";

export const EFFECT_MODULE_NAMES = new Set([
  ...Object.keys(PIPELINE_COMPANION_CATALOG),
  "Context",
  "Data",
  "Duration",
  "Equal",
  "Number",
  "pipe",
]);

export const BANNED_INSTANCE_METHODS = new Map<
  string,
  { category: string; replacement: string; pipeline: string }
>([
  // Array methods
  [
    "map",
    {
      category: "array",
      replacement: "Array.map",
      pipeline: "|> Array.map(...)",
    },
  ],
  [
    "filter",
    {
      category: "array",
      replacement: "Array.filter",
      pipeline: "|> Array.filter(...)",
    },
  ],
  [
    "reduce",
    {
      category: "array",
      replacement: "Array.reduce",
      pipeline: "|> Array.reduce(...)",
    },
  ],
  [
    "reduceRight",
    {
      category: "array",
      replacement: "Array.reduceRight",
      pipeline: "|> Array.reduceRight(...)",
    },
  ],
  [
    "flatMap",
    {
      category: "array",
      replacement: "Array.flatMap",
      pipeline: "|> Array.flatMap(...)",
    },
  ],
  [
    "flat",
    {
      category: "array",
      replacement: "Array.flatten",
      pipeline: "|> Array.flatten",
    },
  ],
  [
    "find",
    {
      category: "array",
      replacement: "Array.findFirst",
      pipeline: "|> Array.findFirst(...)",
    },
  ],
  [
    "findIndex",
    {
      category: "array",
      replacement: "Array.findFirstIndex",
      pipeline: "|> Array.findFirstIndex(...)",
    },
  ],
  [
    "findLast",
    {
      category: "array",
      replacement: "Array.findLast",
      pipeline: "|> Array.findLast(...)",
    },
  ],
  [
    "findLastIndex",
    {
      category: "array",
      replacement: "Array.findLastIndex",
      pipeline: "|> Array.findLastIndex(...)",
    },
  ],
  [
    "some",
    {
      category: "array",
      replacement: "Array.some",
      pipeline: "|> Array.some(...)",
    },
  ],
  [
    "every",
    {
      category: "array",
      replacement: "Array.every",
      pipeline: "|> Array.every(...)",
    },
  ],
  [
    "sort",
    {
      category: "array",
      replacement: "Array.sort",
      pipeline: "|> Array.sort(...)",
    },
  ],
  [
    "reverse",
    {
      category: "array",
      replacement: "Array.reverse",
      pipeline: "|> Array.reverse",
    },
  ],
  [
    "push",
    {
      category: "array",
      replacement: "Array.append",
      pipeline: "|> Array.append(...)",
    },
  ],
  [
    "pop",
    {
      category: "array",
      replacement: "Array.unappend",
      pipeline: "|> Array.unappend",
    },
  ],
  [
    "shift",
    {
      category: "array",
      replacement: "Array.unprepend",
      pipeline: "|> Array.unprepend",
    },
  ],
  [
    "unshift",
    {
      category: "array",
      replacement: "Array.prepend",
      pipeline: "|> Array.prepend(...)",
    },
  ],
  [
    "splice",
    {
      category: "array",
      replacement: "Array.remove / Array.modify",
      pipeline: "Array.remove(...)",
    },
  ],

  // String methods
  [
    "trim",
    {
      category: "string",
      replacement: "String.trim",
      pipeline: "|> String.trim",
    },
  ],
  [
    "trimStart",
    {
      category: "string",
      replacement: "String.trimStart",
      pipeline: "|> String.trimStart",
    },
  ],
  [
    "trimEnd",
    {
      category: "string",
      replacement: "String.trimEnd",
      pipeline: "|> String.trimEnd",
    },
  ],
  [
    "toLowerCase",
    {
      category: "string",
      replacement: "String.toLowerCase",
      pipeline: "|> String.toLowerCase",
    },
  ],
  [
    "toUpperCase",
    {
      category: "string",
      replacement: "String.toUpperCase",
      pipeline: "|> String.toUpperCase",
    },
  ],
  [
    "toLocaleLowerCase",
    {
      category: "string",
      replacement: "String.toLocaleLowerCase",
      pipeline: "|> String.toLocaleLowerCase",
    },
  ],
  [
    "toLocaleUpperCase",
    {
      category: "string",
      replacement: "String.toLocaleUpperCase",
      pipeline: "|> String.toLocaleUpperCase",
    },
  ],
  [
    "startsWith",
    {
      category: "string",
      replacement: "String.startsWith",
      pipeline: "|> String.startsWith(...)",
    },
  ],
  [
    "endsWith",
    {
      category: "string",
      replacement: "String.endsWith",
      pipeline: "|> String.endsWith(...)",
    },
  ],
  [
    "split",
    {
      category: "string",
      replacement: "String.split",
      pipeline: "|> String.split(...)",
    },
  ],
  [
    "replace",
    {
      category: "string",
      replacement: "String.replace",
      pipeline: "|> String.replace(...)",
    },
  ],
  [
    "replaceAll",
    {
      category: "string",
      replacement: "String.replaceAll",
      pipeline: "|> String.replaceAll(...)",
    },
  ],
  [
    "padStart",
    {
      category: "string",
      replacement: "String.padStart",
      pipeline: "|> String.padStart(...)",
    },
  ],
  [
    "padEnd",
    {
      category: "string",
      replacement: "String.padEnd",
      pipeline: "|> String.padEnd(...)",
    },
  ],
  [
    "repeat",
    {
      category: "string",
      replacement: "String.repeat",
      pipeline: "|> String.repeat(...)",
    },
  ],

  // Collection mutation methods
  [
    "add",
    {
      category: "collection",
      replacement: "HashSet.add",
      pipeline: "|> HashSet.add(...)",
    },
  ],
  [
    "clear",
    {
      category: "collection",
      replacement: "HashMap.empty() / HashSet.empty()",
      pipeline: "HashMap.empty()",
    },
  ],
  [
    "delete",
    {
      category: "collection",
      replacement: "HashMap.remove / Record.remove",
      pipeline: "|> HashMap.remove(...)",
    },
  ],
  [
    "set",
    {
      category: "collection",
      replacement: "HashMap.set / Record.set",
      pipeline: "|> HashMap.set(...)",
    },
  ],

  // Date mutation methods
  [
    "setFullYear",
    { category: "date", replacement: "DateTime.*", pipeline: "|> DateTime.*" },
  ],
  [
    "setMonth",
    { category: "date", replacement: "DateTime.*", pipeline: "|> DateTime.*" },
  ],
  [
    "setDate",
    { category: "date", replacement: "DateTime.*", pipeline: "|> DateTime.*" },
  ],
  [
    "setHours",
    { category: "date", replacement: "DateTime.*", pipeline: "|> DateTime.*" },
  ],
  [
    "setMinutes",
    { category: "date", replacement: "DateTime.*", pipeline: "|> DateTime.*" },
  ],
  [
    "setSeconds",
    { category: "date", replacement: "DateTime.*", pipeline: "|> DateTime.*" },
  ],
  [
    "setTime",
    { category: "date", replacement: "DateTime.*", pipeline: "|> DateTime.*" },
  ],
  [
    "setMilliseconds",
    { category: "date", replacement: "DateTime.*", pipeline: "|> DateTime.*" },
  ],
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
