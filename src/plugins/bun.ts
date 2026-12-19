import "../bun-compat.js";
import * as Effect from "effect/Effect";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { compileString } from "../compiler.js";
import { loadProjectConfig } from "../compiler/project-config.js";
import { TypeScriptCompilationContext } from "../compiler/typescript-context.js";
import { isFileNotFoundError } from "../errors.js";
import { FUNKSCRIPT_VERSION } from "../version.js";
import { TypeView, type TypeViewOptions } from "./type-view.js";
import {
  isServerBoundaryEnabled,
  createServerBoundary,
  type ServerBoundaryOptions,
} from "./server-boundary.js";
import {
  appendInlineSourceMap,
  appendMainRunner,
  assertServerBoundary,
  createLazyTypeView,
  resolveCompanionFunFileSync,
  resolvePluginCompileOptions,
  shouldProcessFile,
} from "./shared.js";

export { TypeView, type TypeViewOptions };

export type { ServerBoundaryOptions } from "./server-boundary.js";

export interface BunPluginOptions {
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
  /**
   * Filter pattern for files to compile.
   * Defaults to /\.funx?$/
   */
  filter?: RegExp;
  /**
   * Filter pattern(s) for files to include.
   */
  include?: string | RegExp | readonly (string | RegExp)[];
  /**
   * Filter pattern(s) for files to exclude.
   */
  exclude?: string | RegExp | readonly (string | RegExp)[];
  /**
   * Whether to generate sourcemaps.
   * Defaults to true.
   */
  sourcemap?: boolean;
  /**
   * Whether to resolve .js imports to .fun or .funx files when a companion exists.
   * Defaults to true.
   */
  resolveJsToFun?: boolean;
  /** Generate a disk-backed type view for tools outside Bun. */
  types?: TypeViewOptions;
  /**
   * Compile-time server/client boundary enforcement.
   * When enabled, prevents server-only modules from accidentally leaking into client-side bundles.
   * Defaults to false.
   */
  serverBoundary?: boolean | ServerBoundaryOptions;
  /** Automatically append the Effect / main runner snippet to the entry file. */
  runMain?: boolean;
  /** Whether building an executable (also appends the main runner snippet). */
  executable?: boolean;
  /** Explicit entry file for runMain insertion (defaults to the first compiled module). */
  entryFile?: string;
}

export interface BunPluginBuilder {
  onLoad(
    args: { filter: RegExp; namespace?: string },
    callback: (args: { path: string; namespace: string; loader: string }) =>
      | {
          contents?: string;
          loader?:
            | "js"
            | "jsx"
            | "ts"
            | "tsx"
            | "json"
            | "toml"
            | "text"
            | "wasm"
            | "napi";
          exports?: Record<string, unknown>;
        }
      | Promise<
          | {
              contents?: string;
              loader?:
                | "js"
                | "jsx"
                | "ts"
                | "tsx"
                | "json"
                | "toml"
                | "text"
                | "wasm"
                | "napi";
              exports?: Record<string, unknown>;
            }
          | undefined
        >,
  ): void;
  onResolve(
    args: { filter: RegExp; namespace?: string },
    callback: (args: {
      path: string;
      importer: string;
      namespace: string;
      resolveDir: string;
    }) =>
      | { path?: string; namespace?: string; external?: boolean }
      | undefined
      | Promise<
          { path?: string; namespace?: string; external?: boolean } | undefined
        >,
  ): void;
  config?: unknown;
}

export interface BunPlugin {
  name: string;
  setup(build: BunPluginBuilder): void | Promise<void>;
}

/**
 * Bun runtime loader plugin for FunkScript and FunX (.fun, .funx) compilation.
 * Compiles FunkScript in-memory directly to TypeScript for Bun's JavaScriptCore runtime,
 * with full parity to the Vite plugin (TypeView .d.ts generation, server boundaries, and resolution).
 */
export function funkscriptBunPlugin(options: BunPluginOptions = {}): BunPlugin {
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const projectPolicy = loadProjectConfig(cwd);
  const filter = options.filter ?? /\.funx?$/;
  const resolveJsToFun = options.resolveJsToFun ?? true;
  const context = new TypeScriptCompilationContext(
    path.resolve(cwd, "__funkscript_bun__.fun"),
  );
  const typeView = createLazyTypeView(cwd, options.types);

  return {
    name: "bun-plugin-funkscript",
    async setup(build: BunPluginBuilder) {
      if (options.types) {
        await typeView.ensure();
      }

      const violatesServerBoundary = createServerBoundary(
        options.serverBoundary,
      );
      if (isServerBoundaryEnabled(options.serverBoundary) || resolveJsToFun) {
        build.onResolve({ filter: /.*/ }, (args) => {
          assertServerBoundary(
            "bun-plugin-funkscript",
            "funkscriptBunPlugin",
            violatesServerBoundary,
            args.path,
            args.importer,
          );

          if (!resolveJsToFun) {
            return undefined;
          }
          if (!args.path.endsWith(".js") && !args.path.endsWith(".jsx")) {
            return undefined;
          }
          if (!args.path.startsWith(".") && !path.isAbsolute(args.path)) {
            return undefined;
          }
          const dir = args.importer
            ? path.dirname(args.importer)
            : args.resolveDir || cwd;
          const target = path.isAbsolute(args.path)
            ? args.path
            : path.resolve(dir, args.path);
          const companion = resolveCompanionFunFileSync(target);
          return companion ? { path: companion } : undefined;
        });
      }

      build.onLoad({ filter }, async (args) => {
        if (!shouldProcessFile(args.path, options.include, options.exclude)) {
          return undefined;
        }

        let text: string;
        if (typeof Bun !== "undefined" && typeof Bun.file === "function") {
          text = await Bun.file(args.path).text();
        } else {
          text = await fs.promises.readFile(args.path, "utf-8");
        }

        const isFunx = args.path.endsWith(".funx");
        const loader = isFunx ? "tsx" : "ts";

        const compileOptions = resolvePluginCompileOptions(
          options,
          projectPolicy,
          cwd,
          args.path,
        );

        const cacheEnabled =
          !options.types && process.env.FUNKSCRIPT_NO_CACHE !== "1";
        let cachePath: string | undefined;
        let cachedTypescript: string | undefined;
        if (cacheEnabled) {
          const cacheKey = createHash("sha256")
            .update(FUNKSCRIPT_VERSION)
            .update("\0")
            .update(args.path)
            .update("\0")
            .update(JSON.stringify(compileOptions))
            .update("\0")
            .update(text)
            .digest("hex");
          cachePath = path.join(
            cwd,
            ".funkscript",
            "bun-cache",
            `${cacheKey}.json`,
          );
          try {
            const raw = await fs.promises.readFile(cachePath, "utf8");
            const parsed = JSON.parse(raw) as { typescript?: unknown };
            if (typeof parsed.typescript === "string") {
              cachedTypescript = parsed.typescript;
            }
          } catch (error) {
            if (
              !isFileNotFoundError(error) &&
              !(error instanceof SyntaxError)
            ) {
              throw error;
            }
          }
        }

        let contents: string;
        if (cachedTypescript !== undefined) {
          contents = cachedTypescript;
        } else {
          const res = await Effect.runPromise(
            compileString(text, args.path, {
              ...compileOptions,
              context,
            }),
          );
          contents = res.typescript;
          const rawMap = res.sourcemap ?? res.map;
          if (compileOptions.sourcemap && rawMap) {
            contents = appendInlineSourceMap(contents, rawMap);
          }
          if (cachePath) {
            try {
              await fs.promises.mkdir(path.dirname(cachePath), {
                recursive: true,
              });
              await fs.promises.writeFile(
                cachePath,
                JSON.stringify({ typescript: contents }),
                "utf8",
              );
            } catch (error) {
              const code = (error as NodeJS.ErrnoException | undefined)?.code;
              if (code !== "EROFS" && code !== "EACCES" && code !== "EPERM") {
                throw error;
              }
            }
          }
        }

        if (options.types) {
          await typeView.update(args.path);
        }
        const isEntry = options.entryFile
          ? path.resolve(cwd, args.path) ===
            path.resolve(cwd, options.entryFile)
          : typeof process !== "undefined" &&
            Boolean(process.argv?.[1]) &&
            path.resolve(cwd, args.path) === path.resolve(cwd, process.argv[1]);
        const shouldRunMain =
          options.runMain ||
          options.executable ||
          (options.runMain !== false &&
            typeof process !== "undefined" &&
            process.argv?.[1] &&
            path.resolve(cwd, args.path) ===
              path.resolve(cwd, process.argv[1]));
        if (shouldRunMain && isEntry) {
          contents = appendMainRunner(contents);
        }

        return {
          contents,
          loader,
        };
      });
    },
  };
}

type BunGlobal = {
  file: (path: string) => { text: () => Promise<string> };
  plugin: (plugin: unknown) => void;
};
declare const Bun: BunGlobal | undefined;

export const bunPlugin = funkscriptBunPlugin;
export default funkscriptBunPlugin;
