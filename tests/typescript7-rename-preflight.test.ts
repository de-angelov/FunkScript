import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createFileSystemLayer } from "typescript71/fs";
import { JsxEmit } from "typescript71/sync";
import { validateInteropRename } from "../src/lsp/interop-preflight.js";
import { InteropRenameSession } from "../src/lsp/interop-rename.js";

const file = path.resolve("__ts7_rename_preflight__.ts");
const stub = path.resolve("__ts7_rename_preflight__.fun.d.ts");
const resolved = (name: string) => (name === "./value.fun" ? stub : undefined);
const session = new InteropRenameSession();
afterEach(() => session.dispose());

function safe(text: string, resolveModule = resolved): boolean | null {
  const files = new Map([[file, text]]);
  return session.run((api) => {
    const snapshot = api.createSnapshot({
      fileSystem: createFileSystemLayer([...files]),
      createPrograms: [
        {
          rootFiles: [file],
          compilerOptions: {
            allowJs: true,
            jsx: JsxEmit.Preserve,
            noEmit: true,
          },
        },
      ],
    });
    try {
      return validateInteropRename(snapshot.operation.createdPrograms[0], {
        files,
        oldName: "value",
        stubFiles: new Set([stub]),
        resolveModule,
      });
    } finally {
      snapshot.dispose();
    }
  });
}

describe("TypeScript 7 rename preflight", () => {
  it("reuses the process with fresh snapshots and recovers after failure", () => {
    const valid = 'import { value } from "./value.fun";';
    expect(safe(valid)).toBe(true);
    expect(safe('import * as ns from "./value.fun"; ns[key];')).toBe(false);
    expect(
      safe(valid, () => {
        throw new Error("failed resolver");
      }),
    ).toBeNull();
    expect(safe(valid)).toBe(true);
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
