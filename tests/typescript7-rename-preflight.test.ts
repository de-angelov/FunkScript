import * as path from "node:path";
import { describe, expect, it } from "vitest";
import {
  InteropPreflightSession,
  isInteropRenameSafe,
} from "../src/lsp/interop-preflight.js";

const file = path.resolve("__ts7_rename_preflight__.ts");
const stub = path.resolve("__ts7_rename_preflight__.fun.d.ts");
const resolved = (name: string) => (name === "./value.fun" ? stub : undefined);
function safe(text: string, name = "value"): boolean {
  return isInteropRenameSafe({
    files: new Map([[file, text]]),
    oldName: name,
    stubFiles: new Set([stub]),
    resolveModule: resolved,
  });
}

describe("TypeScript 7 rename preflight", () => {
  it("reuses the process with fresh snapshots and recovers after failure", () => {
    const session = new InteropPreflightSession();
    const options = {
      oldName: "value",
      stubFiles: new Set([stub]),
      resolveModule: resolved,
    };
    try {
      expect(
        session.check({
          ...options,
          files: new Map([[file, 'import { value } from "./value.fun";']]),
        }),
      ).toBe(true);
      expect(
        session.check({
          ...options,
          files: new Map([
            [file, 'import * as ns from "./value.fun"; ns[key];'],
          ]),
        }),
      ).toBe(false);
      expect(
        session.check({
          ...options,
          files: new Map([[file, 'import { value } from "./value.fun";']]),
          resolveModule: () => {
            throw new Error("failed resolver");
          },
        }),
      ).toBe(false);
      expect(
        session.check({
          ...options,
          files: new Map([[file, 'import { value } from "./value.fun";']]),
        }),
      ).toBe(true);
    } finally {
      session.dispose();
    }
  });
  it("allows explicit aliases and literal namespace access", () => {
    expect(
      safe('import { value as local } from "./value.fun"; console.log(local);'),
    ).toBe(true);
    expect(
      safe('import * as lib from "./value.fun"; console.log(lib["value"]);'),
    ).toBe(true);
  });

  it("refuses dynamic namespace access, dynamic imports and require", () => {
    expect(
      safe('import * as lib from "./value.fun"; console.log(lib[key]);'),
    ).toBe(false);
    expect(safe('const module = import("./value.fun");')).toBe(false);
    expect(safe('const module = require("./value.fun");')).toBe(false);
    expect(safe("const module = import(name);")).toBe(false);
  });

  it("refuses unresolved references and malformed relevant source", () => {
    expect(safe('export * from "./missing";')).toBe(false);
    expect(safe('import { value } from "./missing";')).toBe(false);
    expect(safe('type T = import("./missing").value;')).toBe(false);
    expect(safe("const value = (;")).toBe(false);
    expect(safe('import { other } from "./missing";')).toBe(true);
  });
});
