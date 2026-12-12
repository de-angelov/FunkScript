import * as Option from "effect/Option";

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
