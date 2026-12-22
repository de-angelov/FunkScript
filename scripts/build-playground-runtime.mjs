import { build } from "esbuild";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { collectPlaygroundTypes } from "./playground-types.mjs";

const generated = resolve(import.meta.dirname, "../site/src/lib/generated");
await build({
  entryPoints: [resolve(import.meta.dirname, "playground-runtime.mjs")],
  outfile: resolve(generated, "runtime.txt"),
  format: "iife",
  platform: "browser",
  bundle: true,
  minify: true,
  target: "es2022",
  define: { "process.env.NODE_ENV": '"production"' },
});

await writeFile(
  resolve(generated, "types.json.gz"),
  gzipSync(JSON.stringify(collectPlaygroundTypes())),
);
