/** Default location and manifest shared by the type-view writer and readers. */
export const DEFAULT_TYPE_VIEW_DIR = ".funscript/types";
export const TYPE_VIEW_MANIFEST = ".funscript-type-view.json";

/** Read source names from the current manifest or its legacy array format. */
export function typeViewManifestSources(manifest: unknown): unknown[] {
  if (Array.isArray(manifest)) return manifest;
  if (manifest && typeof manifest === "object") return Object.keys(manifest);
  return [];
}
