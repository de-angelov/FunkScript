import { expect } from "vitest";
import {
  Effect,
  Schema,
  SchemaAST,
  Data,
  Context,
  Layer,
  pipe,
  Array as EffectArray,
  Option,
  Result,
  Equal,
  Order,
  Record as EffectRecord,
} from "effect";
import { match, P } from "ts-pattern";
import {
  castDraft as mutativeCastDraft,
  create as mutativeCreate,
} from "mutative";
import { jsInterop } from "../../src/interop/js.js";
import { optionalProperty } from "../../src/interop/record.js";
import {
  callableSchema,
  hostConsole,
  fromNullishOr,
  fromNullishOrElse,
  optionTry,
  withDefault,
} from "../../src/interop/runtime.js";
import MagicString from "magic-string";
import * as ts from "typescript71/ast";
import { API, JsxEmit, ModuleKind, ScriptTarget } from "typescript71/sync";
import {
  compileString,
  CompilerError,
  type CompileOptions,
  type CompileResult,
} from "../../src/compiler.js";
import {
  typeCheckSource,
  type TypeCheckResult,
  type TypeCheckDiagnostic,
  type CheckOptions,
  type DiagnosticCategory,
} from "../../src/compiler/check.js";

// ============================================================================
// 1. Compilation Helpers
// ============================================================================

/**
 * Compiles FunkScript source code directly to TypeScript.
 * Eliminates the repetitive `await Effect.runPromise(compileString(code))` boilerplate.
 */
export async function compile(
  source: string,
  filename: string = "test.fun",
  options?: CompileOptions,
): Promise<CompileResult> {
  return Effect.runPromise(compileString(source, filename, options));
}

/**
 * Compiles FunkScript source code expecting a failure, returning the resulting CompilerError.
 * Eliminates `await Effect.runPromise(Effect.flip(compileString(code)))`.
 */
export async function compileFailure(
  source: string,
  filename: string = "test.fun",
  options?: CompileOptions,
): Promise<CompilerError> {
  return Effect.runPromise(
    Effect.flip(compileString(source, filename, options)),
  );
}

export interface ExpectedCompileErrorOptions {
  message?: string | RegExp;
  line?: number;
  column?: number;
}

/**
 * Asserts that compiling the source code fails with a CompilerError matching the given expectations.
 */
export async function expectCompileError(
  source: string,
  expected?: string | RegExp | ExpectedCompileErrorOptions,
  filename: string = "test.fun",
  options?: CompileOptions,
): Promise<CompilerError> {
  let failure: CompilerError;
  try {
    await Effect.runPromise(compileString(source, filename, options));
    throw new Error("Expected compilation to fail, but it succeeded");
  } catch (err) {
    if (err instanceof CompilerError) {
      failure = err;
    } else if (
      err instanceof Error &&
      err.message === "Expected compilation to fail, but it succeeded"
    ) {
      throw err;
    } else {
      // In case it's wrapped or another error type
      failure = err as CompilerError;
    }
  }

  if (typeof expected === "string") {
    expect(failure.message).toContain(expected);
  } else if (expected instanceof RegExp) {
    expect(failure.message).toMatch(expected);
  } else if (expected && typeof expected === "object") {
    if (expected.message) {
      if (typeof expected.message === "string") {
        expect(failure.message).toContain(expected.message);
      } else {
        expect(failure.message).toMatch(expected.message);
      }
    }
    if (expected.line !== undefined) {
      expect((failure as any).span?.start?.line).toBe(expected.line);
    }
    if (expected.column !== undefined) {
      expect((failure as any).span?.start?.column).toBe(expected.column);
    }
  }

  return failure;
}

// ============================================================================
// 2. Execution / Compile-and-Run Helpers
// ============================================================================

export interface EvalOptions {
  jsx?: boolean;
  scope?: Record<string, any>;
  exports?: string[];
  expression?: string;
}

export interface EvalResult {
  exports: Record<string, any>;
  result?: any;
}

export interface CompileAndRunOptions extends EvalOptions {
  filename?: string;
  optimize?: boolean;
  maxMatchDepth?: number;
  compileOptions?: CompileOptions;
}

export interface CompileAndRunResult extends EvalResult {
  typescript: string;
  sourceMap?: string;
}

/**
 * Proxy for Array that supports both standard JS Array methods/constructors
 * and Effect Array utility methods (Array.map, Array.filter, Array.isArray, etc.).
 */
export const ArrayCompat = new Proxy(Array, {
  get(target, prop, receiver) {
    if (prop in EffectArray) {
      return (EffectArray as any)[prop];
    }
    return Reflect.get(target, prop, receiver);
  },
});

export const ContextCompat = new Proxy(Context, {
  get(target, prop, receiver) {
    if (prop === "GenericTag") {
      return (key: string) => (Context as any).Service()(key);
    }
    return Reflect.get(target, prop, receiver);
  },
});

export const SchemaCompat = new Proxy(Schema, {
  get(target, prop, receiver) {
    if (prop === "decodeUnknown") {
      return (target as any).decodeUnknownEffect;
    }
    return Reflect.get(target, prop, receiver);
  },
});

/**
 * Default runtime scope injected into evaluated modules.
 */
export function getDefaultRuntimeScope(): Record<string, any> {
  return {
    Effect,
    Schema: SchemaCompat,
    SchemaAST,
    $funkscriptSchemaAST: SchemaAST,
    Data,
    Context: ContextCompat,
    Layer,
    pipe,
    Array: ArrayCompat,
    Option,
    Result,
    Equal,
    Order,
    Record: EffectRecord,
    match,
    P,
    create: mutativeCreate,
    castDraft: mutativeCastDraft,
    jsInterop,
    hostConsole,
    fromNullishOr,
    fromNullishOrElse,
    optionTry,
    withDefault,
    $funkscriptCallableSchema: callableSchema,
    $funkscriptOptionalProperty: optionalProperty,
  };
}

/**
 * Evaluate a module with the supplied imports. Work on the transpiler's JS
 * statements so comments, string literals and type-only names stay out of the
 * export list, without parsing the module a second time.
 */
export function evalTypescript(
  typescript: string,
  options?: EvalOptions,
): EvalResult {
  // Resolve each alias against the original fixture scope. An alias cannot
  // become the source of a later import, or override an explicit local stub.
  const supplied = { ...getDefaultRuntimeScope(), ...options?.scope };
  const scope = { ...supplied };
  function bindImport(local: string, imported: string) {
    if (
      !Object.hasOwn(options?.scope ?? {}, local) &&
      Object.hasOwn(supplied, imported)
    )
      Object.defineProperty(scope, local, {
        value: supplied[imported],
        enumerable: true,
        configurable: true,
      });
  }
  const bindings = new Map<string, string>();
  function collect(name: ts.BindingName): void {
    if (ts.isIdentifier(name)) bindings.set(name.text, name.text);
    else
      for (const element of name.elements)
        if (ts.isBindingElement(element) && element.name) collect(element.name);
  }

  const api = new API();
  const transpiled = api.transpileModule(typescript, {
    fileName: options?.jsx ? "fixture.tsx" : "fixture.ts",
    compilerOptions: {
      jsx: options?.jsx ? JsxEmit.ReactJSX : undefined,
      module: ModuleKind.ESNext,
      target: ScriptTarget.ES2022,
    },
  });
  const jsText = transpiled.outputText;
  const retained = api.createSourceFile("fixture.mjs", jsText);
  let jsCleaned: string;
  try {
    const file = retained.sourceFile;
    const s = new MagicString(jsText);
    for (const node of file.statements) {
      if (ts.isImportDeclaration(node)) {
        const named = node.importClause?.namedBindings;
        if (named && ts.isNamedImports(named)) {
          for (const item of named.elements)
            if (item.propertyName)
              bindImport(item.name.text, item.propertyName.text);
        } else if (
          named &&
          ts.isStringLiteral(node.moduleSpecifier) &&
          node.moduleSpecifier.text.startsWith("effect/")
        ) {
          bindImport(named.name.text, node.moduleSpecifier.text.slice(7));
        }
        s.remove(node.getStart(file), node.getEnd());
        continue;
      }
      if (ts.isExportDeclaration(node)) {
        if (node.exportClause && ts.isNamedExports(node.exportClause)) {
          for (const item of node.exportClause.elements)
            bindings.set(item.name.text, (item.propertyName ?? item.name).text);
        }
        s.remove(node.getStart(file), node.getEnd());
        continue;
      }
      if (ts.isExportAssignment(node)) {
        let defaultName = "defaultExport";
        while (typescript.includes(defaultName)) defaultName += "_";
        const exprText = jsText.slice(
          node.expression.getStart(file),
          node.expression.getEnd(),
        );
        s.overwrite(
          node.getStart(file),
          node.getEnd(),
          `const ${defaultName} = ${exprText};`,
        );
        bindings.set("default", defaultName);
        continue;
      }
      if (
        (ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) &&
        !node.name &&
        node.modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)
      ) {
        let defaultName = "defaultExport";
        while (typescript.includes(defaultName)) defaultName += "_";
        const exportMod = node.modifiers.find(
          (m) => m.kind === ts.SyntaxKind.ExportKeyword,
        );
        const defaultMod = node.modifiers.find(
          (m) => m.kind === ts.SyntaxKind.DefaultKeyword,
        );
        if (exportMod && defaultMod) {
          s.overwrite(
            exportMod.getStart(file),
            defaultMod.getEnd(),
            `const ${defaultName} =`,
          );
          bindings.set("default", defaultName);
        }
        continue;
      }
      if (
        (ts.isVariableStatement(node) ||
          ts.isFunctionDeclaration(node) ||
          ts.isClassDeclaration(node)) &&
        node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
      ) {
        if (ts.isVariableStatement(node)) {
          for (const decl of node.declarationList.declarations)
            collect(decl.name);
        } else if (node.name) {
          bindings.set(
            node.modifiers.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)
              ? "default"
              : node.name.text,
            node.name.text,
          );
        }
        for (const mod of node.modifiers) {
          if (
            mod.kind === ts.SyntaxKind.ExportKeyword ||
            mod.kind === ts.SyntaxKind.DefaultKeyword
          ) {
            s.remove(mod.getStart(file), mod.getEnd());
          }
        }
      }
    }
    jsCleaned = s.toString();
  } finally {
    retained.dispose();
  }

  const scopeKeys = Object.keys(scope);
  const scopeValues = Object.values(scope);

  const exportNames = options?.exports ?? [...bindings.keys()];
  const returnExports = exportNames
    .map((name) => `[${JSON.stringify(name)}]: ${bindings.get(name) ?? name}`)
    .join(", ");
  const returnResult = options?.expression
    ? `(${options.expression})`
    : "undefined";

  // Module declarations can shadow injected helpers such as Effect's Result.
  const functionBody = `
{
${jsCleaned}

return {
  exports: { ${returnExports} },
  result: ${returnResult}
};
}
`;

  const fn = new Function(...scopeKeys, functionBody);
  const evaluated = fn(...scopeValues);

  return {
    exports: evaluated.exports,
    result: evaluated.result,
  };
}

/**
 * Compiles FunkScript source and executes it immediately, returning exported bindings and evaluation result.
 */
export async function compileAndRun(
  source: string,
  options?: CompileAndRunOptions,
): Promise<CompileAndRunResult> {
  const filename = options?.filename ?? "test.fun";
  // Runtime fixtures do not use source maps unless a test explicitly requests one.
  const compileRes = await compile(source, filename, {
    sourcemap: false,
    ...(options?.optimize !== undefined ? { optimize: options.optimize } : {}),
    ...(options?.maxMatchDepth !== undefined
      ? { maxMatchDepth: options.maxMatchDepth }
      : {}),
    ...options?.compileOptions,
  });
  const evalRes = evalTypescript(compileRes.typescript, options);

  const sourceMap = compileRes.map?.toString();
  return {
    typescript: compileRes.typescript,
    ...(sourceMap !== undefined ? { sourceMap } : {}),
    exports: evalRes.exports,
    result: evalRes.result,
  };
}

/**
 * High-level shortcut: compiles FunkScript source and returns the exported bindings directly.
 */
export async function execute(
  source: string,
  options?: CompileAndRunOptions,
): Promise<Record<string, any>> {
  const result = await compileAndRun(source, options);
  return result.exports;
}

/**
 * High-level shortcut: compiles FunkScript source and evaluates an expression within its scope.
 */
export async function evalExpression<T = any>(
  source: string,
  expression: string,
  options?: CompileAndRunOptions,
): Promise<T> {
  const result = await compileAndRun(source, { ...options, expression });
  return result.result as T;
}

// ============================================================================
// 3. Diagnostics & Type Check Helpers
// ============================================================================

export interface DiagnosticExpectation {
  message?: string | RegExp;
  category?: DiagnosticCategory;
  code?: number | string;
  line?: number;
  column?: number;
  file?: string;
}

/**
 * Runs FunkScript type checking on source code, resolving the Effect to a Promise.
 */
export async function typeCheck(
  source: string,
  filename: string = "test.fun",
  options?: CheckOptions,
): Promise<TypeCheckResult> {
  return Effect.runPromise(typeCheckSource(source, filename, options));
}

/**
 * Asserts that the given source code (or TypeCheckResult) produces zero diagnostics.
 */
export async function expectNoDiagnostics(
  sourceOrResult: string | TypeCheckResult,
  filename: string = "test.fun",
  options?: CheckOptions,
): Promise<TypeCheckResult> {
  const result =
    typeof sourceOrResult === "string"
      ? await typeCheck(sourceOrResult, filename, options)
      : sourceOrResult;

  expect(
    result.diagnostics,
    `Expected zero diagnostics, but received ${result.diagnostics.length}: ${result.formattedOutput}`,
  ).toHaveLength(0);
  expect(result.success).toBe(true);

  return result;
}

function matchesDiagnostic(
  diag: TypeCheckDiagnostic,
  expected: string | RegExp | DiagnosticExpectation,
): boolean {
  if (typeof expected === "string") {
    return diag.message.includes(expected);
  }
  if (expected instanceof RegExp) {
    return expected.test(diag.message);
  }
  if (expected.message) {
    const matchesMsg =
      typeof expected.message === "string"
        ? diag.message.includes(expected.message)
        : expected.message.test(diag.message);
    if (!matchesMsg) return false;
  }
  if (expected.category && diag.category !== expected.category) return false;
  if (
    expected.code !== undefined &&
    String(diag.code) !== String(expected.code)
  )
    return false;
  if (expected.line !== undefined && diag.line !== expected.line) return false;
  if (expected.column !== undefined && diag.column !== expected.column)
    return false;
  if (expected.file !== undefined && diag.file !== expected.file) return false;
  return true;
}

/**
 * Asserts that type checking produces at least one diagnostic matching the expectation,
 * and returns the matched diagnostic.
 */
export async function expectDiagnostic(
  sourceOrResult: string | TypeCheckResult,
  expected: string | RegExp | DiagnosticExpectation,
  filename: string = "test.fun",
  options?: CheckOptions,
): Promise<TypeCheckDiagnostic> {
  const result =
    typeof sourceOrResult === "string"
      ? await typeCheck(sourceOrResult, filename, options)
      : sourceOrResult;

  const found = result.diagnostics.find((d) => matchesDiagnostic(d, expected));
  expect(
    found,
    `Expected diagnostic matching ${JSON.stringify(expected)} not found. Available diagnostics:\n${result.formattedOutput || "(none)"}`,
  ).toBeDefined();

  return found!;
}

/**
 * Asserts that type checking produces all the specified expected diagnostics.
 */
export async function expectDiagnostics(
  sourceOrResult: string | TypeCheckResult,
  expectations: Array<string | RegExp | DiagnosticExpectation>,
  filename: string = "test.fun",
  options?: CheckOptions,
): Promise<TypeCheckDiagnostic[]> {
  const result =
    typeof sourceOrResult === "string"
      ? await typeCheck(sourceOrResult, filename, options)
      : sourceOrResult;

  const matched: TypeCheckDiagnostic[] = [];
  for (const expected of expectations) {
    const found = result.diagnostics.find((d) =>
      matchesDiagnostic(d, expected),
    );
    expect(
      found,
      `Expected diagnostic matching ${JSON.stringify(expected)} not found among ${result.diagnostics.length} diagnostics:\n${result.formattedOutput}`,
    ).toBeDefined();
    matched.push(found!);
  }

  return matched;
}
