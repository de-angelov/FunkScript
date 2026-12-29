import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

export function resolveWorkerUrl(filename: string): URL {
  const localUrl = new URL(`./${filename}`, import.meta.url);
  // Source-level tests and development load the compiled worker from dist.
  return existsSync(fileURLToPath(localUrl))
    ? localUrl
    : new URL(`../../dist/lsp/${filename}`, import.meta.url);
}
