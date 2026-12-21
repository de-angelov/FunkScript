import { existsSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import * as esbuild from "esbuild";

const ROOT = resolve(import.meta.dirname, "..");
const OUT_FILE = resolve(ROOT, "site", "src", "lib", "funkscript-browser.js");
const PKG = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8"));
const CHECK = process.argv.includes("--check");

async function verifyBuiltVersion(suffix = "") {
  const { FUNKSCRIPT_VERSION } = await import(
    `${pathToFileURL(OUT_FILE).href}${suffix}`
  );
  if (FUNKSCRIPT_VERSION !== PKG.version) {
    throw new Error(
      `Playground compiler version ${FUNKSCRIPT_VERSION} does not match package.json version ${PKG.version}. Run: npm run playground:build`,
    );
  }
  return FUNKSCRIPT_VERSION;
}

const BROWSER_INDENT_SHIM = `
function findProtectedRanges(code) {
  const ranges = [];
  let i = 0;
  const n = code.length;
  const stack = []; // stack of { type: "template" | "brace", braceDepth: number }

  while (i < n) {
    const ch = code[i];
    const top = stack[stack.length - 1];

    if (top && top.type === "template") {
      if (ch === "\\\\") {
        i += 2;
        continue;
      }
      if (ch === "\`") {
        ranges.push([top.start, i + 1]);
        stack.pop();
        i += 1;
        continue;
      }
      if (ch === "$" && code[i + 1] === "{") {
        ranges.push([top.start, i + 2]);
        stack.push({ type: "brace", braceDepth: 1 });
        i += 2;
        continue;
      }
      i += 1;
      continue;
    }

    // Normal code or inside \${...}
    if (ch === "/" && code[i + 1] === "/") {
      i += 2;
      while (i < n && code[i] !== "\\n") i += 1;
      continue;
    }
    if (ch === "/" && code[i + 1] === "*") {
      const start = i;
      i += 2;
      while (i < n && !(code[i] === "*" && code[i + 1] === "/")) i += 1;
      i = Math.min(n, i + 2);
      ranges.push([start, i]);
      continue;
    }
    if (ch === "'" || ch === '"') {
      const quote = ch;
      const start = i;
      i += 1;
      while (i < n) {
        if (code[i] === "\\\\") {
          i += 2;
          continue;
        }
        if (code[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      ranges.push([start, i]);
      continue;
    }
    if (ch === "\`") {
      stack.push({ type: "template", start: i });
      i += 1;
      continue;
    }
    if (top && top.type === "brace") {
      if (ch === "{") {
        top.braceDepth += 1;
      } else if (ch === "}") {
        top.braceDepth -= 1;
        if (top.braceDepth === 0) {
          stack.pop();
          const outer = stack[stack.length - 1];
          if (outer && outer.type === "template") {
            outer.start = i;
          }
        }
      }
    }
    i += 1;
  }

  return ranges;
}

export function indentContinuation(code, spaces) {
  if (!code.includes("\\n")) return code;
  const protectedRanges = findProtectedRanges(code);
  const pad = " ".repeat(spaces);
  return code.replace(/\\n/g, (newline, offset) =>
    protectedRanges.some(([start, end]) => offset >= start && offset < end)
      ? newline
      : newline + pad,
  );
}
`;

const browserShimsPlugin = {
  name: "funkscript-browser-shims",
  setup(build) {
    build.onResolve({ filter: /^typescript71\/(sync|ast)$/ }, (args) => ({
      path: args.path,
      namespace: "ts71-shim",
    }));

    build.onLoad({ filter: /.*/, namespace: "ts71-shim" }, (args) => {
      if (args.path === "typescript71/sync") {
        return {
          contents: `
            export const TypeFlags = { StringLike: 0 };
            export class API {}
          `,
          loader: "js",
        };
      }
      return {
        contents: `
          export const SyntaxKind = {};
          export function isIdentifier() { return false; }
        `,
        loader: "js",
      };
    });

    build.onResolve({ filter: /(^|\/)indent(\.js)?$/ }, (args) => {
      if (args.importer.includes("emitter")) {
        return { path: "indent-shim", namespace: "indent-shim" };
      }
      return undefined;
    });

    build.onLoad({ filter: /.*/, namespace: "indent-shim" }, () => ({
      contents: BROWSER_INDENT_SHIM,
      loader: "js",
    }));

    build.onResolve({ filter: /typescript7-probe(\.js)?$/ }, () => ({
      path: "ts7-probe-shim",
      namespace: "ts7-probe-shim",
    }));

    build.onLoad({ filter: /.*/, namespace: "ts7-probe-shim" }, () => ({
      contents: `export function withTypeScript7Probe() { return undefined; }`,
      loader: "js",
    }));

    build.onResolve({ filter: /modules\/resolution(\.js)?$/ }, () => ({
      path: "module-resolution-shim",
      namespace: "module-resolution-shim",
    }));

    build.onLoad({ filter: /.*/, namespace: "module-resolution-shim" }, () => ({
      contents: `
        export function emittedModuleSource(source) {
          return source.replace(/^(('|"))((?:\\.\\.?\\/).*?)\\.(?:funx?|tsx?)\\2$/, "$1$3.js$2");
        }
      `,
      loader: "js",
    }));

    build.onResolve({ filter: /assemblyscript(\.js)?$/ }, (args) => {
      if (args.importer.includes("emitter")) {
        return {
          path: "assemblyscript-shim",
          namespace: "assemblyscript-shim",
        };
      }
      return undefined;
    });

    build.onLoad({ filter: /.*/, namespace: "assemblyscript-shim" }, () => ({
      contents: `
        export function emitAssemblyScript() {
          throw new Error("AssemblyScript blocks ('as { ... }') are not supported in the browser playground.");
        }
      `,
      loader: "js",
    }));

    build.onResolve({ filter: /pipeline-style(\.js)?$/ }, () => ({
      path: "pipeline-style-shim",
      namespace: "pipeline-style-shim",
    }));

    build.onLoad({ filter: /.*/, namespace: "pipeline-style-shim" }, () => ({
      contents: `
        export function convertPipelineStyle() {
          throw new Error("Pipeline style conversion is not supported in the browser playground.");
        }
      `,
      loader: "js",
    }));
  },
};

const ENTRY_SOURCE = `
import { Lexer, LexerError } from "./src/lexer/lexer.ts";
import { Parser, ParseError } from "./src/parser/parser.ts";
import { Emitter } from "./src/emitter/emitter.ts";
import { collectIdentifierOffsets } from "./src/emitter/identifier-offsets.ts";
import { format } from "./src/formatter/index.ts";
import { FunkScriptError } from "./src/errors.ts";

export const FUNKSCRIPT_VERSION = __FUNKSCRIPT_VERSION__;

function extractErrorInfo(error, source, fallbackPhase) {
  if (error instanceof LexerError) {
    return {
      phase: "lex",
      message: error.rawMessage ?? error.message,
      line: error.span?.start.line,
      column: error.span?.start.column,
      formatted: error.format(source, { highlightCode: false }),
    };
  }
  if (error instanceof ParseError) {
    return {
      phase: "parse",
      message: error.rawMessage ?? error.message,
      line: error.span?.start.line,
      column: error.span?.start.column,
      formatted: error.format(source, { highlightCode: false }),
    };
  }
  if (error instanceof FunkScriptError) {
    return {
      phase: fallbackPhase,
      message: error.rawMessage ?? error.message,
      line: error.span?.start.line,
      column: error.span?.start.column,
      formatted: error.format(source, { highlightCode: false }),
    };
  }
  const msg = error instanceof Error ? error.message : String(error);
  return {
    phase: fallbackPhase,
    message: msg,
    formatted: msg,
  };
}

export function compileFunkScript(source, options = {}) {
  const filename = options.filename ?? (options.jsx ? "playground.funx" : "playground.fun");
  let phase = "lex";
  try {
    const lexer = new Lexer(source, filename);
    const tokens = lexer.tokenize();
    phase = "parse";
    const parser = new Parser(tokens, filename, source);
    const ast = parser.parse();
    phase = "emit";
    const emitterOptions = {
      modularEffectImports: options.modularEffectImports ?? false,
      guardAddition: options.guardAddition ?? false,
    };
    const typescript = new Emitter(ast, undefined, emitterOptions).emit();
    const targetExtension = filename.endsWith(".funx") ? ".tsx" : ".ts";
    let identifierOffsets;
    if (options.includeIdentifierOffsets) {
      try {
        identifierOffsets = collectIdentifierOffsets(ast, emitterOptions, typescript);
      } catch {
        // Hover metadata is optional when a lowering cannot be annotated.
      }
    }
    return {
      ok: true, typescript, targetExtension, ast, tokens,
      ...(identifierOffsets ? { identifierOffsets } : {}),
    };
  } catch (error) {
    return { ok: false, error: extractErrorInfo(error, source, phase) };
  }
}

export function formatFunkScript(source, options = {}) {
  const filename = options.filename ?? (options.jsx ? "playground.funx" : "playground.fun");
  try {
    const formatted = format(source, { filename });
    return { ok: true, formatted };
  } catch (error) {
    return { ok: false, error: extractErrorInfo(error, source, "parse") };
  }
}
`;

if (CHECK) {
  if (!existsSync(OUT_FILE)) {
    console.error(
      `Browser playground compiler is missing at ${OUT_FILE}. Run: npm run playground:build`,
    );
    process.exit(1);
  }
  try {
    const version = await verifyBuiltVersion();
    console.log(`Verified browser playground compiler version -> v${version}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
} else {
  mkdirSync(dirname(OUT_FILE), { recursive: true });

  await esbuild.build({
    stdin: {
      contents: ENTRY_SOURCE,
      resolveDir: ROOT,
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    platform: "browser",
    target: ["es2022"],
    minify: true,
    outfile: OUT_FILE,
    define: {
      __FUNKSCRIPT_VERSION__: JSON.stringify(PKG.version),
      "process.env.NODE_ENV": '"production"',
    },
    plugins: [browserShimsPlugin],
  });

  const dtsContent = `export declare const FUNKSCRIPT_VERSION: string;

export interface PlaygroundErrorInfo {
  phase: "lex" | "parse" | "emit";
  message: string;
  line?: number;
  column?: number;
  formatted: string;
}

export type CompilePlaygroundResult =
  | {
      ok: true;
      typescript: string;
      targetExtension: string;
      ast: unknown;
      tokens: unknown[];
      identifierOffsets?: ReadonlyMap<number, number>;
    }
  | { ok: false; error: PlaygroundErrorInfo };

export type FormatPlaygroundResult =
  | { ok: true; formatted: string }
  | { ok: false; error: PlaygroundErrorInfo };

export declare function compileFunkScript(
  source: string,
  options?: {
    filename?: string;
    jsx?: boolean;
    modularEffectImports?: boolean;
    guardAddition?: boolean;
    includeIdentifierOffsets?: boolean;
  },
): CompilePlaygroundResult;

export declare function formatFunkScript(
  source: string,
  options?: {
    filename?: string;
    jsx?: boolean;
  },
): FormatPlaygroundResult;
`;

  writeFileSync(OUT_FILE.replace(/\.js$/, ".d.ts"), dtsContent, "utf8");
  const version = await verifyBuiltVersion(`?t=${Date.now()}`);
  console.log(`Built browser playground compiler v${version} -> ${OUT_FILE}`);
}
