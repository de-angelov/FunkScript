import * as fsSync from "node:fs";
import * as fs from "node:fs/promises";
import {
  isEffectOnlyFile,
  isPathPolicyEnabled,
  type FunkScriptProjectConfig,
} from "../compiler/project-config.js";
import { isFileNotFoundError } from "../errors.js";
import { matchesAnyPattern } from "./server-boundary.js";
import { TypeView, type TypeViewOptions } from "./type-view.js";

export interface PluginCompilePolicyInput {
  noTs?: boolean;
  noGlobalThis?: boolean;
  barePipelines?: boolean;
  noDeepDestructure?: boolean;
  maxDestructureDepth?: number;
  allowEarlyReturns?: boolean;
  sourcemap?: boolean;
}

export interface PluginCompileOptions {
  preserveFunImports: true;
  noTs: boolean;
  noGlobalThis: boolean;
  barePipelines: boolean;
  noDeepDestructure: boolean;
  maxDestructureDepth: number | undefined;
  allowEarlyReturns: boolean;
  effectOnly: boolean;
  effectOnlyDirectories: string[] | undefined;
  policyRoot: string;
  sourcemap: boolean;
}

export interface LazyTypeView {
  ensure(): Promise<TypeView | undefined>;
  update(filename: string): Promise<void>;
}

/** Merge plugin options with per-file project policy for compileString. */
export function resolvePluginCompileOptions(
  options: PluginCompilePolicyInput,
  projectPolicy: FunkScriptProjectConfig,
  rootDir: string,
  filename: string,
  sourcemapOverride?: boolean,
): PluginCompileOptions {
  return {
    preserveFunImports: true,
    noTs:
      Boolean(options.noTs) ||
      isPathPolicyEnabled(projectPolicy.noTs, rootDir, filename),
    noGlobalThis:
      Boolean(options.noGlobalThis) ||
      isPathPolicyEnabled(projectPolicy.noGlobalThis, rootDir, filename),
    barePipelines:
      Boolean(options.barePipelines) ||
      isPathPolicyEnabled(projectPolicy.barePipelines, rootDir, filename),
    noDeepDestructure:
      Boolean(options.noDeepDestructure) ||
      isPathPolicyEnabled(projectPolicy.noDeepDestructure, rootDir, filename),
    maxDestructureDepth:
      options.maxDestructureDepth ?? projectPolicy.maxDestructureDepth,
    allowEarlyReturns:
      Boolean(options.allowEarlyReturns) ||
      isPathPolicyEnabled(projectPolicy.allowEarlyReturns, rootDir, filename),
    effectOnly: isEffectOnlyFile(projectPolicy, rootDir, filename),
    effectOnlyDirectories: projectPolicy.effectOnly,
    policyRoot: rootDir,
    sourcemap: sourcemapOverride ?? options.sourcemap ?? true,
  };
}

/** Determine whether a file passes optional include/exclude plugin filters. */
export function shouldProcessFile(
  filename: string,
  include?: string | RegExp | readonly (string | RegExp)[],
  exclude?: string | RegExp | readonly (string | RegExp)[],
): boolean {
  if (include) {
    const includes = Array.isArray(include) ? include : [include];
    if (!matchesAnyPattern(filename, includes)) {
      return false;
    }
  }
  if (exclude) {
    const excludes = Array.isArray(exclude) ? exclude : [exclude];
    if (matchesAnyPattern(filename, excludes)) {
      return false;
    }
  }
  return true;
}

/** Lazily initialize and update a disk-backed TypeView for bundler plugins. */
export function createLazyTypeView(
  rootDir: string,
  options: TypeViewOptions | undefined,
): LazyTypeView {
  let typeView: TypeView | undefined;
  let initPromise: Promise<void> | undefined;

  const ensure = async (): Promise<TypeView | undefined> => {
    if (options && !typeView) {
      const tv = new TypeView(rootDir, options);
      typeView = tv;
      initPromise = tv.generate().catch((err) => {
        typeView = undefined;
        initPromise = undefined;
        throw err;
      });
    }
    if (initPromise) {
      await initPromise;
    }
    return typeView;
  };

  return {
    ensure,
    async update(filename: string): Promise<void> {
      const tv = await ensure();
      if (tv) {
        await tv.update(filename);
      }
    },
  };
}

/** Append an inline base64 sourceMappingURL comment when a sourcemap is present. */
export function appendInlineSourceMap(code: string, rawMap: unknown): string {
  if (!rawMap) return code;
  const encodedMap = Buffer.from(JSON.stringify(rawMap), "utf8").toString(
    "base64",
  );
  return `${code}\n//# sourceMappingURL=data:application/json;base64,${encodedMap}\n`;
}

/** Append the standard Effect / async main entrypoint runner snippet. */
export function appendMainRunner(code: string): string {
  return `${code}\nimport * as __funkscript_effect from "effect";\nif (typeof main !== "undefined") {\n  if (__funkscript_effect.Effect.isEffect(main)) await __funkscript_effect.Effect.runPromise(main);\n  else if (typeof main === "function") await main();\n}\n`;
}

/** Format a server/client boundary violation diagnostic for bundler plugins. */
export function formatServerBoundaryError(
  pluginName: string,
  pluginHelper: string,
  source: string,
  importer: string | undefined,
): string {
  return `[${pluginName}] Server module '${source}' cannot be imported into client module '${importer}'. FunkScript enforces strict server/client boundary separation. To permit framework bridge modules (e.g. route loaders), configure 'serverBoundary.allowedImporters' in ${pluginHelper}().`;
}

/** Throw an Error when an import violates the configured server/client boundary. */
export function assertServerBoundary(
  pluginName: string,
  pluginHelper: string,
  violatesServerBoundary: (
    source: string,
    importer: string | undefined,
  ) => boolean,
  source: string,
  importer: string | undefined,
): void {
  if (violatesServerBoundary(source, importer)) {
    throw new Error(
      formatServerBoundaryError(pluginName, pluginHelper, source, importer),
    );
  }
}

function getCompanionCandidates(target: string): string[] | undefined {
  const stem = target.replace(/\.(?:[cm]?[jt]sx?)$/, "");
  if (stem === target) {
    return undefined;
  }
  return [".fun", ".funx"].map((extension) => stem + extension);
}

function fileExistsSync(filePath: string): boolean {
  try {
    return fsSync.statSync(filePath).isFile();
  } catch (error) {
    if (isFileNotFoundError(error)) {
      return false;
    }
    throw error;
  }
}

async function fileExistsAsync(filePath: string): Promise<boolean> {
  try {
    const stat = await fs.stat(filePath);
    return stat.isFile();
  } catch (error) {
    if (isFileNotFoundError(error)) {
      return false;
    }
    throw error;
  }
}

/** Synchronously resolve a JS/TS import target to a companion .fun or .funx source when no real JS/TS file exists. */
export function resolveCompanionFunFileSync(
  target: string,
): string | undefined {
  const candidates = getCompanionCandidates(target);
  if (!candidates || fileExistsSync(target)) {
    return undefined;
  }
  return candidates.find((candidate) => fileExistsSync(candidate));
}

/** Resolve a JS/TS import target to a companion .fun or .funx source when no real JS/TS file exists. */
export async function resolveCompanionFunFile(
  target: string,
): Promise<string | undefined> {
  const candidates = getCompanionCandidates(target);
  if (!candidates || (await fileExistsAsync(target))) {
    return undefined;
  }
  for (const candidate of candidates) {
    if (await fileExistsAsync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}
