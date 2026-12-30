import { describe, it, expect } from "vitest";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { funkscriptBunPlugin, bunPlugin } from "../src/plugins/bun.js";
import defaultPlugin from "../src/plugins/bun.js";

describe("Bun Plugin (bun-plugin-funkscript)", () => {
  it("exports funkscriptBunPlugin as named and default export", () => {
    expect(typeof funkscriptBunPlugin).toBe("function");
    expect(typeof bunPlugin).toBe("function");
    expect(typeof defaultPlugin).toBe("function");
    expect(funkscriptBunPlugin).toBe(defaultPlugin);
  });

  it("creates a plugin with correct name and setup hook", () => {
    const plugin = funkscriptBunPlugin();
    expect(plugin.name).toBe("bun-plugin-funkscript");
    expect(typeof plugin.setup).toBe("function");
  });

  it("registers onResolve and onLoad handlers in setup", () => {
    const plugin = funkscriptBunPlugin();
    let registeredResolve = false;
    let registeredLoad = false;

    const mockBuild: any = {
      onResolve: (opts: any, cb: any) => {
        registeredResolve = true;
        expect(opts.filter).toBeDefined();
        expect(typeof cb).toBe("function");
      },
      onLoad: (opts: any, cb: any) => {
        registeredLoad = true;
        expect(opts.filter).toBeDefined();
        expect(typeof cb).toBe("function");
      },
    };

    plugin.setup(mockBuild);
    expect(registeredResolve).toBe(true);
    expect(registeredLoad).toBe(true);
  });

  it("compiles .fun source code to TypeScript in onLoad", async () => {
    const plugin = funkscriptBunPlugin();
    let loadHandler: any;

    const mockBuild: any = {
      onResolve: () => {},
      onLoad: (_opts: any, cb: any) => {
        loadHandler = cb;
      },
    };

    plugin.setup(mockBuild);
    expect(loadHandler).toBeDefined();

    const tempDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "bun-plugin-test-"),
    );
    const tempFile = path.join(tempDir, "sample.fun");
    try {
      await fs.writeFile(
        tempFile,
        "export answer = 42\nexport add = (a: Int, b: Int) => a + b",
      );

      const result = await loadHandler({
        path: tempFile,
        namespace: "file",
        loader: "ts",
      });
      expect(result).toBeDefined();
      expect(result.loader).toBe("ts");
      expect(result.contents).toContain("export const answer = 42");
      expect(result.contents).toContain("export const add =");
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  it("rejects raw TypeScript when noTs is enabled", async () => {
    let loadHandler: any;
    const plugin = funkscriptBunPlugin({ noTs: true });
    plugin.setup({
      onResolve: () => {},
      onLoad: (_options: any, cb: any) => {
        loadHandler = cb;
      },
    });
    const dir = await fs.mkdtemp(
      path.join(os.tmpdir(), "funkscript-no-ts-bun-"),
    );
    try {
      const file = path.join(dir, "example.fun");
      await fs.writeFile(file, "ts { const x = 1; }");
      await expect(
        loadHandler({ path: file, namespace: "file", loader: "ts" }),
      ).rejects.toThrow("TypeScript escapes are disabled by --no-ts");
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("resolves companion .fun file when .js is imported", async () => {
    const plugin = funkscriptBunPlugin();
    let resolveHandler: any;

    const mockBuild: any = {
      onResolve: (_opts: any, cb: any) => {
        resolveHandler = cb;
      },
      onLoad: () => {},
    };

    plugin.setup(mockBuild);
    expect(resolveHandler).toBeDefined();

    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "bun-plugin-res-"));
    const funFile = path.join(tempDir, "helper.fun");
    const importer = path.join(tempDir, "index.ts");
    try {
      await fs.writeFile(funFile, "export helper = 1");

      const resolved = await resolveHandler({
        path: "./helper.js",
        importer,
        namespace: "file",
        resolveDir: tempDir,
      });

      expect(resolved).toBeDefined();
      expect(resolved.path).toBe(funFile);
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  it("enforces server boundary restrictions in onResolve", async () => {
    let resolveHandler: any;
    const plugin = funkscriptBunPlugin({ serverBoundary: true });

    const mockBuild: any = {
      onResolve: (_opts: any, cb: any) => {
        resolveHandler = cb;
      },
      onLoad: () => {},
    };

    await plugin.setup(mockBuild);
    expect(resolveHandler).toBeDefined();

    expect(() =>
      resolveHandler({
        path: "./database.server.fun",
        importer: "/project/src/ClientComponent.funx",
        namespace: "file",
        resolveDir: "/project/src",
      }),
    ).toThrow(
      "Server module './database.server.fun' cannot be imported into client module",
    );
  });

  it("automatically executes main when invoked as direct entry in Bun runtime", async () => {
    let loadHandler: any;
    const plugin = funkscriptBunPlugin();
    plugin.setup({
      onResolve: () => {},
      onLoad: (_opts: any, cb: any) => {
        loadHandler = cb;
      },
    });

    const tempDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "bun-plugin-entry-"),
    );
    const entryFile = path.join(tempDir, "entry.fun");
    const origArgv1 = process.argv[1];
    try {
      process.argv[1] = entryFile;
      await fs.writeFile(
        entryFile,
        'import { Console } from "effect"\nexport main = Console.log("bun-direct-run")',
      );

      const result = await loadHandler({
        path: entryFile,
        namespace: "file",
        loader: "ts",
      });
      expect(result).toBeDefined();
      expect(result.contents).toContain("import * as __funkscript_effect");
      expect(result.contents).toContain(
        "if (__funkscript_effect.Effect.isEffect(main)) await __funkscript_effect.Effect.runPromise(main);",
      );
    } finally {
      if (origArgv1 !== undefined) process.argv[1] = origArgv1;
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  it("appends the main runner to the first compiled module when runMain has no entryFile", async () => {
    let loadHandler: any;
    const plugin = funkscriptBunPlugin({ runMain: true });
    plugin.setup({
      onResolve: () => {},
      onLoad: (_opts: any, cb: any) => {
        loadHandler = cb;
      },
    });

    const tempDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "bun-plugin-runmain-"),
    );
    const entryFile = path.join(tempDir, "entry.fun");
    const otherFile = path.join(tempDir, "other.fun");
    const origArgv1 = process.argv[1];
    try {
      process.argv[1] = path.join(tempDir, "build-script.ts");
      await fs.writeFile(
        entryFile,
        'import { Console } from "effect"\nexport main = Console.log("hello")',
      );
      await fs.writeFile(otherFile, "export value = 1");

      const entryResult = await loadHandler({
        path: entryFile,
        namespace: "file",
        loader: "ts",
      });
      const otherResult = await loadHandler({
        path: otherFile,
        namespace: "file",
        loader: "ts",
      });

      expect(entryResult.contents).toContain(
        "__funkscript_effect.Effect.isEffect(main)",
      );
      expect(otherResult.contents).not.toContain(
        "__funkscript_effect.Effect.isEffect(main)",
      );
    } finally {
      if (origArgv1 !== undefined) process.argv[1] = origArgv1;
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  it("generates and updates TypeView when types option is provided", async () => {
    const tempDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "bun-plugin-types-"),
    );
    const typesDir = path.join(tempDir, ".funkscript", "types");
    const appDir = path.join(tempDir, "app");
    await fs.mkdir(appDir, { recursive: true });

    const funFile = path.join(appDir, "component.funx");
    await fs.writeFile(funFile, "export Button = () => <button>Click</button>");

    const origCwd = process.cwd();
    try {
      process.chdir(tempDir);
      let loadHandler: any;
      const plugin = funkscriptBunPlugin({
        types: { include: ["app"], outDir: ".funkscript/types" },
      });

      const mockBuild: any = {
        onResolve: () => {},
        onLoad: (_opts: any, cb: any) => {
          loadHandler = cb;
        },
      };

      await plugin.setup(mockBuild);
      await loadHandler({ path: funFile, namespace: "file", loader: "tsx" });

      const compiledTsx = path.join(typesDir, "app", "component.tsx");
      const exists = await fs
        .stat(compiledTsx)
        .then(() => true)
        .catch(() => false);
      expect(exists).toBe(true);
    } finally {
      process.chdir(origCwd);
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });
});
