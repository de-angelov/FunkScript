import "../bun-compat.js";
import * as Effect from "effect/Effect";
import type { BuildOptions, Plugin, PluginBuild } from "esbuild";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { compileString } from "../compiler.js";
import { loadProjectConfig } from "../compiler/project-config.js";
import { TypeView, type TypeViewOptions } from "./type-view.js";
import {
  createServerBoundary,
  type ServerBoundaryOptions,
} from "./server-boundary.js";
import {
  appendInlineSourceMap,
  appendMainRunner,
  createLazyTypeView,
  formatServerBoundaryError,
  resolveCompanionFunFile,
  resolvePluginCompileOptions,
  shouldProcessFile,
} from "./shared.js";

export { TypeView, type ServerBoundaryOptions, type TypeViewOptions };

export interface EsbuildPluginOptions {
  /** Reject raw TypeScript escapes in compiled FunkScript modules. */
  noTs?: boolean;
  noGlobalThis?: boolean;
  barePipelines?: boolean;
  noDeepDestructure?: boolean;
  maxDestructureDepth?: number;
  maxMatchDepth?: number;
  allowEarlyReturns?: boolean;
  /** Working directory for resolving project configs and files. Defaults to process.cwd(). */
  cwd?: string;
  /** Filter pattern for onResolve/onLoad. Defaults to /\.funx?$/ */
  filter?: RegExp;
  /** Filter pattern(s) for files to include. */
  include?: string | RegExp | readonly (string | RegExp)[];
  /** Filter pattern(s) for files to exclude. */
  exclude?: string | RegExp | readonly (string | RegExp)[];
  /** Whether to generate sourcemaps. Defaults to true. */
  sourcemap?: boolean;
  /** Whether to resolve .js imports to companion .fun or .funx files. Defaults to true. */
  resolveJsToFun?: boolean;
  /** Generate a disk-backed type view for external tools and IDEs. */
  types?: TypeViewOptions;
  /** Compile-time server/client boundary enforcement. */
  serverBoundary?: boolean | ServerBoundaryOptions;
  /** Preloaded virtual sources map (filename -> content). */
  virtualSources?: Map<string, string>;
  /** Automatically append the Effect / main runner snippet to the entry file. */
  runMain?: boolean;
  /** Whether building an executable (also appends the main runner snippet). */
  executable?: boolean;
  /** Explicit entry file for runMain insertion (defaults to the first compiled module). */
  entryFile?: string;
}

function isEsbuildEntry(
  filename: string,
  cwd: string,
  entryFile: string | undefined,
  entryPoints: BuildOptions["entryPoints"] | undefined,
): boolean {
  if (entryFile) {
    return filename === path.resolve(cwd, entryFile);
  }
  if (!entryPoints) {
    return false;
  }
  const entries = Array.isArray(entryPoints)
    ? entryPoints.map((entry) => (typeof entry === "string" ? entry : entry.in))
    : Object.values(entryPoints);
  return entries.some((entry) => filename === path.resolve(cwd, entry));
}

/**
 * Official esbuild plugin for FunkScript (.fun) and FunX (.funx) compilation.
 * Provides on-the-fly compilation to TypeScript, automatic companion resolution,
 * server/client boundary enforcement, and TypeView .d.ts generation.
 */
export function funkscriptEsbuildPlugin(
  options: EsbuildPluginOptions = {},
): Plugin {
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const projectPolicy = loadProjectConfig(cwd);
  const filter = options.filter ?? /\.funx?$/;
  const resolveJsToFun = options.resolveJsToFun ?? true;

  const typeView = createLazyTypeView(cwd, options.types);

  return {
    name: "funkscript-esbuild",
    async setup(build: PluginBuild) {
      if (options.types) {
        await typeView.ensure();
      }

      const violatesServerBoundary = createServerBoundary(
        options.serverBoundary,
      );
      build.onResolve({ filter: /.*/ }, async (args) => {
        const specifier = args.path;
        if (violatesServerBoundary(specifier, args.importer)) {
          return {
            errors: [
              {
                text: formatServerBoundaryError(
                  "funkscript-esbuild",
                  "funkscriptEsbuildPlugin",
                  specifier,
                  args.importer,
                ),
              },
            ],
          };
        }

        if (!specifier.startsWith(".") && !path.isAbsolute(specifier)) {
          return undefined;
        }

        const resolveDir =
          args.resolveDir ||
          (args.importer ? path.dirname(args.importer) : cwd);
        const target = path.isAbsolute(specifier)
          ? specifier
          : path.resolve(resolveDir, specifier);

        // If direct .fun / .funx
        if (/\.funx?$/.test(target) && filter.test(target)) {
          return { path: target };
        }

        // If resolveJsToFun is enabled, check companion .fun/.funx
        if (resolveJsToFun) {
          const companion = await resolveCompanionFunFile(target);
          if (companion) {
            return { path: companion };
          }
        }

        return undefined;
      });

      build.onLoad({ filter }, async (args) => {
        const filename = path.resolve(args.path);

        if (!shouldProcessFile(filename, options.include, options.exclude)) {
          return undefined;
        }

        const source =
          options.virtualSources?.get(filename) ??
          (await fs.readFile(filename, "utf8"));

        const sourcemap =
          options.sourcemap ??
          (build.initialOptions.sourcemap !== false &&
            build.initialOptions.sourcemap !== undefined);

        const result = await Effect.runPromise(
          compileString(source, filename, {
            ...resolvePluginCompileOptions(
              options,
              projectPolicy,
              cwd,
              filename,
              sourcemap,
            ),
            virtualSources: options.virtualSources,
          }),
        );

        if (options.types) {
          await typeView.update(filename);
        }

        let contents = result.typescript;
        const isEntry = isEsbuildEntry(
          filename,
          cwd,
          options.entryFile,
          build.initialOptions.entryPoints,
        );
        if ((options.runMain || options.executable) && isEntry) {
          contents = appendMainRunner(contents);
        }
        const rawMap = result.sourcemap ?? result.map;
        if (sourcemap && rawMap) {
          contents = appendInlineSourceMap(contents, rawMap);
        }

        return {
          contents,
          loader: filename.endsWith(".funx") ? "tsx" : "ts",
          resolveDir: path.dirname(filename),
        };
      });
    },
  };
}

export default funkscriptEsbuildPlugin;
