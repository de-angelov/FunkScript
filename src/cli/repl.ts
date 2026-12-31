import * as Console from "effect/Console";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import { pipe } from "effect/Function";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import { transformSync } from "esbuild";
import { createRequire } from "node:module";
import * as path from "node:path";
import repl, { Recoverable, type REPLServer } from "node:repl";
import vm from "node:vm";
import { compileString, type CompileResult } from "../compiler.js";
import { typeCheckSource } from "../compiler/check.js";
import { loadProjectConfig } from "../compiler/project-config.js";
import {
  fileCompileOptions,
  projectCheckOptions,
} from "../compiler/project-policy.js";
import { FUNKSCRIPT_VERSION } from "../version.js";
import { FunkScriptError, isFileNotFoundError } from "../errors.js";

interface ReplRuntimeConfig {
  projectRoot: string;
  replFile: string;
  policyOptions: ReturnType<typeof fileCompileOptions>;
}

let cachedReplConfig: ReplRuntimeConfig | undefined;

function loadReplRuntimeConfig(cwd = process.cwd()): ReplRuntimeConfig {
  const projectRoot = cwd;
  const projectConfig = loadProjectConfig(projectRoot);
  const replFile = path.join(projectRoot, "repl.fun");
  return {
    projectRoot,
    replFile,
    policyOptions: fileCompileOptions(
      projectCheckOptions(projectConfig),
      projectRoot,
      replFile,
    ),
  };
}

function getReplRuntimeConfig(): ReplRuntimeConfig {
  if (!cachedReplConfig || cachedReplConfig.projectRoot !== process.cwd()) {
    cachedReplConfig = loadReplRuntimeConfig(process.cwd());
  }
  return cachedReplConfig;
}

export interface ReplOptions {
  input?: NodeJS.ReadableStream;
  output?: NodeJS.WritableStream;
  prompt?: string;
  terminal?: boolean;
  useColors?: boolean;
  preview?: boolean;
  showBanner?: boolean;
}

/**
 * Extracts a clean error message from an Effect/Compiler failure.
 */
function extractErrorMessage(err: unknown): string {
  if (!err) return "Unknown error";
  if (typeof err === "object") {
    const causeSymbol = Symbol.for("effect/Runtime/FiberFailure/Cause");
    const cause = (err as Record<symbol | string, unknown>)[causeSymbol] as
      { error?: { message?: string } } | undefined;
    if (cause?.error?.message) {
      return cause.error.message;
    }
    const errObj = err as { error?: { message?: string }; message?: unknown };
    if (errObj.error?.message) {
      return errObj.error.message;
    }
    if (typeof errObj.message === "string") {
      if (errObj.message.startsWith("{") && errObj.message.endsWith("}")) {
        try {
          const parsed = JSON.parse(errObj.message) as { message?: unknown };
          if (typeof parsed?.message === "string") return parsed.message;
        } catch (error) {
          if (!(error instanceof SyntaxError)) throw error;
        }
      }
      return errObj.message;
    }
  }
  if (typeof err === "string") return err;
  if (
    typeof err === "number" ||
    typeof err === "boolean" ||
    typeof err === "bigint"
  ) {
    return String(err);
  }
  return JSON.stringify(err) ?? "Unknown error";
}

/**
 * Adjusts line and column numbers in error messages when an expression
 * was wrapped inside a multi-line template.
 */
function adjustErrorLocation(message: string): string {
  return message.replace(/at line (\d+), col (\d+)/g, (_, l, c) => {
    const line = Math.max(1, Number(l) - 1);
    const col = Math.max(1, Number(c) - 2);
    return `at line ${line}, col ${col}`;
  });
}

/**
 * Determines whether an error indicates that more lines of input are expected.
 */
export function isRecoverable(err: unknown): boolean {
  const msg = extractErrorMessage(err);
  return (
    /unexpected end of input/i.test(msg) ||
    /expected '\)'/i.test(msg) ||
    /expected '\]'/i.test(msg) ||
    /expected '\}'/i.test(msg) ||
    /expected '\}' to close effect block/i.test(msg) ||
    /expected indent/i.test(msg) ||
    /expected newline after/i.test(msg) ||
    /unterminated string/i.test(msg) ||
    /unexpected token ''/i.test(msg) ||
    /expected unindent/i.test(msg) ||
    /expected expression/i.test(msg) ||
    /effect block must end with an explicit/i.test(msg) ||
    /non-final bare expression in effect block/i.test(msg)
  );
}

/**
 * Wraps an expression so that the FunkScript compiler treats it as a binding expression.
 */
function wrapExpression(expr: string): string {
  const lines = expr.split("\n").map((line) => "  " + line);
  return `__repl_res =\n` + lines.join("\n");
}

/**
 * Compiles a line or block of FunkScript code into executable JavaScript for the REPL context.
 */
const replDeclarations = new WeakMap<vm.Context, Map<string, string>>();

export function compileReplCode(
  input: string,
  declarations = new Map<string, string>(),
): Promise<{ jsCode: string; isExpression: boolean }> {
  const trimmed = input.trim();
  if (!trimmed) {
    return Promise.resolve({ jsCode: "", isExpression: false });
  }

  const isLikelyDecl =
    /^\s*(export\s+|schema\s+|error\s+|service\s+|import\s+|mut\s+|[a-z_][a-zA-Z0-9_]*\s*(:[^=]+)?=(?!=))/.test(
      trimmed,
    ) && !/^\s*(match\b|effect\b)/.test(trimmed);

  const { projectRoot, replFile, policyOptions } = getReplRuntimeConfig();
  const compileReplSource = (source: string) =>
    compileString(source, replFile, { sourcemap: false, ...policyOptions });

  const primaryIsExpression = !isLikelyDecl;
  const sourceFor = (expr: boolean) =>
    expr ? wrapExpression(trimmed) : trimmed;
  const tryCompile = (expr: boolean) =>
    compileReplSource(sourceFor(expr)).pipe(
      Effect.map((res: CompileResult) => ({ res, isExpression: expr })),
    );

  return Effect.runPromise(
    Effect.gen(function* () {
      const { res: compiled, isExpression } = yield* tryCompile(
        primaryIsExpression,
      ).pipe(
        Effect.catch((primaryErr) =>
          tryCompile(!primaryIsExpression).pipe(
            Effect.catchIf(
              (fallbackErr) => fallbackErr instanceof FunkScriptError,
              () => Effect.fail(primaryErr),
            ),
          ),
        ),
      );

      const checkedSource = sourceFor(isExpression);
      const tsCode = compiled.typescript;
      const nextDeclarations = new Map(declarations);
      for (const [index, node] of compiled.ast.body.entries()) {
        const declaration =
          node.kind === "ExportDeclaration" ? node.declaration : node;
        const snippet = checkedSource.slice(
          node.span.start.offset,
          compiled.ast.body[index + 1]?.span.start.offset,
        );
        const key =
          "id" in declaration && "name" in declaration.id
            ? declaration.id.name
            : snippet;
        nextDeclarations.set(key, snippet);
      }
      // These modules are provided by setupReplContext. Ambient globals avoid
      // duplicate imports when the emitter also injects an Effect helper.
      const globals = `ts { declare global { ${[
        "Effect",
        "Console",
        "Option",
        "Result",
        "Duration",
        "pipe",
      ]
        .map((name) => `const ${name}: typeof import('effect').${name};`)
        .join(" ")} } export {}; }`;
      const result = yield* typeCheckSource(
        [globals, ...nextDeclarations.values()].join("\n"),
        replFile,
        {
          noGlobalThis: policyOptions.noGlobalThis,
          barePipelines: policyOptions.barePipelines,
          maxDestructureDepth: policyOptions.maxDestructureDepth,
          maxMatchDepth: policyOptions.maxMatchDepth,
          allowHoles: policyOptions.allowHoles,
          allowEarlyReturns: policyOptions.allowEarlyReturns,
          allowEffectReturnBind: policyOptions.allowEffectReturnBind,
          cwd: projectRoot,
        },
      );
      if (!result.success) {
        return yield* Effect.fail(new Error(result.formattedOutput));
      }

      if (!isExpression) {
        declarations.clear();
        for (const [key, source] of nextDeclarations) {
          declarations.set(key, source);
        }
      }

      const transformed = transformSync(tsCode, {
        loader: "ts",
        format: "cjs",
      });
      let jsCode = transformed.code.replace(
        /\b(const|let)\s+([a-zA-Z0-9_$]+)/g,
        "var $2",
      );
      if (isExpression) {
        jsCode += "\n;__repl_res;";
      }

      return { jsCode, isExpression };
    }),
  );
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    value !== null &&
    value !== undefined &&
    typeof (value as { then?: unknown }).then === "function"
  );
}

/**
 * Evaluates a line or block of FunkScript code in a given VM context,
 * auto-awaiting Effect and Promise values.
 */
export function evaluateReplLine(
  input: string,
  context: vm.Context,
): Promise<unknown> {
  const trimmed = input.trim();
  if (!trimmed) {
    return Promise.resolve(undefined);
  }

  return Effect.runPromise(
    Effect.gen(function* () {
      const pendingDeclarations = new Map(replDeclarations.get(context));
      // Keep types only after evaluation succeeds.
      const compiled = yield* Effect.tryPromise({
        try: () => compileReplCode(trimmed, pendingDeclarations),
        catch: (err) => {
          const msg = adjustErrorLocation(extractErrorMessage(err));
          return Object.assign(new Error(msg), { raw: err });
        },
      });

      if (!compiled.jsCode) {
        return undefined;
      }

      const rawValue: unknown = vm.runInContext(compiled.jsCode, context);
      const value = Effect.isEffect(rawValue)
        ? yield* rawValue as Effect.Effect<unknown, unknown, never>
        : isPromiseLike(rawValue)
          ? yield* Effect.promise(() => Promise.resolve(rawValue))
          : rawValue;

      replDeclarations.set(context, pendingDeclarations);
      return compiled.isExpression ? value : undefined;
    }),
  );
}

/**
 * Sets up the standard FunkScript environment in a VM context.
 */
export function setupReplContext(context: vm.Context): void {
  context.require = Effect.runSync(
    Effect.try({
      try: () => createRequire(path.resolve(process.cwd(), "package.json")),
      catch: (error) => error,
    }).pipe(
      Effect.catchIf(isFileNotFoundError, () =>
        Effect.sync(() => createRequire(import.meta.url)),
      ),
    ),
  );

  context.Effect = Effect;
  context.Console = Console;
  context.Option = Option;
  context.Result = Result;
  context.Duration = Duration;
  context.pipe = pipe;
  context.global = context;
  context.globalThis = context;
}

/**
 * Creates the custom evaluator function for node:repl.
 */
export function createReplEvaluator(): repl.REPLEval {
  let pendingEvaluations = Promise.resolve();

  return async function evalFunkScript(
    cmd: string,
    context: vm.Context,
    _filename: string,
    callback: (err: Error | null, result?: unknown) => void,
  ) {
    const trimmed = cmd.trim();
    if (!trimmed) {
      return callback(null, undefined);
    }

    const evaluation = pendingEvaluations.then(() =>
      Effect.runPromise(
        Effect.tryPromise({
          try: () => evaluateReplLine(cmd, context),
          catch: (error) => error,
        }).pipe(
          Effect.match({
            onSuccess: (result) => callback(null, result),
            onFailure: (err) => {
              const raw = (err as { raw?: unknown })?.raw;
              const normalized =
                err instanceof Error ? err : new Error(String(err));
              callback(
                isRecoverable(raw || err)
                  ? new Recoverable(normalized)
                  : normalized,
              );
            },
          }),
        ),
      ),
    );
    pendingEvaluations = evaluation.then(
      () => undefined,
      () => undefined,
    );
    await evaluation;
  };
}

/**
 * Starts a custom FunkScript interactive REPL using Node's native node:repl module.
 */
export function startRepl(options: ReplOptions = {}): REPLServer {
  cachedReplConfig = loadReplRuntimeConfig(process.cwd());
  const prompt = options.prompt ?? "funkscript> ";
  const isTty =
    options.terminal ?? (process.stdin.isTTY && process.stdout.isTTY);

  if (options.showBanner ?? isTty) {
    const outputStream = options.output ?? process.stdout;
    outputStream.write(
      `FunkScript ${FUNKSCRIPT_VERSION} Interactive REPL\nType expressions, pipelines, or declarations. Press Ctrl+C or Ctrl+D to exit.\n\n`,
    );
  }

  const server = repl.start({
    prompt,
    input: options.input ?? process.stdin,
    output: options.output ?? process.stdout,
    terminal: options.terminal,
    useColors: options.useColors,
    preview: options.preview ?? false,
    eval: createReplEvaluator(),
  });

  setupReplContext(server.context);

  server.on("reset", () => {
    setupReplContext(server.context);
  });

  return server;
}
