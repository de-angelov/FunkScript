/** Recognize FunkScript source files using the compiler's case-sensitive extensions. */
export function isFunSourceFile(filename: string): boolean {
  return /\.funx?$/.test(filename);
}

/** Return the TypeScript output path for a FunkScript source. */
export function funSourceToTypeScriptFile(
  filename: string,
): string | undefined {
  if (filename.endsWith(".funx")) return `${filename.slice(0, -5)}.tsx`;
  if (filename.endsWith(".fun")) return `${filename.slice(0, -4)}.ts`;
  return undefined;
}
