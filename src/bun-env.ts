/** Runtime helpers for detecting Bun and interacting with its plugin API. */

import type { BunPlugin } from "./plugins/bun.js";

export interface BunPluginRuntime {
  plugin?(plugin: BunPlugin): void;
}

/** Return true when running inside the Bun runtime. */
export function isBunRuntime(): boolean {
  return (
    typeof Bun !== "undefined" ||
    (typeof process !== "undefined" &&
      Boolean((process.versions as { bun?: string } | undefined)?.bun))
  );
}

/** Return the Bun global plugin runtime when `Bun.plugin` is available. */
export function getBunPluginRuntime(): BunPluginRuntime | undefined {
  const runtime = (globalThis as { Bun?: BunPluginRuntime }).Bun;
  return typeof runtime?.plugin === "function" ? runtime : undefined;
}
