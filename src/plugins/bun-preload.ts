import "../bun-compat.js";
import { getBunPluginRuntime } from "../bun-env.js";

process.env.FUNKSCRIPT_BUN_PRELOADED = "1";

// Import the FunkScript plugin dynamically: its static graph pulls in
// TypeScript 7, and the compat loader registered by `bun-compat` must be in
// place before Bun loads the sync channel module.
const { funkscriptBunPlugin } = await import("./bun.js");

const bunRuntime = getBunPluginRuntime();
if (bunRuntime?.plugin) {
  bunRuntime.plugin(funkscriptBunPlugin());
  try {
    const bunTest = (await import("bun:test")) as unknown as Record<
      string,
      unknown
    >;
    for (const [key, value] of Object.entries(bunTest)) {
      if (typeof value === "function" && !(key in globalThis)) {
        (globalThis as Record<string, unknown>)[key] = value;
      }
    }
  } catch {
    // Non-test Bun runtime environment, bun:test may not be needed
  }
}

export { funkscriptBunPlugin };
export default funkscriptBunPlugin;
