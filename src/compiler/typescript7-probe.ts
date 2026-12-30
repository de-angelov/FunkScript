import { createRequire } from "node:module";
import * as path from "node:path";
import type { SourceFile } from "typescript71/ast";
import {
  API,
  type Checker,
  type Program,
  type RawCompilerOptions,
} from "typescript71/sync";
import {
  setBaseProbeIntrinsics,
  syncJsxProbeIntrinsic,
} from "./typescript-intrinsics.js";
import { TypeScript7Context } from "./typescript7-context.js";

// Compiler passes are synchronous and can share one unref'ed native process.
// Each probe still owns and disposes its own isolated project snapshot.
let api: API | undefined;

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
  const files = new Map<string, string>([
    ...sources.getAuxiliarySources(),
    [filename, ""],
  ]);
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
      if (getContext) {
        context = getContext(files, generated, filename);
      } else {
        const options = probeCompilerOptions(generated, filename);
        const key = JSON.stringify(options);
        if (native && nativeKey !== key) {
          native.close();
          native = undefined;
        }
        context = native ??= new TypeScript7Context({
          api: (api ??= new API()),
          useProjectConfig: false,
          compilerOptions: options,
          dependencySources: sources.dependencySources,
        });
        nativeKey = key;
      }
      const program = context.update(files);
      const sourceFile = program.getSourceFile(filename);
      return sourceFile
        ? { sourceFile, checker: context.getChecker(), program }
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
  inspect: (sourceFile: SourceFile, checker: Checker, program: Program) => T,
  getContext?: TypeScriptProbeContext,
): T | undefined {
  const probe = createTypeScript7Probe(sources, getContext);
  try {
    const checked = probe.check(generated);
    return checked
      ? inspect(checked.sourceFile, checked.checker, checked.program)
      : undefined;
  } finally {
    probe.close();
  }
}
