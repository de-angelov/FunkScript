/** Recognize FunkScript source files using the compiler's case-sensitive extensions. */
export function isFunSourceFile(filename: string): boolean {
  return /\.funx?$/.test(filename);
}
