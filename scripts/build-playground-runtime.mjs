import { build } from "esbuild";
import { resolve } from "node:path";

await build({
  entryPoints: [resolve(import.meta.dirname, "playground-runtime.mjs")],
  outfile: resolve(
    import.meta.dirname,
    "../site/src/lib/generated/runtime.txt",
  ),
  format: "iife",
  platform: "browser",
  bundle: true,
  minify: true,
  target: "es2022",
  define: { "process.env.NODE_ENV": '"production"' },
});
