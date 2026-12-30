import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

/** A failure at an explicitly checked foreign callback boundary. */
export class CallbackBoundaryError extends Error {
  readonly _tag = "CallbackBoundaryError";
  constructor(
    readonly stage: "not-callable" | "arguments" | "invocation" | "result",
    readonly originalCause: unknown,
  ) {
    super(`Callback boundary failed: ${stage}`, { cause: originalCause });
    this.name = "CallbackBoundaryError";
  }
}

type SyncArgs = Schema.ConstraintCodec<
  readonly unknown[],
  readonly unknown[],
  never,
  never
>;
type SyncResult = Schema.ConstraintCodec<unknown, unknown, never, never>;
type AnyFunction = (...values: never[]) => unknown;

const syncWrappers = new WeakMap<
  AnyFunction,
  WeakMap<object, WeakMap<object, AnyFunction>>
>();
const voidWrappers = new WeakMap<
  AnyFunction,
  WeakMap<object, Map<number | undefined, AnyFunction>>
>();
const effectWrappers = new WeakMap<
  AnyFunction,
  WeakMap<object, WeakMap<object, AnyFunction>>
>();
const promiseWrappers = new WeakMap<
  AnyFunction,
  WeakMap<object, WeakMap<object, AnyFunction>>
>();

function cachedWrapper(
  cache: WeakMap<AnyFunction, WeakMap<object, WeakMap<object, AnyFunction>>>,
  callback: AnyFunction,
  args: object,
  result: object,
): AnyFunction | undefined {
  return cache.get(callback)?.get(args)?.get(result);
}

function setCachedWrapper(
  cache: WeakMap<AnyFunction, WeakMap<object, WeakMap<object, AnyFunction>>>,
  callback: AnyFunction,
  args: object,
  result: object,
  wrapper: AnyFunction,
): void {
  let byArgs = cache.get(callback);
  if (!byArgs) {
    byArgs = new WeakMap();
    cache.set(callback, byArgs);
  }
  let byResult = byArgs.get(args);
  if (!byResult) {
    byResult = new WeakMap();
    byArgs.set(args, byResult);
  }
  byResult.set(result, wrapper);
}

/**
 * Adapt a foreign synchronous function. Arguments are encoded and results decoded.
 * The callback's own throws propagate unchanged. Each call produces schema failures
 * as CallbackBoundaryError. Wrapping changes identity unless the same callback and
 * schemas are adapted again; retain the returned function for listeners.
 */
export function checkedSync<A extends SyncArgs, B extends SyncResult>(
  callback: unknown,
  args: A,
  result: B,
): (...values: A["Type"]) => B["Type"] {
  if (typeof callback !== "function")
    throw new CallbackBoundaryError("not-callable", callback);
  const fn = callback as AnyFunction;
  const cached = cachedWrapper(syncWrappers, fn, args, result);
  if (cached) return cached as (...values: A["Type"]) => B["Type"];
  const wrapper = function (this: unknown, ...values: A["Type"]): B["Type"] {
    let encoded: A["Encoded"];
    try {
      encoded = Schema.encodeSync(args)(values);
    } catch (cause) {
      throw new CallbackBoundaryError("arguments", cause);
    }
    const output: unknown = Reflect.apply(callback, this, encoded);
    try {
      return Schema.decodeUnknownSync(result)(output);
    } catch (cause) {
      throw new CallbackBoundaryError("result", cause);
    }
  };
  setCachedWrapper(syncWrappers, fn, args, result, wrapper);
  return wrapper;
}

/** Like checkedSync, but ignore the foreign return value as JavaScript void APIs do. */
export function checkedSyncVoid<A extends SyncArgs>(
  callback: unknown,
  args: A,
  maxArgs?: number,
): (...values: A["Type"]) => void {
  if (typeof callback !== "function")
    throw new CallbackBoundaryError("not-callable", callback);
  const cached = voidWrappers
    .get(callback as AnyFunction)
    ?.get(args)
    ?.get(maxArgs);
  if (cached) return cached as (...values: A["Type"]) => void;
  const wrapper = function (this: unknown, ...values: A["Type"]): void {
    let encoded: A["Encoded"];
    try {
      encoded = Schema.encodeSync(args)(
        maxArgs === undefined ? values : values.slice(0, maxArgs),
      );
    } catch (cause) {
      throw new CallbackBoundaryError("arguments", cause);
    }
    Reflect.apply(callback, this, encoded);
  };
  let byArgs = voidWrappers.get(callback as AnyFunction);
  if (!byArgs) {
    byArgs = new WeakMap();
    voidWrappers.set(callback as AnyFunction, byArgs);
  }
  let byMaxArgs = byArgs.get(args);
  if (!byMaxArgs) {
    byMaxArgs = new Map();
    byArgs.set(args, byMaxArgs);
  }
  byMaxArgs.set(maxArgs, wrapper);
  return wrapper;
}

/**
 * Adapt a statically typed foreign Effect callback. Its failure channel and service
 * requirements are preserved; boundary failures are added to its error channel.
 * Callback invocation is deferred until the returned Effect runs.
 */
export function checkedEffect<A extends SyncArgs, B extends SyncResult, E, R>(
  callback: (...values: A["Encoded"]) => Effect.Effect<unknown, E, R>,
  args: A,
  result: B,
): (
  ...values: A["Type"]
) => Effect.Effect<B["Type"], E | CallbackBoundaryError, R> {
  if (typeof callback !== "function")
    throw new CallbackBoundaryError("not-callable", callback);
  const cached = cachedWrapper(effectWrappers, callback, args, result);
  if (cached)
    return cached as (
      ...values: A["Type"]
    ) => Effect.Effect<B["Type"], E | CallbackBoundaryError, R>;
  const wrapper = function (this: unknown, ...values: A["Type"]) {
    const receiver = this;
    return Effect.gen(function* () {
      const encoded = yield* Schema.encodeEffect(args)(values).pipe(
        Effect.mapError(
          (cause) => new CallbackBoundaryError("arguments", cause),
        ),
      );
      const effect = yield* Effect.try<
        Effect.Effect<unknown, E, R>,
        CallbackBoundaryError
      >({
        try: () => Reflect.apply(callback, receiver, encoded),
        catch: (cause) => new CallbackBoundaryError("invocation", cause),
      });
      if (!Effect.isEffect(effect))
        return yield* Effect.fail(
          new CallbackBoundaryError("invocation", effect),
        );
      const output = yield* effect;
      return yield* Schema.decodeUnknownEffect(result)(output).pipe(
        Effect.mapError((cause) => new CallbackBoundaryError("result", cause)),
      );
    });
  };
  setCachedWrapper(effectWrappers, callback, args, result, wrapper);
  return wrapper;
}

const isPromiseLike = (value: unknown): value is PromiseLike<unknown> =>
  value !== null &&
  (typeof value === "object" || typeof value === "function") &&
  typeof (value as { then?: unknown }).then === "function";

/**
 * Adapt a foreign Promise-returning callback. Arguments are encoded and results
 * decoded; argument, non-Promise invocation and result failures reject with
 * CallbackBoundaryError. The callback's own synchronous throws and rejected Promise
 * reasons propagate unchanged. Invocation is immediate when the wrapper is called.
 */
export function checkedPromise<A extends SyncArgs, B extends SyncResult>(
  callback: unknown,
  args: A,
  result: B,
): (...values: A["Type"]) => Promise<B["Type"]> {
  if (typeof callback !== "function")
    throw new CallbackBoundaryError("not-callable", callback);
  const cached = cachedWrapper(
    promiseWrappers,
    callback as AnyFunction,
    args,
    result,
  );
  if (cached) return cached as (...values: A["Type"]) => Promise<B["Type"]>;
  const wrapper = function (
    this: unknown,
    ...values: A["Type"]
  ): Promise<B["Type"]> {
    let encoded: A["Encoded"];
    try {
      encoded = Schema.encodeSync(args)(values);
    } catch (cause) {
      return Promise.reject(new CallbackBoundaryError("arguments", cause));
    }
    const output: unknown = Reflect.apply(callback, this, encoded);
    if (!isPromiseLike(output)) {
      return Promise.reject(new CallbackBoundaryError("invocation", output));
    }
    return Promise.resolve(output).then((resolved) => {
      try {
        return Schema.decodeUnknownSync(result)(resolved);
      } catch (cause) {
        throw new CallbackBoundaryError("result", cause);
      }
    });
  };
  setCachedWrapper(
    promiseWrappers,
    callback as AnyFunction,
    args,
    result,
    wrapper,
  );
  return wrapper;
}

/**
 * Decode ordinary fields and explicitly adapt callbacks from one untrusted
 * object. The data schema must produce a plain record and must not include the
 * callback keys. Callback adapters are trusted functions, typically built with
 * checkedSync. Optional keys preserve omission versus an explicit undefined;
 * option keys are always adapted (passing undefined when absent) so an adapter can
 * produce an Option. This creates a new object and only accepts own callback
 * properties.
 */
export function decodeCheckedRecord<
  S extends Schema.ConstraintDecoder<object>,
  A extends Record<string, (value: unknown) => unknown>,
  O extends readonly (keyof A)[] = readonly [],
  P extends readonly (keyof A)[] = readonly [],
>(
  input: unknown,
  data: S,
  adapters: A,
  optionalKeys?: O,
  optionKeys?: P,
): S["Type"] & {
  [K in Exclude<keyof A, O[number] | P[number]>]: ReturnType<A[K]>;
} & {
  [K in O[number]]?: ReturnType<A[K]> | undefined;
} & {
  [K in P[number]]: ReturnType<A[K]>;
} {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw new CallbackBoundaryError(
      "arguments",
      new TypeError("Expected an object"),
    );
  }
  const parsed = Schema.decodeUnknownSync(data)(input);
  // Effect's empty Struct accepts and returns the entire input object. An empty
  // declared data shape must not leak unknown properties or collide with callbacks.
  const structFields = "fields" in data ? data.fields : undefined;
  const emptyStruct =
    typeof structFields === "object" &&
    structFields !== null &&
    Reflect.ownKeys(structFields).length === 0;
  const decoded: unknown = emptyStruct ? {} : parsed;
  if (typeof decoded !== "object" || decoded === null) {
    throw new TypeError("The data schema must decode to a plain record");
  }
  const prototype: unknown = Object.getPrototypeOf(decoded);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError("The data schema must decode to a plain record");
  }
  const output = Object.create(prototype) as S["Type"] & {
    [K in Exclude<keyof A, O[number] | P[number]>]: ReturnType<A[K]>;
  } & {
    [K in O[number]]?: ReturnType<A[K]> | undefined;
  } & {
    [K in P[number]]: ReturnType<A[K]>;
  };
  for (const key of Reflect.ownKeys(decoded)) {
    const descriptor = Object.getOwnPropertyDescriptor(decoded, key);
    if (descriptor?.enumerable) Object.defineProperty(output, key, descriptor);
  }
  for (const key of Object.keys(adapters)) {
    if (Object.prototype.hasOwnProperty.call(decoded, key)) {
      throw new TypeError(
        `Callback field '${key}' must not occur in the data schema`,
      );
    }
    const optional =
      (optionalKeys as readonly PropertyKey[] | undefined)?.includes(key) ??
      false;
    const option =
      (optionKeys as readonly PropertyKey[] | undefined)?.includes(key) ??
      false;
    const present = Object.prototype.hasOwnProperty.call(input, key);
    if (!present && !option) {
      if (optional) continue;
      throw new CallbackBoundaryError(
        "arguments",
        new TypeError(`Missing callback field '${key}'`),
      );
    }
    const raw: unknown = present ? Reflect.get(input, key) : undefined;
    const hadOwn = present || option;
    if (!hadOwn) continue;
    const adapter = adapters[key];
    Object.defineProperty(output, key, {
      value:
        optional && raw === undefined
          ? undefined
          : adapter
            ? adapter(raw)
            : raw,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return output;
}
