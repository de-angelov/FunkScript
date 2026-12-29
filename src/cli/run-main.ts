import * as Effect from "effect/Effect";

/** Execute an exported `main` Effect or function from a loaded module. */
export async function runModuleMain(
  mod: { main?: unknown } | undefined,
): Promise<void> {
  if (!mod?.main) return;
  if (Effect.isEffect(mod.main)) {
    await Effect.runPromise(mod.main as Effect.Effect<unknown, unknown, never>);
  } else if (typeof mod.main === "function") {
    await (mod.main as () => unknown)();
  }
}
