import * as Effect from "effect/Effect";
import * as path from "node:path";
import { createFilter, type Plugin } from "vite";
import { compileString } from "../compiler.js";
import {
  isEffectOnlyFile,
  isPathPolicyEnabled,
  loadProjectConfig,
  type FunScriptProjectConfig,
} from "../compiler/project-config.js";
import { TypeScriptCompilationContext } from "../compiler/typescript-context.js";
import { TypeView, type TypeViewOptions } from "./type-view.js";
import {
  createServerBoundary,
  type ServerBoundaryOptions,
} from "./server-boundary.js";

export type { ServerBoundaryOptions } from "./server-boundary.js";

export interface FunscriptPluginOptions {
  /** Reject raw TypeScript escapes in compiled FunkScript modules. */
  noTs?: boolean;
  noGlobalThis?: boolean;
  barePipelines?: boolean;
  noDeepDestructure?: boolean;
  maxDestructureDepth?: number;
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
export function funscriptPlugin(options: FunscriptPluginOptions = {}): Plugin {
  const filter = createFilter(
    options.include ?? [/\.fun$/, /\.funx$/],
    options.exclude,
  );

  let typeView: TypeView | undefined;
  let policyRoot = process.cwd();
  let projectPolicy: FunScriptProjectConfig = {};
  let policyLoaded = false;
  const context = new TypeScriptCompilationContext(
    path.resolve("__funscript_vite__.fun"),
  );
  return {
    name: "vite-plugin-funscript",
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

    async resolveId(source, importer, resolveOptions) {
      if (
        !resolveOptions?.ssr &&
        createServerBoundary(options.serverBoundary)(source, importer)
      ) {
        throw new Error(
          `[vite-plugin-funscript] Server module '${source}' cannot be imported into client module '${importer}'. FunkScript enforces strict server/client boundary separation. To permit framework bridge modules (e.g. route loaders), configure 'serverBoundary.allowedImporters' in funscriptPlugin().`,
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
      const res = await Effect.runPromise(
        compileString(code, cleanId, {
          preserveFunImports: true,
          noTs:
            options.noTs ||
            isPathPolicyEnabled(projectPolicy.noTs, policyRoot, cleanId),
          noGlobalThis:
            options.noGlobalThis ||
            isPathPolicyEnabled(
              projectPolicy.noGlobalThis,
              policyRoot,
              cleanId,
            ),
          barePipelines:
            options.barePipelines ||
            isPathPolicyEnabled(
              projectPolicy.barePipelines,
              policyRoot,
              cleanId,
            ),
          noDeepDestructure:
            options.noDeepDestructure ||
            isPathPolicyEnabled(
              projectPolicy.noDeepDestructure,
              policyRoot,
              cleanId,
            ),
          maxDestructureDepth:
            options.maxDestructureDepth ?? projectPolicy.maxDestructureDepth,
          allowEarlyReturns:
            options.allowEarlyReturns ||
            isPathPolicyEnabled(
              projectPolicy.allowEarlyReturns,
              policyRoot,
              cleanId,
            ),
          effectOnly: isEffectOnlyFile(projectPolicy, policyRoot, cleanId),
          effectOnlyDirectories: projectPolicy.effectOnly,
          policyRoot,
          sourcemap: options.sourcemap ?? true,
          context,
        }),
      );

      const rawMap = res.sourcemap ?? res.map;
      return {
        code: res.typescript,
        map: rawMap
          ? {
              version: rawMap.version,
              file: rawMap.file,
              sources: rawMap.sources,
              sourcesContent: rawMap.sourcesContent?.map((s) => s ?? ""),
              names: rawMap.names,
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

export const funscript = funscriptPlugin;
export default funscriptPlugin;
