import { relative, resolve } from "node:path";
import ts from "typescript";

const root = resolve(import.meta.dirname, "..");
const runtimeHelpers = ["runtime", "js", "record", "callback"];

export function collectPlaygroundTypes() {
  const options = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strict: true,
    skipLibCheck: true,
    preserveSymlinks: true,
    types: [],
    declaration: true,
    emitDeclarationOnly: true,
  };
  const moduleEntries = Object.fromEntries(
    [
      "effect",
      "ts-pattern",
      "mutative",
      "react",
      "react/jsx-runtime",
      "csstype",
    ].map((name) => {
      const entry = ts.resolveModuleName(
        name,
        resolve(root, "package.json"),
        options,
        ts.sys,
      ).resolvedModule;
      if (!entry || !/\.d\.[cm]?ts$/.test(entry.resolvedFileName)) {
        throw new Error(`Missing playground declarations for ${name}`);
      }
      return [name, entry.resolvedFileName];
    }),
  );
  const helperFiles = runtimeHelpers.map((name) =>
    resolve(root, "src", "interop", `${name}.ts`),
  );
  const program = ts.createProgram(
    [...Object.values(moduleEntries), ...helperFiles],
    options,
  );
  // Keep the relative declaration imports intact in Monaco's virtual filesystem.
  const virtualPath = (file) =>
    `file:///${relative(root, file).replaceAll("\\", "/")}`;

  const libs = {};
  for (const file of program.getSourceFiles()) {
    if (file.isDeclarationFile && !program.isSourceFileDefaultLibrary(file)) {
      libs[virtualPath(file.fileName)] = file.text;
    }
  }
  const paths = Object.fromEntries(
    Object.entries(moduleEntries).map(([name, file]) => [
      name,
      [virtualPath(file)],
    ]),
  );
  // Monaco uses Node-style resolution without package export maps.
  paths["effect/*"] = [
    virtualPath(resolve(root, "node_modules/effect/dist/*.d.ts")),
  ];

  for (const [index, file] of helperFiles.entries()) {
    const name = `funkscript/${runtimeHelpers[index]}`;
    program.emit(program.getSourceFile(file), (output, text) => {
      const path = virtualPath(output);
      libs[path] = text;
      paths[name] = [path];
    });
  }

  return { paths, libs };
}
