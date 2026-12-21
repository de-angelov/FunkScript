import { Effect, Option, Result } from "effect";
import { describe, expect, it } from "vitest";
import {
  requireFailureOr,
  requireFalseOr,
  requireNoneOr,
  requireNonEmptyOr,
  requireOr,
  requireSomeOr,
  requireSuccessOr,
  requireTrueOr,
} from "../src/effect/guards.js";

const error = { _tag: "Rejected" } as const;

describe("Effect guards", () => {
  it("unwraps Some and checks for None", () => {
    expect(Effect.runSync(requireSomeOr(Option.some(0), error))).toBe(0);
    expect(
      Effect.runSync(Effect.flip(requireSomeOr(error)(Option.none()))),
    ).toBe(error);
    expect(Effect.runSync(requireNoneOr(error)(Option.none()))).toBeUndefined();
    expect(
      Effect.runSync(Effect.flip(requireNoneOr(Option.some(false), error))),
    ).toBe(error);
  });

  it("checks boolean conditions", () => {
    expect(Effect.runSync(requireTrueOr(error)(true))).toBeUndefined();
    expect(Effect.runSync(Effect.flip(requireTrueOr(false, error)))).toBe(
      error,
    );
    expect(Effect.runSync(requireFalseOr(false, error))).toBeUndefined();
    expect(Effect.runSync(Effect.flip(requireFalseOr(error)(true)))).toBe(
      error,
    );
  });

  it("unwraps the requested Result branch", () => {
    expect(Effect.runSync(requireSuccessOr(error)(Result.succeed(0)))).toBe(0);
    expect(
      Effect.runSync(
        Effect.flip(requireSuccessOr(Result.fail("original"), error)),
      ),
    ).toBe(error);
    expect(
      Effect.runSync(requireFailureOr(Result.fail("original"), error)),
    ).toBe("original");
    expect(
      Effect.runSync(Effect.flip(requireFailureOr(error)(Result.succeed(0)))),
    ).toBe(error);
  });

  it("returns the original value or array when the guard passes", () => {
    const predicate = (value: string | number) => typeof value === "number";
    expect(Effect.runSync(requireOr(predicate, error)(0))).toBe(0);
    expect(Effect.runSync(Effect.flip(requireOr("x", predicate, error)))).toBe(
      error,
    );

    const values: readonly number[] = [1, 2];
    expect(Effect.runSync(requireNonEmptyOr(error)(values))).toBe(values);
    expect(Effect.runSync(Effect.flip(requireNonEmptyOr([], error)))).toBe(
      error,
    );
  });
});
