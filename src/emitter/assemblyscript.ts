import * as syncFs from "node:fs";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import * as ts from "typescript71/ast";
import { API } from "typescript71/sync";
import type { AsDeclaration, Span } from "../ast/types.js";
import { FunkScriptError } from "../errors.js";

let kernelParser: API | undefined;
function parseKernel(code: string) {
  kernelParser ??= new API();
  return kernelParser.createSourceFile("kernel.ts", code);
}

interface AscModule {
  compileString(
    source: string,
    options: object,
  ): Promise<{
    error: unknown;
    binary: Uint8Array | null;
    stderr: { toString(): string };
  }>;
}

const MISSING_ASSEMBLYSCRIPT_CODES = new Set([
  "ERR_MODULE_NOT_FOUND",
  "MODULE_NOT_FOUND",
]);
const ASC_MODULE_SPECIFIER = "assemblyscript/" + "asc";

function isMissingAssemblyScriptError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String(error.code) : "";
  const message = "message" in error ? String(error.message) : "";
  return (
    MISSING_ASSEMBLYSCRIPT_CODES.has(code) && message.includes("assemblyscript")
  );
}

function resolveProjectAssemblyScriptEntry(anchor: string): string | undefined {
  let dir = path.dirname(anchor);
  while (true) {
    const pkgPath = path.join(
      dir,
      "node_modules",
      "assemblyscript",
      "package.json",
    );
    if (syncFs.existsSync(pkgPath)) {
      const pkg = JSON.parse(syncFs.readFileSync(pkgPath, "utf8")) as {
        exports?: {
          "./asc"?: string | { import?: string; default?: string };
        };
      };
      const ascExport = pkg.exports?.["./asc"];
      const rel =
        typeof ascExport === "string"
          ? ascExport
          : (ascExport?.import ?? ascExport?.default ?? "./dist/asc.js");
      return path.resolve(path.dirname(pkgPath), rel);
    }
    const parent = path.dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

/**
 * Resolve and load the optional AssemblyScript compiler from the caller's
 * project before falling back to FunkScript's own module resolution.
 */
export async function loadAssemblyScriptCompiler(
  span?: Span,
  sourcePath?: string,
  options?: {
    importModule?: (specifier: string) => Promise<unknown>;
    resolveSpecifier?: (anchor: string, specifier: string) => string;
  },
): Promise<AscModule> {
  const importModule =
    options?.importModule ?? ((specifier: string) => import(specifier));

  const candidates: string[] = [];
  const anchors = [
    ...(sourcePath
      ? [
          path.isAbsolute(sourcePath)
            ? sourcePath
            : path.resolve(process.cwd(), sourcePath),
        ]
      : []),
    path.join(process.cwd(), "package.json"),
  ];

  for (const anchor of anchors) {
    try {
      const resolvedPath = options?.resolveSpecifier
        ? options.resolveSpecifier(anchor, ASC_MODULE_SPECIFIER)
        : resolveProjectAssemblyScriptEntry(anchor);
      if (resolvedPath) {
        const resolvedUrl = pathToFileURL(resolvedPath).href;
        if (!candidates.includes(resolvedUrl)) {
          candidates.push(resolvedUrl);
        }
      }
    } catch (error) {
      if (!isMissingAssemblyScriptError(error)) throw error;
    }
  }
  if (!options?.resolveSpecifier) {
    candidates.push(ASC_MODULE_SPECIFIER);
  }

  for (const specifier of candidates) {
    try {
      return (await importModule(specifier)) as AscModule;
    } catch (error) {
      if (!isMissingAssemblyScriptError(error)) throw error;
    }
  }

  throw new FunkScriptError(
    "AssemblyScript blocks ('as { ... }') require the optional 'assemblyscript' package. Install it in your project (e.g. 'npm install -D assemblyscript' or 'bun add -d assemblyscript').",
    span,
  );
}

const cache = new Map<string, string>();
const prepared = new WeakMap<AsDeclaration, string>();

const SCALAR_TYPES = new Set(["i32", "u32", "i64", "u64", "f32", "f64"]);
const BOOLEAN_TYPES = new Set(["bool", "boolean"]);
const BIGINT_SCALAR_TYPES = new Set(["i64", "u64"]);
const TYPED_ARRAY_TYPES = new Set([
  "Float32Array",
  "Float64Array",
  "Int32Array",
  "Uint32Array",
  "Uint8Array",
  "Int8Array",
  "Uint16Array",
  "Int16Array",
  "Uint8ClampedArray",
  "BigInt64Array",
  "BigUint64Array",
  "Int64Array",
  "Uint64Array",
]);

function parseArrayElementType(t: string): string | null {
  const trimmed = t.trim();
  if (trimmed.endsWith("[]")) return trimmed.slice(0, -2).trim();
  const match = /^Array<(.+)>$/.exec(trimmed);
  if (match) return match[1].trim();
  return null;
}

function parseTupleElementTypeList(t: string): string[] | null {
  const trimmed = t.trim();
  if (!trimmed.startsWith("[") || !trimmed.endsWith("]")) return null;
  const inner = trimmed.slice(1, -1).trim();
  if (inner === "") return [];
  const elements: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i];
    if (c === "[" || c === "<" || c === "{" || c === "(") depth++;
    else if (c === "]" || c === ">" || c === "}" || c === ")") depth--;
    else if (c === "," && depth === 0) {
      elements.push(inner.slice(start, i).trim());
      start = i + 1;
    }
  }
  elements.push(inner.slice(start).trim());
  return elements;
}

function tupleClassName(elements: string[]): string {
  const sanitize = (s: string) => s.replace(/[^a-zA-Z0-9_]/g, "_");
  return `__fs_tuple_${elements.length}_${elements.map(sanitize).join("_")}`;
}

function safeArrayElemName(elem: string): string {
  if (BOOLEAN_TYPES.has(elem)) return "bool";
  const tupleElems = parseTupleElementTypeList(elem);
  return tupleElems ? tupleClassName(tupleElems) : elem;
}

type AsTypeDesc =
  | { kind: "void" }
  | { kind: "bool" }
  | { kind: "string" }
  | { kind: "typedArray"; jsType: string }
  | { kind: "struct"; className: string }
  | { kind: "tuple"; elemTypes: string[]; className: string }
  | { kind: "array"; elemType: string; safeElem: string }
  | { kind: "scalar"; type: string; isBigInt: boolean }
  | { kind: "unknown"; type: string };

const SCALAR_READ_NORMALIZE: Record<
  string,
  (expr: string, castScalar: boolean) => string
> = {
  i64: (expr, cast) => `BigInt.asIntN(64, ${expr}${cast ? " as bigint" : ""})`,
  u64: (expr, cast) => `BigInt.asUintN(64, ${expr}${cast ? " as bigint" : ""})`,
  u32: (expr, cast) =>
    cast ? `(${expr} as number >>> 0)` : `((${expr}) >>> 0)`,
};

const SCALAR_INVALID_EXPR: Record<string, (valExpr: string) => string> = {
  i64: (v) =>
    `typeof ${v} !== "bigint" || ${v} < -9223372036854775808n || ${v} > 9223372036854775807n`,
  u64: (v) =>
    `typeof ${v} !== "bigint" || ${v} < 0n || ${v} > 18446744073709551615n`,
  i32: (v) =>
    `!Number.isInteger(${v}) || ${v} < -2147483648 || ${v} > 2147483647`,
  u32: (v) => `!Number.isInteger(${v}) || ${v} < 0 || ${v} > 4294967295`,
  f32: (v) =>
    `!Number.isFinite(${v}) || Math.abs(${v}) > 3.4028234663852886e38`,
  f64: (v) => `!Number.isFinite(${v})`,
};

function describeAsType(
  type: string,
  classes: ReadonlyMap<string, unknown>,
): AsTypeDesc {
  if (type === "void") return { kind: "void" };
  if (BOOLEAN_TYPES.has(type)) return { kind: "bool" };
  if (type === "string") return { kind: "string" };
  if (TYPED_ARRAY_TYPES.has(type)) {
    return { kind: "typedArray", jsType: toJsTypedArray(type) };
  }
  if (classes.has(type)) return { kind: "struct", className: type };
  const elemTypes = parseTupleElementTypeList(type);
  if (elemTypes) {
    return { kind: "tuple", elemTypes, className: tupleClassName(elemTypes) };
  }
  const elemType = parseArrayElementType(type);
  if (elemType) {
    return { kind: "array", elemType, safeElem: safeArrayElemName(elemType) };
  }
  if (SCALAR_TYPES.has(type)) {
    return {
      kind: "scalar",
      type,
      isBigInt: BIGINT_SCALAR_TYPES.has(type),
    };
  }
  return { kind: "unknown", type };
}

function isMarshalledDesc(desc: AsTypeDesc): boolean {
  return (
    desc.kind === "typedArray" ||
    desc.kind === "string" ||
    desc.kind === "struct" ||
    desc.kind === "tuple" ||
    desc.kind === "array"
  );
}

function isHandleEligibleDesc(desc: AsTypeDesc): boolean {
  return (
    desc.kind === "typedArray" ||
    desc.kind === "struct" ||
    desc.kind === "tuple" ||
    desc.kind === "array"
  );
}

function usesHeapOrSimd(source: ts.SourceFile): boolean {
  let found = false;
  const visit = (node: ts.Node): void => {
    if (found) return;
    if (ts.isNewExpression(node)) {
      found = true;
      return;
    }
    if (
      ts.isIdentifier(node) &&
      (node.text === "v128" ||
        node.text === "Array" ||
        TYPED_ARRAY_TYPES.has(node.text))
    ) {
      found = true;
      return;
    }
    node.forEachChild(visit);
  };
  visit(source);
  return found;
}

function assemblyScriptValueType(type: string): string {
  if (BOOLEAN_TYPES.has(type)) return "bool";
  const tuple = parseTupleElementTypeList(type);
  return tuple ? tupleClassName(tuple) : type;
}

function transformKernelSource(code: string): {
  transformed: string;
  allTuples: Map<string, string[]>;
} {
  const retained = parseKernel(code);
  const source = retained.sourceFile;
  try {
    const replacements: { start: number; end: number; text: string }[] = [];
    const allTuples = new Map<string, string[]>();

    function recordTuple(elemTypes: string[]) {
      const name = tupleClassName(elemTypes);
      if (!allTuples.has(name)) {
        allTuples.set(name, elemTypes);
        for (const e of elemTypes) {
          const inner = parseTupleElementTypeList(e);
          if (inner) recordTuple(inner);
        }
      }
      return name;
    }

    const tupleVarTypes = new Map<string, string[]>();
    function preScan(node: ts.Node) {
      if (
        ts.isParameterDeclaration(node) &&
        node.type &&
        ts.isTupleTypeNode(node.type)
      ) {
        const elemTypes = node.type.elements.map((e) =>
          e.getText(source).trim(),
        );
        tupleVarTypes.set(node.name.getText(source), elemTypes);
      }
      if (
        ts.isVariableDeclaration(node) &&
        node.type &&
        ts.isTupleTypeNode(node.type)
      ) {
        const elemTypes = node.type.elements.map((e) =>
          e.getText(source).trim(),
        );
        tupleVarTypes.set(node.name.getText(source), elemTypes);
      }
      node.forEachChild(preScan);
    }
    preScan(source);

    function scan(node: ts.Node) {
      if (ts.isTupleTypeNode(node)) {
        const elemTypes = node.elements.map((e) => e.getText(source).trim());
        const clsName = recordTuple(elemTypes);
        replacements.push({
          start: node.getStart(source),
          end: node.getEnd(),
          text: clsName,
        });
      }
      if (
        ts.isElementAccessExpression(node) &&
        ts.isNumericLiteral(node.argumentExpression)
      ) {
        const exprText = node.expression.getText(source);
        if (tupleVarTypes.has(exprText)) {
          const idx = node.argumentExpression.text;
          replacements.push({
            start: node.getStart(source),
            end: node.getEnd(),
            text: `${exprText}._${idx}`,
          });
        }
      }
      if (
        ts.isVariableDeclaration(node) &&
        node.type &&
        ts.isTupleTypeNode(node.type)
      ) {
        if (node.initializer && ts.isArrayLiteralExpression(node.initializer)) {
          const elemTypes = node.type.elements.map((e) =>
            e.getText(source).trim(),
          );
          const clsName = recordTuple(elemTypes);
          replacements.push({
            start: node.initializer.getStart(source),
            end: node.initializer.getStart(source) + 1,
            text: `__fs_make_${clsName}(`,
          });
          replacements.push({
            start: node.initializer.getEnd() - 1,
            end: node.initializer.getEnd(),
            text: `)`,
          });
        }
      }
      if (
        ts.isReturnStatement(node) &&
        node.expression &&
        ts.isArrayLiteralExpression(node.expression)
      ) {
        let parent = node.parent;
        while (
          parent &&
          !ts.isFunctionDeclaration(parent) &&
          !ts.isArrowFunction(parent) &&
          !ts.isFunctionExpression(parent) &&
          !ts.isMethodDeclaration(parent)
        ) {
          parent = parent.parent;
        }
        if (parent && parent.type && ts.isTupleTypeNode(parent.type)) {
          const elemTypes = parent.type.elements.map((e) =>
            e.getText(source).trim(),
          );
          const clsName = recordTuple(elemTypes);
          replacements.push({
            start: node.expression.getStart(source),
            end: node.expression.getStart(source) + 1,
            text: `__fs_make_${clsName}(`,
          });
          replacements.push({
            start: node.expression.getEnd() - 1,
            end: node.expression.getEnd(),
            text: `)`,
          });
        }
      }
      if (
        ts.isArrowFunction(node) &&
        node.type &&
        ts.isTupleTypeNode(node.type) &&
        ts.isArrayLiteralExpression(node.body)
      ) {
        const elemTypes = node.type.elements.map((e) =>
          e.getText(source).trim(),
        );
        const clsName = recordTuple(elemTypes);
        replacements.push({
          start: node.body.getStart(source),
          end: node.body.getStart(source) + 1,
          text: `__fs_make_${clsName}(`,
        });
        replacements.push({
          start: node.body.getEnd() - 1,
          end: node.body.getEnd(),
          text: `)`,
        });
      }
      node.forEachChild(scan);
    }

    scan(source);

    replacements.sort((a, b) => b.start - a.start);
    let transformed = code;
    for (const r of replacements) {
      transformed =
        transformed.slice(0, r.start) + r.text + transformed.slice(r.end);
    }
    return { transformed, allTuples };
  } finally {
    retained.dispose();
  }
}

const toJsTypedArray = (t: string): string =>
  t === "Int64Array"
    ? "BigInt64Array"
    : t === "Uint64Array"
      ? "BigUint64Array"
      : t;

/** Compile a numeric, string, boolean, struct, tuple, or array kernel with SIMD enabled. */
export async function prepareAssemblyScript(
  decl: AsDeclaration,
  sourcePath?: string,
): Promise<void> {
  const { transformed, allTuples } = transformKernelSource(decl.code);
  const retained = parseKernel(decl.code);
  const source = retained.sourceFile;
  try {
    const signatures: { name: string; params: string[]; result: string }[] = [];
    const classes = new Map<
      string,
      { name: string; fields: { name: string; type: string }[] }
    >();

    for (const statement of source.statements) {
      if (ts.isClassDeclaration(statement) && statement.name) {
        const fields: { name: string; type: string }[] = [];
        for (const member of statement.members) {
          if (ts.isPropertyDeclaration(member) && member.name) {
            const fieldName = member.name.getText(source);
            const fieldType = member.type?.getText(source) ?? "";
            fields.push({ name: fieldName, type: fieldType });
          }
        }
        classes.set(statement.name.text, { name: statement.name.text, fields });
      }
    }

    const isValidFieldType = (t: string): boolean => {
      const desc = describeAsType(t, classes);
      switch (desc.kind) {
        case "bool":
        case "string":
        case "typedArray":
        case "struct":
        case "scalar":
          return true;
        case "array": {
          const elemDesc = describeAsType(desc.elemType, classes);
          return (
            elemDesc.kind === "scalar" ||
            elemDesc.kind === "bool" ||
            elemDesc.kind === "string" ||
            elemDesc.kind === "struct" ||
            (elemDesc.kind === "tuple" &&
              elemDesc.elemTypes.every(isValidFieldType))
          );
        }
        case "tuple":
          return (
            desc.elemTypes.length > 0 && desc.elemTypes.every(isValidFieldType)
          );
        default:
          return false;
      }
    };

    const isValidParamType = (p: string) => isValidFieldType(p);
    const isValidReturnType = (r: string) =>
      r === "void" || isValidFieldType(r);

    for (const statement of source.statements) {
      if (
        ts.isImportDeclaration(statement) ||
        ts.isExportDeclaration(statement)
      ) {
        throw new FunkScriptError(
          "AssemblyScript blocks cannot import or re-export modules",
          decl.span,
        );
      }
      if (ts.isClassDeclaration(statement)) {
        const cls = classes.get(statement.name?.text ?? "");
        if (cls) {
          for (const f of cls.fields) {
            if (!isValidFieldType(f.type)) {
              throw new FunkScriptError(
                `AssemblyScript struct '${cls.name}' has unsupported field type '${f.type}'`,
                decl.span,
              );
            }
          }
        }
        continue;
      }
      if (
        !(
          statement as ts.Statement & Partial<ts.ModifiersBase>
        ).modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
      )
        continue;
      if (
        !ts.isFunctionDeclaration(statement) ||
        !statement.name ||
        statement.typeParameters?.length ||
        !statement.body
      ) {
        throw new FunkScriptError(
          "AssemblyScript blocks may only export numeric functions or struct classes",
          decl.span,
        );
      }
      const result = statement.type?.getText(source) ?? "";
      const params = statement.parameters.map(
        (p) => p.type?.getText(source) ?? "",
      );
      if (
        !isValidReturnType(result) ||
        params.some((p) => !isValidParamType(p)) ||
        statement.parameters.some(
          (p) => p.dotDotDotToken || p.questionToken || p.initializer,
        )
      ) {
        throw new FunkScriptError(
          "AssemblyScript exports require explicit i32, u32, f32, or f64, or TypedArray parameter and return types",
          decl.span,
        );
      }
      signatures.push({ name: statement.name.text, params, result });
    }
    if (!signatures.length)
      throw new FunkScriptError(
        "AssemblyScript block must export at least one numeric function",
        decl.span,
      );
    let binary = cache.get(decl.code);
    if (!binary) {
      try {
        const asc = await loadAssemblyScriptCompiler(decl.span, sourcePath);
        let compileSource =
          transformed +
          "\nclass BigInt64Array extends Int64Array {}\nclass BigUint64Array extends Uint64Array {}\nexport function __funkscript_reset_heap(): void { __reset(); }\n";

        for (const [clsName, elemTypes] of allTuples) {
          const fieldsDef = elemTypes
            .map((t, fi) => `  _${fi}: ${assemblyScriptValueType(t)};`)
            .join("\n");
          let opDef = "";
          const firstType = elemTypes[0];
          if (elemTypes.every((t) => t === firstType)) {
            const asElem = assemblyScriptValueType(firstType);
            const branches = elemTypes
              .map((_, fi) => `if (index == ${fi}) return this._${fi};`)
              .join(" ");
            opDef = `\n  @operator("[]")\n  __get(index: i32): ${asElem} { ${branches} return this._0; }`;
          }
          compileSource += `class ${clsName} {\n${fieldsDef}${opDef}\n}\n`;

          const ctorParams = elemTypes
            .map((t, fi) => `_${fi}: ${assemblyScriptValueType(t)}`)
            .join(", ");
          const ctorBody = elemTypes
            .map((_, fi) => `o._${fi} = _${fi};`)
            .join(" ");
          compileSource += `export function __fs_make_${clsName}(${ctorParams}): ${clsName} { const o = changetype<${clsName}>(__new(offsetof<${clsName}>(), idof<${clsName}>())); ${ctorBody} return o; }\n`;

          for (let fi = 0; fi < elemTypes.length; fi++) {
            const t = elemTypes[fi];
            const asType = assemblyScriptValueType(t);
            compileSource += `export function __fs_get_${clsName}_${fi}(o: ${clsName}): ${asType} { return o._${fi}; }\n`;
          }
        }

        for (const cls of classes.values()) {
          for (const field of cls.fields) {
            const asFieldType = assemblyScriptValueType(field.type);
            compileSource += `export function __fs_get_${cls.name}_${field.name}(obj: ${cls.name}): ${asFieldType} { return obj.${field.name}; }\n`;
          }
          const ctorParams = cls.fields
            .map((f) => {
              const asType = assemblyScriptValueType(f.type);
              return `${f.name}: ${asType}`;
            })
            .join(", ");
          const ctorBody = cls.fields
            .map((f) => `o.${f.name} = ${f.name};`)
            .join(" ");
          compileSource += `export function __fs_make_${cls.name}(${ctorParams}): ${cls.name} { const o = changetype<${cls.name}>(__new(offsetof<${cls.name}>(), idof<${cls.name}>())); ${ctorBody} return o; }\n`;
        }

        const arrayElemTypes = new Set<string>();
        const registerArray = (t: string) => {
          const elem = parseArrayElementType(t);
          if (elem) arrayElemTypes.add(elem);
          const tupleElems = parseTupleElementTypeList(t);
          if (tupleElems) {
            for (const te of tupleElems) registerArray(te);
          }
        };
        for (const cls of classes.values()) {
          for (const f of cls.fields) registerArray(f.type);
        }
        for (const sig of signatures) {
          registerArray(sig.result);
          for (const p of sig.params) registerArray(p);
        }
        for (const [, elemTypes] of allTuples) {
          for (const t of elemTypes) registerArray(t);
        }

        for (const elem of arrayElemTypes) {
          const asElem = assemblyScriptValueType(elem);
          const safeElem = safeArrayElemName(elem);
          compileSource += `export function __fs_arr_len_${safeElem}(arr: ${asElem}[]): i32 { return arr.length; }\n`;
          compileSource += `export function __fs_arr_get_${safeElem}(arr: ${asElem}[], i: i32): ${asElem} { return arr[i]; }\n`;
          compileSource += `export function __fs_arr_make_${safeElem}(len: i32): ${asElem}[] { return new Array<${asElem}>(len); }\n`;
          compileSource += `export function __fs_arr_set_${safeElem}(arr: ${asElem}[], i: i32, val: ${asElem}): void { arr[i] = val; }\n`;
        }
        const result = await asc.compileString(compileSource, {
          optimizeLevel: 3,
          runtime: "stub",
          exportRuntime: true,
          enable: ["simd"],
        });
        if (result.error || !result.binary) {
          const detail = result.stderr.toString();
          const location = /(?:input|stdin)\.ts\((\d+),(\d+)\)/.exec(detail);
          if (location && decl.codeStart) {
            const line = Number(location[1]);
            const column = Number(location[2]);
            const lines = decl.code.split("\n");
            if (
              line >= 1 &&
              line <= lines.length &&
              column >= 1 &&
              column <= lines[line - 1].length + 1
            ) {
              const preceding = lines
                .slice(0, line - 1)
                .reduce((sum, part) => sum + part.length + 1, 0);
              const start = {
                offset: decl.codeStart.offset + preceding + column - 1,
                line: decl.codeStart.line + line - 1,
                column:
                  line === 1 ? decl.codeStart.column + column - 1 : column,
              };
              throw new FunkScriptError(
                `AssemblyScript compilation failed: ${detail}`,
                {
                  start,
                  end: {
                    ...start,
                    offset: start.offset + 1,
                    column: start.column + 1,
                  },
                },
              );
            }
          }
          throw new Error(detail);
        }
        const wasm = (
          globalThis as unknown as { WebAssembly?: typeof WebAssembly }
        ).WebAssembly;
        if (!wasm) {
          throw new Error(
            "WebAssembly is not supported in the current environment",
          );
        }
        const imports: { module: string; name: string; kind: string }[] =
          wasm.Module.imports(new wasm.Module(result.binary));
        if (
          imports.some(
            (i) =>
              i.module !== "env" || i.name !== "abort" || i.kind !== "function",
          )
        )
          throw new Error("AssemblyScript kernel has unsupported imports");
        binary = Buffer.from(result.binary).toString("base64");
        if (cache.size >= 64) cache.delete(cache.keys().next().value!);
        cache.set(decl.code, binary);
      } catch (cause) {
        if (cause instanceof FunkScriptError) throw cause;
        throw new FunkScriptError(
          `AssemblyScript compilation failed: ${String(cause)}`,
          decl.span,
        );
      }
    }
    prepared.set(decl, binary);
  } finally {
    retained.dispose();
  }
}

export function emitAssemblyScript(decl: AsDeclaration): string {
  const binary = prepared.get(decl) ?? cache.get(decl.code);
  if (!binary)
    throw new FunkScriptError(
      "AssemblyScript block has not been compiled",
      decl.span,
    );
  const retained = parseKernel(decl.code);
  const source = retained.sourceFile;
  try {
    const classes = new Map<
      string,
      { name: string; fields: { name: string; type: string }[] }
    >();
    for (const statement of source.statements) {
      if (ts.isClassDeclaration(statement) && statement.name) {
        const fields: { name: string; type: string }[] = [];
        for (const member of statement.members) {
          if (ts.isPropertyDeclaration(member) && member.name) {
            const fieldName = member.name.getText(source);
            const fieldType = member.type?.getText(source) ?? "";
            fields.push({ name: fieldName, type: fieldType });
          }
        }
        classes.set(statement.name.text, { name: statement.name.text, fields });
      }
    }

    const signatures = source.statements
      .filter(ts.isFunctionDeclaration)
      .filter((s) =>
        s.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword),
      )
      .map((s) => ({
        name: s.name!.text,
        params: s.parameters.map((p) => ({
          type: p.type?.getText(source) ?? "",
          name: p.name.getText(source),
        })),
        result: s.type?.getText(source) ?? "void",
      }));

    const prefix = `__funWasm${decl.span.start.offset}`;
    const lines = [
      `let ${prefix}Instance: Record<string, unknown> | undefined;`,
      `const ${prefix}Get = (): Record<string, unknown> => {`,
      `  if (${prefix}Instance !== undefined) return ${prefix}Instance;`,
      `  const bytes = Uint8Array.from(atob(${JSON.stringify(binary)}), c => c.charCodeAt(0));`,
      `  const runtime = (globalThis as unknown as { WebAssembly: { Module: new (bytes: Uint8Array) => object; Instance: new (module: object, imports: { env: { abort: () => never } }) => { exports: Record<string, unknown> } } }).WebAssembly;`,
      `  return ${prefix}Instance = new runtime.Instance(new runtime.Module(bytes), { env: { abort: () => { throw new Error("AssemblyScript abort"); } } }).exports;`,
      `};`,
      `class ${prefix}WasmHandle<T = unknown> {`,
      `  readonly _tag = "WasmHandle" as const;`,
      `  constructor(readonly ptr: number, readonly read: () => T) {}`,
      `};`,
      `const ${prefix}Alloc = (exports: Record<string, unknown>, arr: ArrayBufferView, Ctor: { new (buffer: ArrayBuffer, byteOffset: number, length: number): { set(source: any): void }; BYTES_PER_ELEMENT: number }): { viewPtr: number; bufPtr: number; arr: ArrayBufferView; Ctor: { new (buffer: ArrayBuffer, byteOffset: number, length: number): { set(source: any): void }; BYTES_PER_ELEMENT: number } } => {`,
      `  const byteLength = arr.byteLength;`,
      `  const newFn = exports.__new as (size: number, id: number) => number;`,
      `  const bufPtr = newFn(byteLength, 0);`,
      `  const viewPtr = newFn(12, 0);`,
      `  const mem = (exports.memory as { buffer: ArrayBuffer }).buffer;`,
      `  const mem32 = new Uint32Array(mem);`,
      `  mem32[viewPtr >> 2] = bufPtr;`,
      `  mem32[(viewPtr + 4) >> 2] = bufPtr;`,
      `  mem32[(viewPtr + 8) >> 2] = byteLength;`,
      `  new Ctor(mem, bufPtr, (arr as unknown as { length: number }).length).set(arr as any);`,
      `  return { viewPtr, bufPtr, arr, Ctor };`,
      `};`,
      `const ${prefix}Read = <T extends { slice(): T }>(exports: Record<string, unknown>, ptr: number, Ctor: { new (buffer: ArrayBuffer, byteOffset: number, length: number): T; BYTES_PER_ELEMENT: number }): T => {`,
      `  const mem = (exports.memory as { buffer: ArrayBuffer }).buffer;`,
      `  const mem32 = new Uint32Array(mem);`,
      `  const dataStart = mem32[(ptr + 4) >> 2];`,
      `  const byteLength = mem32[(ptr + 8) >> 2];`,
      `  const len = byteLength / Ctor.BYTES_PER_ELEMENT;`,
      `  return new Ctor(mem, dataStart, len).slice();`,
      `};`,
      `const ${prefix}Sync = (exports: Record<string, unknown>, handle: { viewPtr: number; bufPtr: number; arr: ArrayBufferView; Ctor: { new (buffer: ArrayBuffer, byteOffset: number, length: number): { set(source: any): void }; BYTES_PER_ELEMENT: number } }): void => {`,
      `  const mem = (exports.memory as { buffer: ArrayBuffer }).buffer;`,
      `  (handle.arr as unknown as { set(source: unknown): void }).set(new handle.Ctor(mem, handle.bufPtr, (handle.arr as unknown as { length: number }).length));`,
      `};`,
      `const ${prefix}AllocString = (exports: Record<string, unknown>, str: string): number => {`,
      `  const buf = new Uint16Array(str.length);`,
      `  for (let i = 0; i < str.length; i++) buf[i] = str.charCodeAt(i);`,
      `  const byteLength = buf.byteLength;`,
      `  const newFn = exports.__new as (size: number, id: number) => number;`,
      `  const ptr = newFn(byteLength, 2);`,
      `  const mem = (exports.memory as { buffer: ArrayBuffer }).buffer;`,
      `  new Uint8Array(mem, ptr, byteLength).set(new Uint8Array(buf.buffer));`,
      `  return ptr;`,
      `};`,
      `const ${prefix}ReadString = (exports: Record<string, unknown>, ptr: number): string => {`,
      `  if (!ptr) return "";`,
      `  const mem = (exports.memory as { buffer: ArrayBuffer }).buffer;`,
      `  const len = new Uint32Array(mem, ptr - 4, 1)[0];`,
      `  return new TextDecoder("utf-16le").decode(new Uint8Array(mem, ptr, len));`,
      `};`,
    ];

    const toTsType = (t: string): string => {
      const desc = describeAsType(t, classes);
      switch (desc.kind) {
        case "void":
          return "void";
        case "bool":
          return "boolean";
        case "string":
          return "string";
        case "typedArray":
          return desc.jsType;
        case "scalar":
          return desc.isBigInt ? "bigint" : "number";
        case "array":
          return `readonly ${toTsType(desc.elemType)}[]`;
        case "tuple":
          return `readonly [${desc.elemTypes.map(toTsType).join(", ")}]`;
        default:
          return t;
      }
    };

    const isHandleEligible = (t: string): boolean =>
      isHandleEligibleDesc(describeAsType(t, classes));

    const toTsParamType = (t: string): string => {
      const base = toTsType(t);
      return isHandleEligible(t)
        ? `${base} | ${prefix}WasmHandle<${base}>`
        : base;
    };

    const emitReadValue = (
      rawExpr: string,
      type: string,
      castScalar = false,
    ): string => {
      const desc = describeAsType(type, classes);
      switch (desc.kind) {
        case "bool":
          return `Boolean(${rawExpr})`;
        case "string":
          return `${prefix}ReadString(exports, ${rawExpr})`;
        case "typedArray":
          return `${prefix}Read(exports, ${rawExpr}, ${desc.jsType})`;
        case "struct":
        case "tuple":
          return `${prefix}Read_${desc.className}(exports, ${rawExpr})`;
        case "array":
          return `${prefix}Read_Array_${desc.safeElem}(exports, ${rawExpr})`;
        case "scalar": {
          const normalize = SCALAR_READ_NORMALIZE[desc.type];
          return normalize ? normalize(rawExpr, castScalar) : rawExpr;
        }
        default:
          return rawExpr;
      }
    };

    const emitAllocValue = (
      targetVar: string,
      valExpr: string,
      type: string,
      slot: number,
    ): string => {
      const desc = describeAsType(type, classes);
      switch (desc.kind) {
        case "bool":
          return `  const ${targetVar} = ${valExpr} ? 1 : 0;`;
        case "string":
          return `  const ${targetVar} = ${prefix}AllocString(exports, ${valExpr});`;
        case "typedArray":
          return `  const __h${slot} = ${prefix}Alloc(exports, ${valExpr}, ${desc.jsType});\n  const ${targetVar} = __h${slot}.viewPtr;`;
        case "struct":
        case "tuple":
          return `  const ${targetVar} = ${prefix}Alloc_${desc.className}(exports, ${valExpr});`;
        case "array":
          return `  const ${targetVar} = ${prefix}Alloc_Array_${desc.safeElem}(exports, ${valExpr});`;
        default:
          return `  const ${targetVar} = ${valExpr};`;
      }
    };

    const { allTuples } = transformKernelSource(decl.code);
    const registerTuple = (t: string) => {
      const tupleElems = parseTupleElementTypeList(t);
      if (tupleElems) {
        const name = tupleClassName(tupleElems);
        if (!allTuples.has(name)) {
          allTuples.set(name, tupleElems);
          for (const te of tupleElems) registerTuple(te);
        }
      }
    };
    for (const cls of classes.values()) {
      for (const f of cls.fields) registerTuple(f.type);
    }
    for (const sig of signatures) {
      registerTuple(sig.result);
      for (const p of sig.params) registerTuple(p.type);
    }

    const arrayElemTypes = new Set<string>();
    const registerArray = (t: string) => {
      const elem = parseArrayElementType(t);
      if (elem) arrayElemTypes.add(elem);
      const tupleElems = parseTupleElementTypeList(t);
      if (tupleElems) {
        for (const te of tupleElems) registerArray(te);
      }
    };
    for (const cls of classes.values()) {
      for (const f of cls.fields) registerArray(f.type);
    }
    for (const sig of signatures) {
      registerArray(sig.result);
      for (const p of sig.params) registerArray(p.type);
    }
    for (const [, elemTypes] of allTuples) {
      for (const t of elemTypes) registerArray(t);
    }

    for (const [clsName, elemTypes] of allTuples) {
      lines.push(
        `function ${prefix}Read_${clsName}(exports: Record<string, unknown>, ptr: number): readonly [${elemTypes.map(toTsType).join(", ")}] {`,
        `  return [`,
        ...elemTypes.map((t, fi) => {
          const getter = `(exports.__fs_get_${clsName}_${fi} as (p: number) => any)(ptr)`;
          return `    ${emitReadValue(getter, t)},`;
        }),
        `  ] as const;`,
        `}`,
        `function ${prefix}Alloc_${clsName}(exports: Record<string, unknown>, tup: readonly [${elemTypes.map(toTsType).join(", ")}]): number {`,
        ...elemTypes.map((t, fi) =>
          emitAllocValue(`__f${fi}`, `tup[${fi}]`, t, fi),
        ),
        `  return (exports.__fs_make_${clsName} as (...args: any[]) => number)(${elemTypes.map((_, fi) => `__f${fi}`).join(", ")});`,
        `}`,
      );
    }

    for (const elem of arrayElemTypes) {
      const safeElem = safeArrayElemName(elem);
      const elemDesc = describeAsType(elem, classes);
      const tsElem = toTsType(elem);
      const elemReadExpr = emitReadValue("raw", elem);

      const needsTempAlloc =
        elemDesc.kind === "string" ||
        elemDesc.kind === "struct" ||
        elemDesc.kind === "tuple";
      const itemAllocExpr = (() => {
        if (elemDesc.kind === "string")
          return `const __v = ${prefix}AllocString(exports, item);`;
        if (elemDesc.kind === "struct" || elemDesc.kind === "tuple")
          return `const __v = ${prefix}Alloc_${elemDesc.className}(exports, item);`;
        return "";
      })();
      const itemVal = (() => {
        if (elemDesc.kind === "bool") return "item ? 1 : 0";
        if (needsTempAlloc) return "__v";
        if (elem === "u32") return "(item >>> 0)";
        return "item";
      })();

      lines.push(
        `function ${prefix}Read_Array_${safeElem}(exports: Record<string, unknown>, ptr: number): ${tsElem}[] {`,
        `  if (!ptr) return [];`,
        `  const len = (exports.__fs_arr_len_${safeElem} as (p: number) => number)(ptr);`,
        `  const res: ${tsElem}[] = new Array(len);`,
        `  for (let i = 0; i < len; i++) {`,
        `    const raw = (exports.__fs_arr_get_${safeElem} as (p: number, i: number) => any)(ptr, i);`,
        `    res[i] = ${elemReadExpr};`,
        `  }`,
        `  return res;`,
        `}`,
        `function ${prefix}Alloc_Array_${safeElem}(exports: Record<string, unknown>, arr: readonly ${tsElem}[]): number {`,
        `  const len = arr.length;`,
        `  const arrPtr = (exports.__fs_arr_make_${safeElem} as (n: number) => number)(len);`,
        `  for (let i = 0; i < len; i++) {`,
        `    const item = arr[i];`,
        `    ${itemAllocExpr}`,
        `    (exports.__fs_arr_set_${safeElem} as (a: number, i: number, v: any) => void)(arrPtr, i, ${itemVal});`,
        `  }`,
        `  return arrPtr;`,
        `}`,
      );
    }

    for (const cls of classes.values()) {
      lines.push(
        `export type ${cls.name} = {`,
        ...cls.fields.map((f) => `  readonly ${f.name}: ${toTsType(f.type)};`),
        `};`,
        `function ${prefix}Read_${cls.name}(exports: Record<string, unknown>, ptr: number): ${cls.name} {`,
        `  return {`,
        ...cls.fields.map((f) => {
          const getter = `(exports.__fs_get_${cls.name}_${f.name} as (p: number) => any)(ptr)`;
          return `    ${f.name}: ${emitReadValue(getter, f.type)},`;
        }),
        `  };`,
        `}`,
        `function ${prefix}Alloc_${cls.name}(exports: Record<string, unknown>, obj: ${cls.name}): number {`,
        ...cls.fields.map((f, fi) =>
          emitAllocValue(`__f${fi}`, `obj.${f.name}`, f.type, fi),
        ),
        `  return (exports.__fs_make_${cls.name} as (...args: any[]) => number)(${cls.fields.map((_, fi) => `__f${fi}`).join(", ")});`,
        `}`,
      );
    }

    const generateValidation = (
      valExpr: string,
      type: string,
      fnName: string,
      paramName: string,
    ): string => {
      const desc = describeAsType(type, classes);
      const failInput = (expected: string) =>
        `return Effect.fail({ _tag: "WasmInputError" as const, function: ${JSON.stringify(fnName)}, parameter: ${JSON.stringify(paramName)}, expected: ${JSON.stringify(expected)}, value: ${valExpr} });`;
      const handlePrefix = isHandleEligibleDesc(desc)
        ? `if (typeof ${valExpr} === "object" && ${valExpr} !== null && (((${valExpr} as any)._tag === "WasmHandle") || (${valExpr} as any) instanceof ${prefix}WasmHandle)) {} else `
        : "";
      switch (desc.kind) {
        case "bool":
          return `if (typeof ${valExpr} !== "boolean") ${failInput("boolean")}`;
        case "typedArray":
          return `${handlePrefix}if (!(${valExpr} instanceof ${desc.jsType})) ${failInput(desc.jsType)}`;
        case "string":
          return `${handlePrefix}if (typeof ${valExpr} !== "string") ${failInput("string")}`;
        case "struct":
          return `${handlePrefix}if (typeof ${valExpr} !== "object" || ${valExpr} === null) ${failInput(desc.className)}`;
        case "array":
          return `${handlePrefix}if (!Array.isArray(${valExpr})) ${failInput("Array")}`;
        case "tuple": {
          const head = `${handlePrefix}if (!Array.isArray(${valExpr}) || ${valExpr}.length !== ${desc.elemTypes.length}) ${failInput(type)}`;
          const checks = desc.elemTypes
            .map((te, idx) =>
              generateValidation(
                `${valExpr}[${idx}]`,
                te,
                fnName,
                `${paramName}[${idx}]`,
              ),
            )
            .join(" ");
          return `${head} ${checks}`;
        }
        default: {
          const invalidFn =
            SCALAR_INVALID_EXPR[type] ?? SCALAR_INVALID_EXPR.f64;
          return `if (${invalidFn(valExpr)}) ${failInput(type)}`;
        }
      }
    };

    const kernelUsesHeapOrSimd = usesHeapOrSimd(source);

    for (const fn of signatures) {
      const resultDesc = describeAsType(fn.result, classes);
      const isHandleResult = isHandleEligibleDesc(resultDesc);
      const isBooleanResult = resultDesc.kind === "bool";
      const tsReturnType = toTsType(fn.result);
      const rawReturnType = isHandleResult
        ? `${prefix}WasmHandle<${tsReturnType}>`
        : tsReturnType;

      const args = fn.params
        .map((p, i) => `arg${i}: ${toTsParamType(p.type)}`)
        .join(", ");
      const passedArgs = fn.params.map((_, i) => `arg${i}`).join(", ");

      const hasBuffers =
        kernelUsesHeapOrSimd ||
        fn.params.some((p) =>
          isMarshalledDesc(describeAsType(p.type, classes)),
        ) ||
        isMarshalledDesc(resultDesc);
      const wasmResultType =
        fn.result === "void"
          ? "void"
          : !isHandleResult &&
              !isBooleanResult &&
              BIGINT_SCALAR_TYPES.has(fn.result)
            ? "bigint"
            : "number";
      const wasmFnType = `(...args: (number | bigint)[]) => ${wasmResultType}`;

      const errorType = `{ readonly _tag: "WasmInputError"; readonly function: string; readonly parameter: string; readonly expected: string; readonly value: unknown } | { readonly _tag: "WasmTrapError"; readonly function: string; readonly cause: unknown } | { readonly _tag: "WasmInitializationError"; readonly function: string; readonly cause: unknown }`;

      const validations = fn.params
        .map((param, i) =>
          generateValidation(`arg${i}`, param.type, fn.name, param.name),
        )
        .join(" ");

      let syncBody: string;
      let effectTryBody: string;
      let rawBody: string;

      const readExpr =
        fn.result === "void" ? "" : emitReadValue("__res", fn.result, true);

      if (!hasBuffers) {
        const passed = fn.params
          .map((p, i) =>
            BOOLEAN_TYPES.has(p.type) ? `(arg${i} ? 1 : 0)` : `arg${i}`,
          )
          .join(", ");
        const call = `(${prefix}Get()[${JSON.stringify(fn.name)}] as ${wasmFnType})(${passed})`;
        const effectCall = `(exports[${JSON.stringify(fn.name)}] as ${wasmFnType})(${passed})`;
        const convertCallResult = (callExpr: string): string =>
          fn.result === "void"
            ? `${callExpr};`
            : emitReadValue(callExpr, fn.result, true);
        const raw = convertCallResult(call);
        const effectRaw = convertCallResult(effectCall);
        syncBody = fn.result === "void" ? raw : `return ${raw};`;
        effectTryBody =
          fn.result === "void" ? effectRaw : `return ${effectRaw};`;
        rawBody = syncBody;
      } else {
        const allocs: string[] = [];
        const passedVars: string[] = [];
        const syncs: string[] = [];

        fn.params.forEach((p, i) => {
          const pDesc = describeAsType(p.type, classes);
          const handleCheck = `(arg${i} && (arg${i} as any)._tag === "WasmHandle")`;
          switch (pDesc.kind) {
            case "bool":
              passedVars.push(`(arg${i} ? 1 : 0)`);
              break;
            case "typedArray":
              allocs.push(
                `const __isH${i} = Boolean(${handleCheck});`,
                `const __h${i} = __isH${i} ? { viewPtr: (arg${i} as any).ptr } : ${prefix}Alloc(exports, arg${i} as any, ${pDesc.jsType});`,
              );
              passedVars.push(`__h${i}.viewPtr`);
              syncs.push(
                `if (!__isH${i}) ${prefix}Sync(exports, __h${i} as any);`,
              );
              break;
            case "string":
              allocs.push(
                `const __h${i} = ${handleCheck} ? (arg${i} as any).ptr : ${prefix}AllocString(exports, arg${i} as any);`,
              );
              passedVars.push(`__h${i}`);
              break;
            case "struct":
            case "tuple":
              allocs.push(
                `const __h${i} = ${handleCheck} ? (arg${i} as any).ptr : ${prefix}Alloc_${pDesc.className}(exports, arg${i} as any);`,
              );
              passedVars.push(`__h${i}`);
              break;
            case "array":
              allocs.push(
                `const __h${i} = ${handleCheck} ? (arg${i} as any).ptr : ${prefix}Alloc_Array_${pDesc.safeElem}(exports, arg${i} as any);`,
              );
              passedVars.push(`__h${i}`);
              break;
            default:
              passedVars.push(`arg${i}`);
          }
        });

        const callExpr = `(exports[${JSON.stringify(fn.name)}] as ${wasmFnType})(${passedVars.join(", ")})`;
        const returnExpr =
          fn.result === "void"
            ? `try { ${callExpr}; ${syncs.join(" ")} } finally { (exports.__funkscript_reset_heap as () => void)(); } return;`
            : `try { const __res = ${callExpr} as any; ${syncs.join(" ")} return ${readExpr}; } finally { (exports.__funkscript_reset_heap as () => void)(); }`;

        const rawReturnExpr =
          fn.result === "void"
            ? `${callExpr}; ${syncs.join(" ")} return;`
            : isHandleResult
              ? `const __res = ${callExpr} as number; ${syncs.join(" ")} return new ${prefix}WasmHandle(__res, () => ${readExpr});`
              : `const __res = ${callExpr} as any; ${syncs.join(" ")} return ${readExpr};`;

        syncBody = `const exports = ${prefix}Get(); ${allocs.join(" ")} ${returnExpr}`;
        effectTryBody = `${allocs.join(" ")} ${returnExpr}`;
        rawBody = `const exports = ${prefix}Get(); ${allocs.join(" ")} ${rawReturnExpr}`;
      }

      lines.push(
        `const ${fn.name} = Object.assign(`,
        `  (${args}): ${tsReturnType} => { ${syncBody} },`,
        `  {`,
        `    raw: (${args}): ${rawReturnType} => { ${rawBody} },`,
        `    reset: (): void => { ((${prefix}Get()).__funkscript_reset_heap as () => void)(); },`,
        `    scoped: (${args}): Effect.Effect<${rawReturnType}, ${errorType}, Scope.Scope> =>`,
        `      Effect.acquireRelease(`,
        `        Effect.sync((): ${rawReturnType} => ${fn.name}.raw(${passedArgs})),`,
        `        () => Effect.sync((): void => { ((${prefix}Get()).__funkscript_reset_heap as () => void)(); })`,
        `      ),`,
        `    effect: (${args}): Effect.Effect<${tsReturnType}, ${errorType}> =>`,
        `      Effect.suspend((): Effect.Effect<${tsReturnType}, ${errorType}> => {`,
        `        ${validations}`,
        `        return Effect.flatMap(`,
        `          Effect.try({ try: ${prefix}Get, catch: (cause) => ({ _tag: "WasmInitializationError" as const, function: ${JSON.stringify(fn.name)}, cause }) }),`,
        `          (exports) => Effect.try({`,
        `            try: () => { ${effectTryBody} },`,
        `            catch: (cause) => ({ _tag: "WasmTrapError" as const, function: ${JSON.stringify(fn.name)}, cause })`,
        `          })`,
        `        );`,
        `      })`,
        `  }`,
        `);`,
      );
    }
    return lines.join("\n");
  } finally {
    retained.dispose();
  }
}
