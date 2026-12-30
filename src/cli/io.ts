import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import fg from "fast-glob";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { text } from "node:stream/consumers";
import {
  isEffectOnlyFile,
  isPathPolicyEnabled,
  type FunkScriptProjectConfig,
} from "../compiler/project-config.js";
import { toErrorMessage } from "../errors.js";

export { readFile } from "../compiler/read-source-files.js";

export const writeFile = (filePath: string, content: string) =>
  Effect.tryPromise({
    try: async () => {
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      await fs.writeFile(filePath, content, "utf-8");
    },
    catch: (error: unknown) =>
      new Error(`Failed to write file '${filePath}': ${toErrorMessage(error)}`),
  });

export interface CompiledOutputOptions {
  outPath?: string | undefined;
  source: string;
  typescript: string;
  map?: { toString(): string } | undefined;
  sourcemap: boolean;
  bin: boolean;
  verb: "Built" | "Emitted";
}

/** Write compiled TS/TSX output, source maps, executable headers and permissions. */
export const writeCompiledOutput = ({
  outPath,
  source,
  typescript,
  map,
  sourcemap,
  bin,
  verb,
}: CompiledOutputOptions) =>
  Effect.gen(function* () {
    let tsCode = typescript;
    const isExecutable = bin || source.startsWith("#!");
    if (bin && !tsCode.startsWith("#!")) {
      tsCode = `#!/usr/bin/env bun\n${tsCode}`;
    }
    if (!outPath) {
      yield* Console.log(tsCode);
      return;
    }
    if (sourcemap && map) {
      const mapFileName = `${path.basename(outPath)}.map`;
      const mapPath = `${outPath}.map`;
      tsCode += `\n//# sourceMappingURL=${mapFileName}\n`;
      yield* writeFile(mapPath, map.toString());
      yield* Console.log(`✓ ${verb} ${mapPath}`);
    }
    yield* writeFile(outPath, tsCode);
    if (isExecutable) {
      yield* Effect.tryPromise({
        try: () => fs.chmod(outPath, 0o755),
        catch: (error: unknown) =>
          new Error(
            `Failed to set executable permissions on '${outPath}': ${toErrorMessage(error)}`,
          ),
      });
    }
    yield* Console.log(`✓ ${verb} ${outPath}`);
  });

export const findFunFiles = (dir: string) => findFormatFiles(dir, true);

export function scanFunFiles(dir: string) {
  return Effect.tryPromise({
    try: () => findFunFiles(dir),
    catch: (error: unknown) =>
      new Error(`Failed to scan files in '${dir}': ${toErrorMessage(error)}`),
  });
}

export const FUNKSCRIPT_CACHE_DIR = ".funkscript-cache";

const FORMATTER_IGNORES = [
  "**/node_modules/**",
  "**/.git/**",
  "**/.funkscript/**",
  `**/${FUNKSCRIPT_CACHE_DIR}/**`,
  "**/dist/**",
  "**/build/**",
  "**/coverage/**",
];

const SOURCE_AUDIT_IGNORED_DIRECTORIES = new Set([
  "node_modules",
  ".git",
  ".funkscript",
  FUNKSCRIPT_CACHE_DIR,
]);

export const findFormatFiles = async (
  target: string,
  isDirectory: boolean,
): Promise<string[]> => {
  const pattern = isDirectory ? "**/*.{fun,funx}" : target;
  const matches = await fg.glob(pattern, {
    ...(isDirectory ? { cwd: target } : {}),
    onlyFiles: true,
    dot: false,
    ignore: FORMATTER_IGNORES,
  });
  return matches
    .filter((file) => /\.funx?$/i.test(file))
    .map((file) => (isDirectory ? path.join(target, file) : file));
};

export const readStdin = (): Promise<string> => text(process.stdin);

/** Audit source paths for standalone JS/TS, including declarations and symlinks. */
const findNonFunkScriptSources = async (
  targets: string[],
): Promise<string[]> => {
  const found = new Set<string>();
  const visitedDirectories = new Set<string>();
  const visit = async (target: string): Promise<void> => {
    const stat = await fs.stat(target);
    if (stat.isDirectory()) {
      const real = await fs.realpath(target);
      if (visitedDirectories.has(real)) return;
      visitedDirectories.add(real);
      const entries = await fs.readdir(target, { withFileTypes: true });
      for (const entry of entries) {
        if (SOURCE_AUDIT_IGNORED_DIRECTORIES.has(entry.name)) continue;
        await visit(path.join(target, entry.name));
      }
    } else if (stat.isFile()) {
      const real = await fs.realpath(target);
      if (
        /\.(?:[cm]?[jt]s|[jt]sx|as)$/i.test(target) ||
        /\.(?:[cm]?[jt]s|[jt]sx|as)$/i.test(real)
      )
        found.add(target);
    }
  };
  for (const target of targets) await visit(target);
  return [...found].sort();
};

export const checkNoTsPaths = (
  targets: string[],
  effectOnly = false,
  ownedOutputs?: ReadonlyMap<string, string>,
  quiet = false,
  projectPolicy: FunkScriptProjectConfig = {},
) =>
  Effect.gen(function* () {
    const files = yield* Effect.tryPromise({
      try: () => findNonFunkScriptSources(targets),
      catch: (error: unknown) =>
        new Error(`Cannot audit source paths: ${toErrorMessage(error)}`),
    });
    const candidates = effectOnly
      ? files.filter(
          (file) =>
            isEffectOnlyFile(projectPolicy, process.cwd(), file) ||
            isPathPolicyEnabled(projectPolicy.noTs, process.cwd(), file),
        )
      : files;
    const rejected: string[] = [];
    for (const file of candidates) {
      const expected = ownedOutputs?.get(path.resolve(file));
      if (
        expected !== undefined &&
        (yield* Effect.promise(() =>
          fs.readFile(file, "utf8").catch(() => undefined),
        )) === expected
      )
        continue;
      rejected.push(file);
    }
    if (rejected.length) {
      process.exitCode = 1;
      if (!quiet)
        for (const file of rejected)
          yield* Console.error(
            `${file}: error: JavaScript, TypeScript and AssemblyScript source files are disabled by ${effectOnly ? "project policy" : "--no-ts"}; write this code in FunkScript`,
          );
      return false;
    }
    return true;
  });
