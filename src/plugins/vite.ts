import "../bun-compat.js";
import * as Effect from "effect/Effect";
import * as path from "node:path";
import { createFilter, type Plugin } from "vite";
import { compileString } from "../compiler.js";
import {
  loadProjectConfig,
  type FunkScriptProjectConfig,
} from "../compiler/project-config.js";
import { TypeScriptCompilationContext } from "../compiler/typescript-context.js";
import { TypeView, type TypeViewOptions } from "./type-view.js";
import {
  createServerBoundary,
  type ServerBoundaryOptions,
} from "./server-boundary.js";
import { assertServerBoundary, resolvePluginCompileOptions } from "./shared.js";

export type { ServerBoundaryOptions } from "./server-boundary.js";

export interface FunkScriptPluginOptions {
  /** Reject raw TypeScript escapes in compiled FunkScript modules. */
  noTs?: boolean;
  noGlobalThis?: boolean;
  barePipelines?: boolean;
  noDeepDestructure?: boolean;
  maxDestructureDepth?: number;
  maxMatchDepth?: number;
  allowEarlyReturns?: boolean;
  /**
   * Filter pattern(s) for files to include. Defaults to [/\.fun$/, /\.funx$/].
   */
  include?: string | RegExp | readonly (string | RegExp)[];
  /**
   * Filter pattern(s) for files to exclude.
   */
  exclude?: string | RegExp | readonly (string | RegExp)[];
  /**
   * Whether to generate source maps. Defaults to true.
   */
  sourcemap?: boolean;
  /** Generate a disk-backed type view for tools outside Vite. */
  types?: TypeViewOptions;
  /**
   * Compile-time server/client boundary enforcement.
   * When enabled, prevents server-only modules from accidentally leaking into client-side bundles.
   * Defaults to false.
   */
  serverBoundary?: boolean | ServerBoundaryOptions;
}

/**
 * Vite & Vitest plugin for FunkScript and FunX (.fun, .funx) compilation.
 */
export function funkscriptPlugin(
  options: FunkScriptPluginOptions = {},
): Plugin {
  const filter = createFilter(
    options.include ?? [/\.fun$/, /\.funx$/],
    options.exclude,
  );

  const violatesServerBoundary = createServerBoundary(options.serverBoundary);
  let typeView: TypeView | undefined;
  let policyRoot = process.cwd();
  let projectPolicy: FunkScriptProjectConfig = {};
  let policyLoaded = false;
  const context = new TypeScriptCompilationContext(
    path.resolve("__funkscript_vite__.fun"),
  );
  async function compile(code: string, filename: string) {
    const result = await Effect.runPromise(
      compileString(code, filename, {
        ...resolvePluginCompileOptions(
          options,
          projectPolicy,
          policyRoot,
          filename,
        ),
        context,
      }),
    );
    return { code: result.typescript, map: result.sourcemap ?? result.map };
  }

  type CachedTransform = {
    source: string;
    output: ReturnType<typeof compile>;
  };
  let buildTransforms: Map<string, CachedTransform> | undefined;

  return {
    name: "vite-plugin-funkscript",
    enforce: "pre",

    async config(config) {
      const rootDir = path.resolve(config.root ?? process.cwd());
      policyRoot = rootDir;
      projectPolicy = loadProjectConfig(rootDir);
      policyLoaded = true;
      if (options.types) {
        typeView = new TypeView(rootDir, options.types);
        await typeView.generate();
      }
      return {
        resolve: {
          extensions: [
            ...(config.resolve?.extensions ?? [
              ".mjs",
              ".js",
              ".mts",
              ".ts",
              ".jsx",
              ".tsx",
              ".json",
            ]),
            ".fun",
            ".funx",
          ],
        },
        esbuild: {
          include: /\.[jt]sx?$|\.funx?$/,
          loader: "tsx",
        },
      };
    },

    configResolved(config) {
      buildTransforms =
        config.command === "build" && !config.build.watch
          ? new Map()
          : undefined;
    },

    buildStart() {
      buildTransforms?.clear();
    },

    closeBundle() {
      buildTransforms?.clear();
    },

    async resolveId(source, importer, resolveOptions) {
      if (!resolveOptions?.ssr) {
        assertServerBoundary(
          "vite-plugin-funkscript",
          "funkscriptPlugin",
          violatesServerBoundary,
          source,
          importer,
        );
      }

      if (
        !importer ||
        !source.endsWith(".js") ||
        (!source.startsWith(".") && !path.isAbsolute(source))
      )
        return null;
      const existing = await this.resolve(source, importer, {
        ...resolveOptions,
        skipSelf: true,
      });
      if (existing) return existing;
      for (const extension of [".ts", ".tsx", ".fun", ".funx"]) {
        const resolved = await this.resolve(
          source.slice(0, -3) + extension,
          importer,
          { ...resolveOptions, skipSelf: true },
        );
        if (resolved) return resolved;
      }
      return null;
    },

    configureServer(server) {
      if (!typeView) return;
      const view = typeView;
      let pending = Promise.resolve();
      const enqueue = (work: () => Promise<void>) => {
        pending = pending.then(work).catch((error: unknown) => {
          const message =
            error instanceof Error ? error.message : String(error);
          server.config.logger.error(`FunkScript type view: ${message}`);
        });
      };
      const update = (file: string) => {
        if (/\.funx?$/.test(file)) enqueue(() => view.refresh(file));
      };
      const remove = (file: string) => {
        if (/\.funx?$/.test(file)) enqueue(() => view.forget(file));
      };
      server.watcher
        .on("add", update)
        .on("change", update)
        .on("unlink", remove);
    },

    async transform(code: string, id: string) {
      const [cleanPath] = id.split("?");
      const cleanId = cleanPath.split("#")[0];

      if (!cleanId.endsWith(".fun") && !cleanId.endsWith(".funx")) {
        return null;
      }

      if (!filter(cleanId)) {
        return null;
      }

      if (!policyLoaded) {
        projectPolicy = loadProjectConfig(policyRoot);
        policyLoaded = true;
      }
      // Route frameworks can load the same source with multiple query IDs.
      // Only share exact source matches within a single non-watch build.
      const cached = buildTransforms?.get(cleanId);
      const entry =
        cached?.source === code
          ? cached
          : { source: code, output: compile(code, cleanId) };
      if (buildTransforms && entry !== cached)
        buildTransforms.set(cleanId, entry);
      const result = await entry.output.catch((error: unknown) => {
        if (buildTransforms?.get(cleanId) === entry)
          buildTransforms.delete(cleanId);
        throw error;
      });
      const rawMap = result.map;
      return {
        code: result.code,
        map: rawMap
          ? {
              version: rawMap.version,
              file: rawMap.file,
              sources: [...rawMap.sources],
              sourcesContent: rawMap.sourcesContent?.map((s) => s ?? ""),
              names: [...rawMap.names],
              mappings: rawMap.mappings,
            }
          : null,
      };
    },

    handleHotUpdate(ctx) {
      const [cleanPath] = ctx.file.split("?");
      const cleanFile = cleanPath.split("#")[0];
      if (cleanFile.endsWith(".fun") || cleanFile.endsWith(".funx")) {
        return ctx.modules;
      }
    },
  };
}

export default funkscriptPlugin;
