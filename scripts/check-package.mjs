#!/usr/bin/env node
// Install the actual tarball in an isolated consumer and exercise its public surface.
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const temp = mkdtempSync(join(tmpdir(), "funkscript-package-"));
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const run = (command, args, cwd = temp) =>
  execFileSync(command, args, { cwd, stdio: "inherit" });
try {
  const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  if (Object.keys(manifest.bin).join() !== manifest.name)
    throw new Error(
      `The package must install a single '${manifest.name}' command`,
    );
  const packed = JSON.parse(
    execFileSync(
      npm,
      ["pack", "--ignore-scripts", "--json", "--pack-destination", temp],
      {
        cwd: root,
        encoding: "utf8",
      },
    ),
  )[0];
  const paths = packed.files.map((file) => file.path);
  for (const prefix of ["tests/", "slopboss/", ".github/", "scripts/"]) {
    if (paths.some((path) => path.startsWith(prefix)))
      throw new Error(`Unexpected package contents: ${prefix}`);
  }
  writeFileSync(
    join(temp, "package.json"),
    JSON.stringify({ private: true, type: "module" }),
  );
  run(npm, [
    "install",
    "--ignore-scripts",
    "--no-audit",
    "--no-fund",
    "--prefer-offline",
    "--engine-strict",
    join(temp, packed.filename),
    "vite@^5.4.21",
    "zod@^4.6.7",
    "valibot@^1.6.0",
  ]);
  const legacyCompiler = join(
    temp,
    "node_modules",
    "typescript",
    "package.json",
  );
  if (existsSync(legacyCompiler)) {
    const { version } = JSON.parse(readFileSync(legacyCompiler, "utf8"));
    if (version.startsWith("5."))
      throw new Error(
        `The consumer unexpectedly installed TypeScript ${version}`,
      );
  }
  const imports = Object.keys(manifest.exports).map((key) =>
    key === "." ? manifest.name : manifest.name + key.slice(1),
  );
  run(process.execPath, [
    "--input-type=module",
    "-e",
    `for (const name of ${JSON.stringify(imports)}) await import(name);`,
  ]);
  run(process.execPath, [
    join(temp, "node_modules", manifest.name, "dist", "cli", "index.js"),
    "--help",
  ]);
  writeFileSync(
    join(temp, "api-consumer.ts"),
    readFileSync(join(root, "tests/fixtures/public-api-consumer.ts"), "utf8"),
  );
  run(process.execPath, [
    join(temp, "node_modules", "typescript71", "bin", "tsc"),
    "--noEmit",
    "--strict",
    "--skipLibCheck",
    "--target",
    "ES2022",
    "--module",
    "NodeNext",
    "--moduleResolution",
    "NodeNext",
    "api-consumer.ts",
  ]);
  if (process.platform !== "win32") {
    run(join(temp, "node_modules", ".bin", manifest.name), ["--version"]);
  }
  writeFileSync(
    join(temp, "interop.fun"),
    `ts { const foreign = (): Promise<string> => Promise.resolve("ok"); }
export result = effect {
  value <- js foreign()
  => value
}
`,
  );
  run(process.execPath, [
    join(temp, "node_modules", manifest.name, "dist", "cli", "index.js"),
    "emit",
    "interop.fun",
    "--out",
    "interop.ts",
  ]);
  run(process.execPath, [
    join(temp, "node_modules", "typescript71", "bin", "tsc"),
    "--module",
    "NodeNext",
    "--moduleResolution",
    "NodeNext",
    "--target",
    "ES2022",
    "--skipLibCheck",
    "interop.ts",
  ]);
  run(process.execPath, [
    "--input-type=module",
    "-e",
    `import { result } from "./interop.js"; import { Effect } from "effect"; if (await Effect.runPromise(result) !== "ok") throw new Error("interop runtime failed");`,
  ]);
  console.log(`Package smoke test passed (${paths.length} files).`);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
