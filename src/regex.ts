/** Escape RegExp metacharacters without relying on `RegExp.escape` (Node >=20). */
export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
