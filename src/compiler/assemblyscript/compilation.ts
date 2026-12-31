import type { AsDeclaration } from "../../ast/types.js";
import { FunkScriptError } from "../../errors.js";
import { loadAssemblyScriptCompiler } from "./loader.js";
import { analyzeKernel } from "./analysis.js";
import { binaryCache, rememberKernel } from "../../assemblyscript/cache.js";
import { kernelSource } from "./helpers.js";

export async function prepareAssemblyScript(
  decl: AsDeclaration,
  sourcePath?: string,
): Promise<void> {
  const analysis = analyzeKernel(decl);
  try {
    const asc = await loadAssemblyScriptCompiler(decl.span, sourcePath);
    const options = {
      optimizeLevel: 3,
      runtime: "stub",
      exportRuntime: true,
      enable: ["simd"],
    };
    const compileSource = kernelSource(analysis);
    const cache = binaryCache(asc, options, compileSource);
    let binary = cache.get();
    if (!binary) {
      const result = await asc.compileString(compileSource, options);
      if (result.error || !result.binary) {
        const detail = result.stderr.toString();
        const location = /(?:input|stdin)\.ts\((\d+),(\d+)\)/.exec(detail);
        if (location && decl.codeStart) {
          const line = Number(location[1]);
          const column = Number(location[2]);
          const lines = decl.code.split("\n");
          const lineText = lines[line - 1];
          if (
            line >= 1 &&
            lineText !== undefined &&
            column >= 1 &&
            column <= lineText.length + 1
          ) {
            const preceding = lines
              .slice(0, line - 1)
              .reduce((sum, part) => sum + part.length + 1, 0);
            const start = {
              offset: decl.codeStart.offset + preceding + column - 1,
              line: decl.codeStart.line + line - 1,
              column: line === 1 ? decl.codeStart.column + column - 1 : column,
            };
            throw new FunkScriptError(
              `AssemblyScript compilation failed: ${detail}`,
              {
                start,
                end: {
                  ...start,
                  offset: start.offset + 1,
                  column: start.column + 1,
                },
              },
            );
          }
        }
        throw new Error(detail);
      }
      const wasm = (
        globalThis as unknown as { WebAssembly?: typeof WebAssembly }
      ).WebAssembly;
      if (!wasm) {
        throw new Error(
          "WebAssembly is not supported in the current environment",
        );
      }
      const imports: { module: string; name: string; kind: string }[] =
        wasm.Module.imports(new wasm.Module(result.binary));
      if (
        imports.some(
          (i) =>
            i.module !== "env" || i.name !== "abort" || i.kind !== "function",
        )
      )
        throw new Error("AssemblyScript kernel has unsupported imports");
      binary = Buffer.from(result.binary).toString("base64");
      cache.set(binary);
    }
    const {
      classes,
      signatures,
      kernelUsesHeapOrSimd,
      arrayElemTypes,
      allTuples,
    } = analysis;
    rememberKernel(decl, {
      binary,
      classes,
      signatures,
      kernelUsesHeapOrSimd,
      arrayElemTypes,
      allTuples,
    });
  } catch (cause) {
    if (cause instanceof FunkScriptError) throw cause;
    throw new FunkScriptError(
      `AssemblyScript compilation failed: ${String(cause)}`,
      decl.span,
    );
  }
}
