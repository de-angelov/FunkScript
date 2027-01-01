import { createRequire } from "node:module";
import * as path from "node:path";
import type { SourceFile } from "typescript71/ast";
import {
  API,
  type Checker,
  type Program,
  type RawCompilerOptions,
} from "typescript71/sync";
import type { RecordTypeNode } from "../ast/types.js";
import {
  setBaseProbeIntrinsics,
  syncJsxProbeIntrinsic,
} from "./typescript-intrinsics.js";
import { TypeScript7Context } from "./typescript7-context.js";

// Compiler passes are synchronous and can share one unref'ed native process.
// Each probe still owns and disposes its own isolated project snapshot unless
// an explicit ProbeSession scopes reuse across passes or files in a check run.
let api: API | undefined;

/** Shared native API for lightweight syntax-only parsing and transpilation. */
export function getSharedParserApi(): API {
  return (api ??= new API());
}

/** Close the shared native API (used by short-lived worker threads before exit). */
export function closeSharedParserApi(): void {
  const current = api;
  api = undefined;
  try {
    current?.close();
  } catch {
    // Ignore close errors on worker shutdown.
  }
}

/**
 * Scoped session that pools probe TypeScript7Contexts and package-contract
 * lookup results across passes within a single compile or multi-file check.
 */
export class TypeScript7ProbeSession {
  private readonly contexts = new Map<string, TypeScript7Context>();
  readonly packageContractCache = new Map<string, RecordTypeNode | null>();

  constructor(
    private readonly sharedDependencySources?: ReadonlyMap<string, string>,
  ) {}

  acquireContext(options: RawCompilerOptions): {
    key: string;
    context: TypeScript7Context;
  } {
    const key = JSON.stringify(options);
    let context = this.contexts.get(key);
    if (!context) {
      context = new TypeScript7Context({
        api: getSharedParserApi(),
        useProjectConfig: false,
        compilerOptions: options,
        dependencySources: this.sharedDependencySources,
      });
      this.contexts.set(key, context);
    }
    return { key, context };
  }

  evictContext(key: string): void {
    const existing = this.contexts.get(key);
    if (existing) {
      this.contexts.delete(key);
      try {
        existing.close();
      } catch {
        // Ignore cleanup errors after a failed update.
      }
    }
  }

  hasSharedDependencySources(): boolean {
    return (this.sharedDependencySources?.size ?? 0) > 0;
  }

  close(): void {
    const all = [...this.contexts.values()];
    this.contexts.clear();
    this.packageContractCache.clear();
    for (const context of all) {
      try {
        context.close();
      } catch {
        // Ignore cleanup errors on shutdown.
      }
    }
  }
}

let activeProbeSession: TypeScript7ProbeSession | undefined;

export function getActiveProbeSession(): TypeScript7ProbeSession | undefined {
  return activeProbeSession;
}

/** Run synchronous work with a scoped probe pool, reusing an outer session if present. */
export function runWithProbeSession<T>(
  fn: () => T,
  sharedDependencySources?: ReadonlyMap<string, string>,
): T {
  if (activeProbeSession) return fn();
  const session = new TypeScript7ProbeSession(sharedDependencySources);
  activeProbeSession = session;
  try {
    return fn();
  } finally {
    activeProbeSession = undefined;
    session.close();
  }
}

/** Run async work with a scoped probe pool, reusing an outer session if present. */
export async function runWithProbeSessionAsync<T>(
  fn: () => Promise<T>,
  sharedDependencySources?: ReadonlyMap<string, string>,
): Promise<T> {
  if (activeProbeSession) return fn();
  const session = new TypeScript7ProbeSession(sharedDependencySources);
  activeProbeSession = session;
  try {
    return await fn();
  } finally {
    activeProbeSession = undefined;
    session.close();
  }
}

const probeOptions = new Map<string, RawCompilerOptions>();
const nodeTypeSupport = new Map<string, boolean>();

// Browser globals and constructors that are not part of the ES2022 lib.
const DOM_SOURCE =
  /\b(?:window|document|navigator|location|history|localStorage|sessionStorage|console|fetch|setTimeout|clearTimeout|setInterval|clearInterval|queueMicrotask|structuredClone|performance|atob|btoa|HTMLElement|HTML[A-Za-z]*Element|SVG[A-Za-z]*Element|Element|Node|NodeList|Event|CustomEvent|Document|Window|Navigator|Location|Storage|File|Blob|FileReader|FormData|URL|URLSearchParams|AbortController|AbortSignal|Request|Response|Headers|Worker|WebSocket|XMLHttpRequest|Image|Audio|CanvasRenderingContext2D|requestAnimationFrame|cancelAnimationFrame|DOMParser|MutationObserver|ResizeObserver|IntersectionObserver|TextEncoder|TextDecoder)\b/;

// Node globals and built-in modules that are not part of the ES2022 lib.
const NODE_SOURCE =
  /\b(?:Buffer|process|__dirname|__filename|global|setImmediate|clearImmediate|NodeJS|require|module|exports)\b/;
const NODE_IMPORT =
  /\bfrom\s*["'](?:node:[a-z0-9/_.-]+|assert|buffer|child_process|cluster|crypto|dgram|dns|events|fs|http|https|module|net|os|path|perf_hooks|process|querystring|readline|stream|string_decoder|timers|tls|tty|url|util|v8|vm|worker_threads|zlib)["']/;

function hasNodeTypes(cwd: string): boolean {
  const cached = nodeTypeSupport.get(cwd);
  if (cached !== undefined) return cached;
  let found = false;
  try {
    createRequire(path.join(cwd, "package.json")).resolve(
      "@types/node/package.json",
    );
    found = true;
  } catch {
    // Browser-only projects do not need Node globals.
  }
  nodeTypeSupport.set(cwd, found);
  return found;
}

/**
 * Ambient types available to compiler probes. DOM declarations ship with
 * TypeScript; Node globals come from the project's `@types/node`, when present.
 * Only load them when the generated source needs them, so browser-only probes
 * do not pay for Node types and Node-only probes do not pay for the DOM lib.
 */
export function probeCompilerOptions(
  source = "",
  filename = "",
): RawCompilerOptions {
  const cwd = process.cwd();
  const dom = filename.endsWith(".tsx") || DOM_SOURCE.test(source);
  const node = NODE_SOURCE.test(source) || NODE_IMPORT.test(source);
  const types = node && hasNodeTypes(cwd) ? ["node"] : [];
  const key = `${cwd}\0${dom ? "dom" : ""}\0${types.join(",")}`;
  const cached = probeOptions.get(key);
  if (cached) return cached;
  const options: RawCompilerOptions = {
    strict: true,
    strictNullChecks: true,
    types,
    lib: dom ? ["ES2022", "DOM", "DOM.Iterable"] : ["ES2022"],
  };
  probeOptions.set(key, options);
  return options;
}

/** The generated root and unsaved auxiliary sources needed by compiler probes. */
export interface TypeScriptProbeSources {
  getNormalizedFilename(): string;
  getAuxiliarySources(): ReadonlyMap<string, string>;
  readonly dependencySources?: ReadonlyMap<string, string> | undefined;
}

export type TypeScriptProbeContext = (
  files: ReadonlyMap<string, string>,
  source: string,
  filename: string,
) => TypeScript7Context;

interface TypeScript7ProbeMatch {
  sourceFile: SourceFile;
  checker: Checker;
  program: Program;
  api: API;
}

export interface TypeScript7Probe {
  check(generated: string): TypeScript7ProbeMatch | undefined;
  close(): void;
}

/** Keep a native project alive while one compiler pass refines its input. */
export function createTypeScript7Probe(
  sources: TypeScriptProbeSources,
  getContext?: TypeScriptProbeContext,
): TypeScript7Probe {
  const filename = path.resolve(sources.getNormalizedFilename());
  const session =
    !getContext && !sources.dependencySources?.size
      ? activeProbeSession
      : undefined;
  // When the active session already mounts all project auxiliary files as
  // shared dependencySources, keep only the probe root + intrinsics in `files`
  // so rootFiles stays tiny and unchanged dependencies never churn.
  const files = new Map<string, string>(
    session?.hasSharedDependencySources()
      ? [[filename, ""]]
      : [...sources.getAuxiliarySources(), [filename, ""]],
  );
  setBaseProbeIntrinsics(files);
  let native: TypeScript7Context | undefined;
  let nativeKey: string | undefined;
  return {
    check(generated: string) {
      files.set(filename, generated);
      syncJsxProbeIntrinsic(
        files,
        filename.endsWith(".tsx") &&
          !/namespace\s+JSX[\s\S]*?IntrinsicElements/.test(generated),
      );
      let context: TypeScript7Context;
      let pooledKey: string | undefined;
      if (getContext) {
        context = getContext(files, generated, filename);
      } else if (session) {
        const acquired = session.acquireContext(
          probeCompilerOptions(generated, filename),
        );
        context = acquired.context;
        pooledKey = acquired.key;
      } else {
        const options = probeCompilerOptions(generated, filename);
        const key = JSON.stringify(options);
        if (native && nativeKey !== key) {
          native.close();
          native = undefined;
        }
        context = native ??= new TypeScript7Context({
          api: getSharedParserApi(),
          useProjectConfig: false,
          compilerOptions: options,
          dependencySources: sources.dependencySources,
        });
        nativeKey = key;
      }
      let program: Program;
      try {
        program = context.update(files);
      } catch (error) {
        if (session && pooledKey) session.evictContext(pooledKey);
        throw error;
      }
      const sourceFile = program.getSourceFile(filename);
      return sourceFile
        ? {
            sourceFile,
            checker: context.getChecker(),
            program,
            api: context.getApi(),
          }
        : undefined;
    },
    close() {
      native?.close();
    },
  };
}

/** Analyze generated code under the compiler's strict, project-independent settings. */
export function withTypeScript7Probe<T>(
  sources: TypeScriptProbeSources,
  generated: string,
  inspect: (
    sourceFile: SourceFile,
    checker: Checker,
    program: Program,
    api: API,
  ) => T,
  getContext?: TypeScriptProbeContext,
): T | undefined {
  const probe = createTypeScript7Probe(sources, getContext);
  try {
    const checked = probe.check(generated);
    return checked
      ? inspect(
          checked.sourceFile,
          checked.checker,
          checked.program,
          checked.api,
        )
      : undefined;
  } finally {
    probe.close();
  }
}
