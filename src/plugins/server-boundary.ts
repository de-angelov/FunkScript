/** Compile-time separation of server modules in client builds. */
export interface ServerBoundaryOptions {
  /** Enable boundary checks. Defaults to true when options are provided. */
  enabled?: boolean;
  /** Server-only module matchers. Defaults to [/\.server(\.|$)/]. */
  serverPatterns?: (string | RegExp)[];
  /** Importers permitted to bridge the server/client boundary. Defaults to []. */
  allowedImporters?: (string | RegExp)[];
}

export function matchesAnyPattern(
  value: string,
  patterns: readonly (string | RegExp)[],
): boolean {
  return patterns.some((pattern) =>
    typeof pattern === "string" ? value.includes(pattern) : pattern.test(value),
  );
}

export function isServerBoundaryEnabled(
  option: boolean | ServerBoundaryOptions | undefined,
): boolean {
  if (typeof option === "boolean") return option;
  return option !== undefined && option !== null && option.enabled !== false;
}

/** Capture a boundary policy for the lifetime of a plugin setup. */
export function createServerBoundary(
  option: boolean | ServerBoundaryOptions | undefined,
): (source: string, importer: string | undefined) => boolean {
  const enabled = isServerBoundaryEnabled(option);
  const settings = typeof option === "object" && option !== null ? option : {};
  const serverPatterns = settings.serverPatterns || [/\.server(\.|$)/];
  const allowedImporters = settings.allowedImporters || [];
  return (source, importer) => {
    if (!enabled || !importer) return false;
    if (!matchesAnyPattern(source, serverPatterns)) return false;
    if (matchesAnyPattern(importer, serverPatterns)) return false;
    return !matchesAnyPattern(importer, allowedImporters);
  };
}
