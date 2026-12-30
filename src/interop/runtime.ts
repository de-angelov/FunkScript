import * as Option from "effect/Option";
export { wrapCallableEffectSchema as callableSchema } from "./callable-schema.js";

/** Capture the host logger outside modules that bind console or globalThis. */
export const hostConsole: { log(...values: unknown[]): void } =
  globalThis.console;

/**
 * Require an immediate value from a JavaScript API that may return a thenable.
 * This assertion does not wait for the pending result.
 */
export function expectSync<T>(
  value: T &
    ([Exclude<T, PromiseLike<unknown>>] extends [never] ? never : unknown),
): Exclude<T, PromiseLike<unknown>>;
export function expectSync(value: unknown): unknown {
  const then = (value as { then?: unknown } | null | undefined)?.then;
  if (typeof then === "function") {
    try {
      // Observe a native Promise's rejection without starting a lazy thenable.
      void Promise.prototype.then.call(value, undefined, () => undefined);
    } catch {
      // The native method refuses objects without Promise internals.
    }
    throw new TypeError(
      "Expected a synchronous value but received a thenable. Resolve it with a js binding in an effect block.",
    );
  }
  return value;
}

/**
 * Runtime helpers imported by generated modules. Keeping them here instead of
 * emitting a copy into every compiled file keeps output small and readable.
 */

type NullishOption<A> = 0 extends 1 & A
  ? Option.Option<A>
  : Option.Option<NonNullable<A>>;

/**
 * Wraps a nullish value in `Option`, preserving `any` so untyped inputs keep
 * their permissiveness instead of collapsing to `Option<NonNullable<any>>`.
 */
export function fromNullishOr<A>(value: A): NullishOption<A> {
  return Option.fromNullishOr(value);
}

export function fromNullishOrElse<A, B>(
  value: A | null | undefined,
  onNone: B,
): NonNullable<A> | B;
export function fromNullishOrElse<B>(
  onNone: B,
): <A>(value: A | null | undefined) => NonNullable<A> | B;
export function fromNullishOrElse(...args: unknown[]): unknown {
  if (args.length === 1) {
    const onNone = args[0];
    return (value: unknown) => fromNullishOrElse(value, onNone);
  }
  const [value, onNone] = args;
  const unwrapped = Option.isOption(value)
    ? Option.getOrElse(value, () => onNone)
    : value;
  return unwrapped ?? onNone;
}

/** Runs a thunk and wraps its result in `Option`, mapping throws to `None`. */
export function optionTry<A>(thunk: () => A): Option.Option<NonNullable<A>> {
  try {
    return Option.fromNullishOr(thunk());
  } catch {
    return Option.none();
  }
}

/**
 * Fills in a fallback only when a value is `undefined`. Unlike `??`, `null`
 * stays a supplied value, matching schema default decoding.
 */
export function withDefault<A>(
  value: A | undefined,
  fallback: NonNullable<A>,
): NonNullable<A>;
export function withDefault<A, B>(
  value: A | undefined,
  fallback: B,
): NonNullable<A> | B;
export function withDefault(value: unknown, fallback: unknown): unknown {
  return value === undefined ? fallback : value;
}

/**
 * Applies component-prop defaults the way React does: a default fills in only
 * when the supplied value is `undefined`. `null`, `false`, `0`, and `""` are
 * kept as explicit values.
 */
export function withDefaults<D extends object>(
  defaults: D,
): <P extends object>(props: P) => P & D;
export function withDefaults<D extends object, P extends object>(
  defaults: D,
  props: P,
): P & D;
export function withDefaults(
  defaults: Record<string, unknown>,
  props?: Record<string, unknown>,
): unknown {
  const apply = (input: Record<string, unknown>): Record<string, unknown> => {
    const merged = { ...input };
    for (const key of Object.keys(defaults)) {
      if (merged[key] === undefined) merged[key] = defaults[key];
    }
    return merged;
  };
  return props === undefined ? apply : apply(props);
}
