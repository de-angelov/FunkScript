import * as Schema from "effect/Schema";

/**
 * Wraps an Effect Schema/Codec in a callable constructor function `schema(input)`
 * while preserving all Schema symbols and prototype methods.
 */
export function wrapCallableEffectSchema<
  S extends Schema.Codec<unknown, unknown>,
>(rawSchema: S): S & ((input: unknown) => S["Type"]) {
  const callable = Object.assign(function (input: unknown): S["Type"] {
    return Schema.decodeUnknownSync(rawSchema)(input);
  }, rawSchema);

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
