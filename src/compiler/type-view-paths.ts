/** Default location and manifest shared by the type-view writer and readers. */
export const DEFAULT_TYPE_VIEW_DIR = ".funkscript/types";
export const TYPE_VIEW_MANIFEST = ".funkscript-type-view.json";

/** Read source names from the current type-view manifest object. */
export function typeViewManifestSources(manifest: unknown): unknown[] {
  if (manifest && typeof manifest === "object" && !Array.isArray(manifest)) {
    return Object.keys(manifest);
  }
  return [];
}
