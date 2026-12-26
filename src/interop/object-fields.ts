import * as Schema from "effect/Schema";

type Fields<Output, Input> = {
  readonly [K in keyof Output & keyof Input]-?: Record<
    never,
    never
  > extends Pick<Output, K>
    ? Schema.optionalKey<Schema.Codec<Output[K], Input[K]>>
    : Schema.Codec<Output[K], Input[K]>;
};

export type ObjectProjection<Output, Input> = Pick<
  Schema.Struct<Fields<Output, Input>>,
  "mapFields"
>;

// Keep the external decoder for the original object. Build field codecs only
// when projecting, so recursive shapes don't unfold while wrapping the schema.
export function attachObjectFields(
  schema: Schema.Constraint,
  fields: () => Schema.Struct.Fields,
): void {
  Object.defineProperty(schema, "mapFields", {
    value: (
      transform: (fields: Schema.Struct.Fields) => Schema.Struct.Fields,
    ) => Schema.Struct(transform(fields())),
  });
}
