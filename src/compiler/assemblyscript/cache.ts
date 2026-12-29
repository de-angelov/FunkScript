import type { AsDeclaration } from "../../ast/types.js";
import type { KernelAnalysis } from "./analysis.js";
import type { AscModule } from "./loader.js";

export type PreparedKernel = Omit<KernelAnalysis, "transformed"> & {
  binary: string;
};
const prepared = new WeakMap<AsDeclaration, PreparedKernel>();

export function rememberKernel(decl: AsDeclaration, kernel: PreparedKernel) {
  prepared.set(decl, kernel);
}

export function preparedKernel(decl: AsDeclaration) {
  return prepared.get(decl);
}

/** Compilers loaded from different projects can target different ABIs. */
const binaries = new WeakMap<AscModule, Map<string, string>>();
export function binaryCache(
  compiler: AscModule,
  options: object,
  source: string,
) {
  let entries = binaries.get(compiler);
  if (!entries) {
    entries = new Map<string, string>();
    binaries.set(compiler, entries);
  }
  const key = JSON.stringify([options, source]);
  const cache = entries;
  return {
    get: () => cache.get(key),
    set(binary: string) {
      if (cache.size >= 64 && !cache.has(key))
        cache.delete(cache.keys().next().value!);
      cache.set(key, binary);
    },
  };
}
