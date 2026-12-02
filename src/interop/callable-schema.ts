import * as Schema from "effect/Schema";

/**
 * Wraps an Effect Schema/Codec in a callable constructor function `schema(input)`
 * while preserving all Schema symbols and prototype methods.
 */
export function wrapCallableEffectSchema<Output, Input>(
  rawSchema: Schema.Codec<unknown, unknown>,
): Schema.Codec<Output, Input> & ((input: unknown) => Output) {
  const callable = Object.assign(function (input: unknown): Output {
    return Schema.decodeUnknownSync(rawSchema)(input) as Output;
  }, rawSchema) as unknown as Schema.Codec<Output, Input> &
    ((input: unknown) => Output);

  const rawRecord = rawSchema as unknown as Record<symbol, unknown>;
  const callableRecord = callable as unknown as Record<symbol, unknown>;
  for (const sym of Object.getOwnPropertySymbols(rawSchema)) {
    callableRecord[sym] = rawRecord[sym];
  }
  Object.setPrototypeOf(
    callable,
    Object.getPrototypeOf(rawSchema) as object | null,
  );
  return callable;
}
