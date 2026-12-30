/** Source module specifiers become JavaScript paths in emitted TypeScript. */
export function emittedModuleSource(source: string): string {
  return source.replace(
    /^(('|"))((?:\.\.?\/).*?)\.(?:funx?|tsx?)\2$/,
    "$1$3.js$2",
  );
}
