import { expect, it } from "vitest";
import { binaryCache } from "../src/compiler/assemblyscript/cache.js";

it("isolates identical kernels by compiler identity and settings", () => {
  const compiler = {
    compileString: async () => ({
      error: null,
      binary: new Uint8Array(),
      stderr: "",
    }),
  };
  const options = { runtime: "stub", optimizeLevel: 3 };
  binaryCache(compiler, options, "source").set("compiled");
  expect(binaryCache(compiler, { ...options }, "source").get()).toBe(
    "compiled",
  );
  expect(binaryCache({ ...compiler }, options, "source").get()).toBeUndefined();
  expect(
    binaryCache(compiler, { ...options, optimizeLevel: 1 }, "source").get(),
  ).toBeUndefined();
  expect(binaryCache(compiler, options, "different").get()).toBeUndefined();
});
