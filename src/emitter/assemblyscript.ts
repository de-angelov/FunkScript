import type { AsDeclaration } from "../ast/types.js";
import { FunkScriptError } from "../errors.js";
import { preparedKernel } from "../assemblyscript/cache.js";
import {
  describeAsType,
  safeArrayElemName,
  BOOLEAN_TYPES,
  BIGINT_SCALAR_TYPES,
  isHandleEligibleDesc,
  isMarshalledDesc,
} from "../assemblyscript/types.js";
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

type AsClasses = NonNullable<ReturnType<typeof preparedKernel>>["classes"];

interface AsEmitCtx {
  readonly prefix: string;
  readonly classes: AsClasses;
}

function toTsType(ctx: AsEmitCtx, t: string): string {
  const desc = describeAsType(t, ctx.classes);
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
      return `readonly ${toTsType(ctx, desc.elemType)}[]`;
    case "tuple":
      return `readonly [${desc.elemTypes.map((e) => toTsType(ctx, e)).join(", ")}]`;
    default:
      return t;
  }
}

function toTsParamType(ctx: AsEmitCtx, t: string): string {
  const base = toTsType(ctx, t);
  return isHandleEligibleDesc(describeAsType(t, ctx.classes))
    ? `${base} | ${ctx.prefix}WasmHandle<${base}>`
    : base;
}

function emitReadValue(
  ctx: AsEmitCtx,
  rawExpr: string,
  type: string,
  castScalar = false,
): string {
  const desc = describeAsType(type, ctx.classes);
  switch (desc.kind) {
    case "bool":
      return `Boolean(${rawExpr})`;
    case "string":
      return `${ctx.prefix}ReadString(exports, ${rawExpr})`;
    case "typedArray":
      return `${ctx.prefix}Read(exports, ${rawExpr}, ${desc.jsType})`;
    case "struct":
    case "tuple":
      return `${ctx.prefix}Read_${desc.className}(exports, ${rawExpr})`;
    case "array":
      return `${ctx.prefix}Read_Array_${desc.safeElem}(exports, ${rawExpr})`;
    case "scalar": {
      const normalize = SCALAR_READ_NORMALIZE[desc.type];
      return normalize ? normalize(rawExpr, castScalar) : rawExpr;
    }
    default:
      return rawExpr;
  }
}

function emitAllocValue(
  ctx: AsEmitCtx,
  targetVar: string,
  valExpr: string,
  type: string,
  slot: number,
): string {
  const desc = describeAsType(type, ctx.classes);
  switch (desc.kind) {
    case "bool":
      return `  const ${targetVar} = ${valExpr} ? 1 : 0;`;
    case "string":
      return `  const ${targetVar} = ${ctx.prefix}AllocString(exports, ${valExpr});`;
    case "typedArray":
      return `  const __h${slot} = ${ctx.prefix}Alloc(exports, ${valExpr}, ${desc.jsType});\n  const ${targetVar} = __h${slot}.viewPtr;`;
    case "struct":
    case "tuple":
      return `  const ${targetVar} = ${ctx.prefix}Alloc_${desc.className}(exports, ${valExpr});`;
    case "array":
      return `  const ${targetVar} = ${ctx.prefix}Alloc_Array_${desc.safeElem}(exports, ${valExpr});`;
    default:
      return `  const ${targetVar} = ${valExpr};`;
  }
}

function generateValidation(
  ctx: AsEmitCtx,
  valExpr: string,
  type: string,
  fnName: string,
  paramName: string,
): string {
  const desc = describeAsType(type, ctx.classes);
  const failInput = (expected: string) =>
    `return Effect.fail({ _tag: "WasmInputError" as const, function: ${JSON.stringify(fnName)}, parameter: ${JSON.stringify(paramName)}, expected: ${JSON.stringify(expected)}, value: ${valExpr} });`;
  const handlePrefix = isHandleEligibleDesc(desc)
    ? `if (typeof ${valExpr} === "object" && ${valExpr} !== null && (((${valExpr} as any)._tag === "WasmHandle") || (${valExpr} as any) instanceof ${ctx.prefix}WasmHandle)) {} else `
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
            ctx,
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
      const invalidFn = SCALAR_INVALID_EXPR[type] ?? SCALAR_INVALID_EXPR.f64!;
      return `if (${invalidFn(valExpr)}) ${failInput(type)}`;
    }
  }
}

export function emitAssemblyScript(decl: AsDeclaration): string {
  const prepared = preparedKernel(decl);
  if (!prepared)
    throw new FunkScriptError(
      "AssemblyScript block has not been compiled",
      decl.span,
    );
  const {
    binary,
    classes,
    signatures,
    allTuples,
    arrayElemTypes,
    kernelUsesHeapOrSimd,
  } = prepared;
  const prefix = `__funWasm${decl.span.start.offset}`;
  const ctx: AsEmitCtx = { prefix, classes };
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

  for (const [clsName, elemTypes] of allTuples) {
    const tsTuple = elemTypes.map((t) => toTsType(ctx, t)).join(", ");
    lines.push(
      `function ${prefix}Read_${clsName}(exports: Record<string, unknown>, ptr: number): readonly [${tsTuple}] {`,
      `  return [`,
      ...elemTypes.map((t, fi) => {
        const getter = `(exports.__fs_get_${clsName}_${fi} as (p: number) => any)(ptr)`;
        return `    ${emitReadValue(ctx, getter, t)},`;
      }),
      `  ] as const;`,
      `}`,
      `function ${prefix}Alloc_${clsName}(exports: Record<string, unknown>, tup: readonly [${tsTuple}]): number {`,
      ...elemTypes.map((t, fi) =>
        emitAllocValue(ctx, `__f${fi}`, `tup[${fi}]`, t, fi),
      ),
      `  return (exports.__fs_make_${clsName} as (...args: any[]) => number)(${elemTypes.map((_, fi) => `__f${fi}`).join(", ")});`,
      `}`,
    );
  }

  for (const elem of arrayElemTypes) {
    const safeElem = safeArrayElemName(elem);
    const elemDesc = describeAsType(elem, classes);
    const tsElem = toTsType(ctx, elem);
    const elemReadExpr = emitReadValue(ctx, "raw", elem);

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
      ...cls.fields.map(
        (f) => `  readonly ${f.name}: ${toTsType(ctx, f.type)};`,
      ),
      `};`,
      `function ${prefix}Read_${cls.name}(exports: Record<string, unknown>, ptr: number): ${cls.name} {`,
      `  return {`,
      ...cls.fields.map((f) => {
        const getter = `(exports.__fs_get_${cls.name}_${f.name} as (p: number) => any)(ptr)`;
        return `    ${f.name}: ${emitReadValue(ctx, getter, f.type)},`;
      }),
      `  };`,
      `}`,
      `function ${prefix}Alloc_${cls.name}(exports: Record<string, unknown>, obj: ${cls.name}): number {`,
      ...cls.fields.map((f, fi) =>
        emitAllocValue(ctx, `__f${fi}`, `obj.${f.name}`, f.type, fi),
      ),
      `  return (exports.__fs_make_${cls.name} as (...args: any[]) => number)(${cls.fields.map((_, fi) => `__f${fi}`).join(", ")});`,
      `}`,
    );
  }

  for (const fn of signatures) {
    const resultDesc = describeAsType(fn.result, classes);
    const isHandleResult = isHandleEligibleDesc(resultDesc);
    const isBooleanResult = resultDesc.kind === "bool";
    const tsReturnType = toTsType(ctx, fn.result);
    const rawReturnType = isHandleResult
      ? `${prefix}WasmHandle<${tsReturnType}>`
      : tsReturnType;

    const args = fn.params
      .map((p, i) => `arg${i}: ${toTsParamType(ctx, p.type)}`)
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
        generateValidation(ctx, `arg${i}`, param.type, fn.name, param.name),
      )
      .join(" ");

    let syncBody: string;
    let effectTryBody: string;
    let rawBody: string;

    const readExpr =
      fn.result === "void" ? "" : emitReadValue(ctx, "__res", fn.result, true);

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
          : emitReadValue(ctx, callExpr, fn.result, true);
      const raw = convertCallResult(call);
      const effectRaw = convertCallResult(effectCall);
      syncBody = fn.result === "void" ? raw : `return ${raw};`;
      effectTryBody = fn.result === "void" ? effectRaw : `return ${effectRaw};`;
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
}
