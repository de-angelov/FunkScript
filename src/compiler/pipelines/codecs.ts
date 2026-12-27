/** Built-in stages emitted directly, outside companion dispatch. */
export const codecMethods: ReadonlyMap<string, string> = new Map([
  ["decodeSync", "decodeUnknownSync"],
  ["decodeJson", "decodeUnknownEffect"],
  ["decodeJsonSync", "decodeUnknownSync"],
  ["encodeJson", "encodeEffect"],
  ["encodeJsonSync", "encodeSync"],
]);
