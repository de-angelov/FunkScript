import * as path from "node:path";

/** Plan all writes before building, preserving the source tree under outDir. */
export function planBuildOutputs(
  files: readonly string[],
  roots: readonly string[],
  options: {
    cwd: string;
    out?: string | undefined;
    outDir?: string | undefined;
  },
): Map<string, string> {
  const absoluteFiles = files.map((file) => path.resolve(options.cwd, file));
  const directories = [
    ...roots.map((root) => path.resolve(options.cwd, root)),
    ...absoluteFiles.map((file) => path.dirname(file)),
  ];
  const first = directories[0] ?? options.cwd;
  const parts = directories.slice(1).reduce((common, directory) => {
    const next = directory.split(path.sep);
    let i = 0;
    while (i < common.length && i < next.length && common[i] === next[i]) i++;
    return common.slice(0, i);
  }, first.split(path.sep));
  const commonRoot = parts.join(path.sep) || path.parse(first).root;
  const result = new Map<string, string>();
  const destinations = new Map<string, string>();
  for (let i = 0; i < files.length; i++) {
    const sourceFile = files[i];
    const file = absoluteFiles[i];
    if (!sourceFile || !file) continue;
    const extension = file.endsWith(".funx") ? ".tsx" : ".ts";
    let output: string;
    if (options.out && files.length === 1) {
      output = options.out;
    } else if (options.outDir) {
      output = path.join(
        options.outDir,
        path.relative(commonRoot, file).replace(/\.funx?$/, extension),
      );
    } else {
      output = file.replace(/\.funx?$/, extension);
    }
    const destination = path.resolve(options.cwd, output);
    const previous = destinations.get(destination);
    if (previous || absoluteFiles.includes(destination))
      throw new Error(
        `Build output collision at '${destination}': ${previous ?? destination}, ${file}`,
      );
    destinations.set(destination, file);
    result.set(sourceFile, destination);
  }
  return result;
}
