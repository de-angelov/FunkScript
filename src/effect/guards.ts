import * as Array from "effect/Array";
import * as Effect from "effect/Effect";
import { dual } from "effect/Function";
import * as Option from "effect/Option";
import * as Result from "effect/Result";

/** Unwraps Some or fails with the supplied error. */
export const requireSomeOr: {
  <E>(error: E): <A>(value: Option.Option<A>) => Effect.Effect<A, E>;
  <A, E>(value: Option.Option<A>, error: E): Effect.Effect<A, E>;
} = dual(2, <A, E>(value: Option.Option<A>, error: E) =>
  Option.isSome(value) ? Effect.succeed(value.value) : Effect.fail(error),
);

/** Succeeds with void for None or fails with the supplied error. */
export const requireNoneOr: {
  <E>(error: E): (value: Option.Option<unknown>) => Effect.Effect<void, E>;
  <E>(value: Option.Option<unknown>, error: E): Effect.Effect<void, E>;
} = dual(2, function <E>(value: Option.Option<unknown>, error: E) {
  return Option.isNone(value) ? Effect.void : Effect.fail(error);
});

/** Succeeds with void when the condition is true. */
export const requireTrueOr: {
  <E>(error: E): (condition: boolean) => Effect.Effect<void, E>;
  <E>(condition: boolean, error: E): Effect.Effect<void, E>;
} = dual(2, function <E>(condition: boolean, error: E) {
  return condition ? Effect.void : Effect.fail(error);
});

/** Succeeds with void when the condition is false. */
export const requireFalseOr: {
  <E>(error: E): (condition: boolean) => Effect.Effect<void, E>;
  <E>(condition: boolean, error: E): Effect.Effect<void, E>;
} = dual(2, function <E>(condition: boolean, error: E) {
  return requireTrueOr(!condition, error);
});

/** Unwraps Success or fails with the supplied error. */
export const requireSuccessOr: {
  <E>(error: E): <A>(value: Result.Result<A, unknown>) => Effect.Effect<A, E>;
  <A, E>(value: Result.Result<A, unknown>, error: E): Effect.Effect<A, E>;
} = dual(2, <A, E>(value: Result.Result<A, unknown>, error: E) =>
  Result.isSuccess(value) ? Effect.succeed(value.success) : Effect.fail(error),
);

/** Unwraps Failure as a success value or fails with the supplied error. */
export const requireFailureOr: {
  <E>(error: E): <F>(value: Result.Result<unknown, F>) => Effect.Effect<F, E>;
  <F, E>(value: Result.Result<unknown, F>, error: E): Effect.Effect<F, E>;
} = dual(2, <F, E>(value: Result.Result<unknown, F>, error: E) =>
  Result.isFailure(value) ? Effect.succeed(value.failure) : Effect.fail(error),
);

/** Returns the original value if it passes the predicate, preserving refinements. */
export const requireOr: {
  <A, B extends A, E>(
    predicate: (value: A) => value is B,
    error: E,
  ): (value: A) => Effect.Effect<B, E>;
  <A, E>(
    predicate: (value: A) => boolean,
    error: E,
  ): (value: A) => Effect.Effect<A, E>;
  <A, B extends A, E>(
    value: A,
    predicate: (value: A) => value is B,
    error: E,
  ): Effect.Effect<B, E>;
  <A, E>(
    value: A,
    predicate: (value: A) => boolean,
    error: E,
  ): Effect.Effect<A, E>;
} = dual(3, <A, E>(value: A, predicate: (value: A) => boolean, error: E) =>
  predicate(value) ? Effect.succeed(value) : Effect.fail(error),
);

/** Returns a non-empty array or fails with the supplied error. */
export const requireNonEmptyOr: {
  <E>(
    error: E,
  ): <A>(
    value: ReadonlyArray<A>,
  ) => Effect.Effect<Array.NonEmptyReadonlyArray<A>, E>;
  <A, E>(
    value: ReadonlyArray<A>,
    error: E,
  ): Effect.Effect<Array.NonEmptyReadonlyArray<A>, E>;
} = dual(2, <A, E>(value: ReadonlyArray<A>, error: E) =>
  requireOr(value, Array.isReadonlyArrayNonEmpty, error),
);
