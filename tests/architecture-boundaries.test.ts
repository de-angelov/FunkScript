import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { createVirtualFileSystem } from "../src/compiler/host.js";
import { collectFunSourceGraph } from "../src/compiler/modules/source-graph.js";
import { loadProjectConfigForFile } from "../src/compiler/project-config.js";

const SRC = path.resolve(import.meta.dirname, "../src");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return entry.isFile() && entry.name.endsWith(".ts") ? [full] : [];
  });
}

function relativeImports(file: string): string[] {
  const source = readFileSync(file, "utf8");
  const imports: string[] = [];
  for (const match of source.matchAll(
    /(?:import|export)\s+(?:type\s+)?(?:[^"']*?\s+from\s+)?["'](\.[^"']+)["']/g,
  )) {
    imports.push(match[1]!);
  }
  for (const match of source.matchAll(/import\(\s*["'](\.[^"']+)["']\s*\)/g)) {
    imports.push(match[1]!);
  }
  return imports;
}

function resolvedLayer(file: string, specifier: string): string {
  const target = path.resolve(path.dirname(file), specifier);
  const relative = path.relative(SRC, target).split(path.sep).join("/");
  return relative.replace(/\.(?:js|ts)$/, "");
}

function violations(
  fromLayer: string,
  forbiddenLayers: readonly string[],
): string[] {
  const found: string[] = [];
  for (const file of sourceFiles(path.join(SRC, fromLayer))) {
    for (const specifier of relativeImports(file)) {
      const target = resolvedLayer(file, specifier);
      if (
        forbiddenLayers.some(
          (layer) => target === layer || target.startsWith(`${layer}/`),
        )
      ) {
        found.push(`${path.relative(SRC, file)} -> ${target} (${specifier})`);
      }
    }
  }
  return found;
}

describe("architecture boundaries", () => {
  it("keeps code generation independent from compiler passes and probes", () => {
    expect(violations("emitter", ["compiler", "type-probes"])).toEqual([]);
  });

  it("keeps shared semantic analysis independent from code generation", () => {
    expect(
      violations("semantic", ["compiler", "emitter", "type-probes"]),
    ).toEqual([]);
    expect(
      violations("assemblyscript", ["compiler", "emitter", "type-probes"]),
    ).toEqual([]);
  });

  it("keeps semantic checker probes independent from code generation", () => {
    expect(violations("type-probes", ["emitter"])).toEqual([]);
  });

  it("keeps semantic and emitter layers free of node:fs imports and supports virtual CompilerFileSystem", () => {
    for (const layer of ["semantic", "emitter"]) {
      for (const file of sourceFiles(path.join(SRC, layer))) {
        expect(readFileSync(file, "utf8")).not.toMatch(/from\s+["']node:fs/);
      }
    }

    const vfs = createVirtualFileSystem(
      new Map([
        [
          "/virtual/funkscript.config.fun",
          "export config = { rules: { banShadowing: true } }",
        ],
        [
          "/virtual/src/main.fun",
          'import { helper } from "./helper"\nexport x = helper()',
        ],
        ["/virtual/src/helper.fun", "export helper = () => 1"],
      ]),
    );
    const loaded = loadProjectConfigForFile("/virtual/src/main.fun", vfs);
    expect(loaded.root).toBe("/virtual");
    expect(loaded.config.banShadowing).toBe(true);

    const graph = collectFunSourceGraph(["/virtual/src/main.fun"], {
      host: vfs,
    });
    expect(graph.map((entry) => entry.file)).toEqual([
      "/virtual/src/main.fun",
      "/virtual/src/helper.fun",
    ]);
  });
});
