import { API, ModuleKind, ScriptTarget } from "typescript71/sync";

/** Exercise real CommonJS imports with the calling suite's module resolution. */
export function evalCommonJs(
  code: string,
  load: (id: string) => unknown,
): Record<string, any> {
  const js = new API().transpileModule(code, {
    compilerOptions: {
      module: ModuleKind.CommonJS,
      target: ScriptTarget.ES2022,
    },
  }).outputText;
  const module = { exports: {} };
  const run = new Function("exports", "require", "module", js);
  run(module.exports, load, module);
  return module.exports;
}
