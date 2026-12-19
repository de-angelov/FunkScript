import { TraceMap } from "@jridgewell/trace-mapping";
import * as Effect from "effect/Effect";
import { spawn } from "node:child_process";
import * as fs from "node:fs/promises";
import { createRequire } from "node:module";
import * as path from "node:path";
import { API } from "typescript71/sync";
import { loadProjectConfig } from "../compiler/project-config.js";
import {
  fileCompileOptions,
  projectCheckOptions,
} from "../compiler/project-policy.js";
import { compileString } from "../compiler.js";
import { formatDiagnostics, typeCheckFiles } from "../compiler/check.js";
import { mapGeneratedDiagnosticLocation } from "../compiler/diagnostics.js";
import { FunkScriptError, isFileNotFoundError } from "../errors.js";
import {
  DEFAULT_TYPE_VIEW_DIR,
  TYPE_VIEW_MANIFEST,
  typeViewManifestSources,
} from "../compiler/type-view-paths.js";
import { isFunSourceFile } from "../compiler/modules/source-files.js";
import { rewriteRelativeImports } from "../plugins/type-view.js";
import { hasWatchFlag } from "./args.js";

/** Resolve the compiler through the public package manifest, including TypeScript 7. */
export function resolveTypeScriptCompiler(cwd: string): string {
  const require = createRequire(path.join(cwd, "package.json"));
  const manifest = require.resolve("typescript/package.json");
  return path.join(path.dirname(manifest), "bin", "tsc");
}

/** Run the project's TypeScript compiler, mapping verified type-view diagnostics. */
export async function runTsc(
  args: string[],
  cwd = process.cwd(),
): Promise<number> {
  if (hasWatchFlag(args, true))
    throw new Error(
      "funkscript tsc does not support watch mode; use tsc directly for watch mode",
    );
  const policy = projectCheckOptions(loadProjectConfig(cwd));
  const tsc = resolveTypeScriptCompiler(cwd);
  const output = await new Promise<{
    stdout: string;
    stderr: string;
    code: number;
  }>((resolve, reject) => {
    const child = spawn(process.execPath, [tsc, ...args, "--pretty", "false"], {
      cwd,
      stdio: ["inherit", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => resolve({ stdout, stderr, code: code ?? 1 }));
  });

  const outDir = path.join(cwd, DEFAULT_TYPE_VIEW_DIR);
  const manifest: unknown = await fs
    .readFile(path.join(outDir, TYPE_VIEW_MANIFEST), "utf8")
    .then(
      (text) => {
        try {
          return JSON.parse(text) as unknown;
        } catch (error) {
          if (!(error instanceof SyntaxError)) throw error;
          return [];
        }
      },
      () => [],
    );
  const views = new Map<string, string>();
  const manifestFiles = typeViewManifestSources(manifest);
  for (const item of manifestFiles) {
    if (typeof item !== "string" || !isFunSourceFile(item)) continue;
    const original = path.resolve(cwd, item);
    const relative = path.relative(cwd, original);
    if (relative.startsWith("..") || path.isAbsolute(relative)) continue;
    const generated = path.join(
      outDir,
      relative.replace(/\.funx?$/, original.endsWith(".funx") ? ".tsx" : ".ts"),
    );
    views.set(path.resolve(generated), original);
  }
  const cache = new Map<
    string,
    Promise<
      | {
          source: string;
          code: string;
          originalCode: string;
          map: TraceMap;
        }
      | undefined
    >
  >();
  const load = (generated: string, original: string) => {
    let pending = cache.get(generated);
    if (!pending) {
      pending = (async () => {
        try {
          const [source, code] = await Promise.all([
            fs.readFile(original, "utf8"),
            fs.readFile(generated, "utf8"),
          ]);
          const compiled = await Effect.runPromise(
            compileString(source, original, {
              ...fileCompileOptions(policy, cwd, original),
              sourcemap: true,
            }),
          );
          if (!compiled.map) return undefined;
          const api = new API();
          try {
            const retained = api.createSourceFile(
              generated,
              compiled.typescript,
            );
            try {
              if (
                rewriteRelativeImports(
                  compiled.typescript,
                  retained.sourceFile,
                  original,
                  generated,
                ) !== code
              )
                return undefined;
            } finally {
              retained.dispose();
            }
          } finally {
            api.close();
          }
          return {
            source,
            code,
            originalCode: compiled.typescript,
            map: new TraceMap(compiled.map.toString()),
          };
        } catch (error) {
          if (
            !isFileNotFoundError(error) &&
            !(error instanceof FunkScriptError)
          ) {
            throw error;
          }
          return undefined;
        }
      })();
      cache.set(generated, pending);
    }
    return pending;
  };
  const remap = async (text: string): Promise<string> => {
    const lines = text.split("\n");
    return (
      await Promise.all(
        lines.map(async (line) => {
          const match =
            /^(.*)\((\d+),(\d+)\): ((?:error|warning) TS\d+: .*)$/.exec(line);
          if (!match) return line;
          const generated = path.resolve(cwd, match[1]);
          const original = views.get(generated);
          if (!original) return line;
          const view = await load(generated, original);
          if (!view) return line;
          const lineIndex = Number(match[2]) - 1;
          const character = Number(match[3]) - 1;
          const generatedLines = view.code.split("\n");
          if (lineIndex < 0 || lineIndex >= generatedLines.length) return line;
          if (
            generatedLines[lineIndex] !==
            view.originalCode.split("\n")[lineIndex]
          )
            return line;
          const start =
            generatedLines
              .slice(0, lineIndex)
              .reduce((n, value) => n + value.length + 1, 0) + character;
          const token = /^[\w$]+/.exec(view.code.slice(start))?.[0] ?? "";
          const diagnostic = {
            start,
            length: token.length,
            message: match[4],
            position: { line: lineIndex, character },
          };
          const location = mapGeneratedDiagnosticLocation(
            diagnostic,
            path.relative(cwd, original),
            view.source,
            view.map,
            view.code,
          );
          return `${location.file}(${location.line},${location.column}): ${match[4]}`;
        }),
      )
    ).join("\n");
  };
  process.stdout.write(await remap(output.stdout));
  process.stderr.write(await remap(output.stderr));
  if (output.code === 0 && views.size > 0) {
    const checkResult = await Effect.runPromise(
      typeCheckFiles(Array.from(new Set(views.values())), { ...policy, cwd }),
    );
    if (!checkResult.success) {
      process.stderr.write(`${formatDiagnostics(checkResult.diagnostics)}\n`);
      return 1;
    }
  }
  return output.code;
}
