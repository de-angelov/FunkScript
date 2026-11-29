import { describe, expect, it } from "vitest";
import * as path from "node:path";
import { resolveFunModule } from "../src/compiler/modules/resolution.js";

describe("local source module resolution", () => {
  const root = path.resolve("module-resolution-fixture");
  const importer = path.join(root, "main.fun");
  const resolve = (specifier: string, files: string[]) => {
    const existing = new Set(files.map((file) => path.join(root, file)));
    return resolveFunModule(importer, specifier, (file) => existing.has(file), {
      directories: true,
    });
  };

  it("honors explicit FunkScript extensions and rejects missing files", () => {
    expect(resolve("./model.fun", ["model.fun", "model.ts"])).toBe(
      path.join(root, "model.fun"),
    );
    expect(resolve("./model.fun", ["model.funx", "model.ts"])).toBeUndefined();
    expect(resolve("./model.funx", ["model.fun", "model.funx"])).toBe(
      path.join(root, "model.funx"),
    );
  });

  it("respects explicit TypeScript imports and existing JavaScript companions", () => {
    expect(resolve("./model.ts", ["model.fun"])).toBeUndefined();
    expect(resolve("./model.js", ["model.fun", "model.ts"])).toBeUndefined();
    expect(resolve("./model.js", ["model.fun"])).toBe(
      path.join(root, "model.fun"),
    );
  });

  it("only resolves unambiguous companions and directory indexes", () => {
    expect(resolve("./model.js", ["model.fun", "model.funx"])).toBeUndefined();
    expect(resolve("./feature", ["feature/index.fun"])).toBe(
      path.join(root, "feature/index.fun"),
    );
    expect(resolve("package", ["package.fun"])).toBeUndefined();
  });
});
