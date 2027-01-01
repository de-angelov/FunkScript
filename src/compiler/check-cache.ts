import { createHash } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import * as v8 from "node:v8";
import type { Program } from "../ast/types.js";
import { isFileNotFoundError } from "../errors.js";
import type { CheckedDecoderSkip } from "../semantic/record-contracts.js";
import { statFingerprint } from "./disk-input.js";
import type { TypeScript7Diagnostic } from "./typescript7-check.js";

const CACHE_SCHEMA_VERSION = "check-cache-v1";

export interface FileVerifier {
  readonly path: string;
  readonly kind: "file" | "dir" | "missing";
  readonly stamp: string;
}

export interface CachedCompiledFile {
  readonly typescript: string;
  readonly mapString: string;
  readonly ast: Program;
  readonly checkedDecoderSkips: ReadonlyMap<string, CheckedDecoderSkip>;
}

interface StoredFileCacheEntry {
  readonly key: string;
  readonly verifiers: readonly FileVerifier[];
  readonly compiled: CachedCompiledFile;
}

interface StoredCheckCacheEntry {
  readonly key: string;
  readonly verifiers: readonly FileVerifier[];
  readonly diagnostics: TypeScript7Diagnostic[];
}

export function isPersistentCheckCacheEnabled(): boolean {
  return process.env.FUNKSCRIPT_NO_CACHE !== "1";
}

function resolveCacheRoot(): string {
  const explicit = process.env.FUNKSCRIPT_CACHE_DIR;
  if (explicit) return path.resolve(explicit);
  const xdg = process.env.XDG_CACHE_HOME;
  if (xdg) return path.join(xdg, "funkscript", CACHE_SCHEMA_VERSION);
  const home = os.homedir();
  if (home)
    return path.join(home, ".cache", "funkscript", CACHE_SCHEMA_VERSION);
  return path.join(os.tmpdir(), `funkscript-${CACHE_SCHEMA_VERSION}`);
}

let cachedCompilerFingerprint: string | undefined;

/** Fingerprint the running FunkScript compiler build so rebuilds invalidate cache entries. */
function getCompilerFingerprint(): string {
  if (cachedCompilerFingerprint) return cachedCompilerFingerprint;
  const hash = createHash("sha256");
  hash.update(CACHE_SCHEMA_VERSION);
  hash.update("\0");
  hash.update(process.versions.node);
  const thisDir = path.dirname(fileURLToPath(import.meta.url));
  const compilerRoot = path.resolve(thisDir, "..");
  const repoRoot = path.resolve(compilerRoot, "..");
  const ext = import.meta.url.endsWith(".ts") ? ".ts" : ".js";
  const probes = [
    path.join(repoRoot, "package.json"),
    path.join(repoRoot, "node_modules", "typescript71", "package.json"),
    path.join(compilerRoot, `compiler${ext}`),
    path.join(compilerRoot, "emitter", `emitter${ext}`),
    path.join(thisDir, `typescript7-check${ext}`),
    path.join(thisDir, `typescript7-effect-rules${ext}`),
    path.join(thisDir, `typescript7-context${ext}`),
    path.join(thisDir, `check-sources${ext}`),
    path.join(thisDir, `check-cache${ext}`),
  ];
  for (const probe of probes) {
    const v = captureVerifier(probe);
    hash.update(`\0${probe}:${v.kind}:${v.stamp}`);
  }
  cachedCompilerFingerprint = hash.digest("hex");
  return cachedCompilerFingerprint;
}

export function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

export function captureVerifier(targetPath: string): FileVerifier {
  try {
    const stat = statSync(targetPath, { bigint: true });
    return {
      path: targetPath,
      kind: stat.isDirectory() ? "dir" : "file",
      stamp: statFingerprint(stat),
    };
  } catch (error) {
    if (isFileNotFoundError(error)) {
      return { path: targetPath, kind: "missing", stamp: "missing" };
    }
    return { path: targetPath, kind: "missing", stamp: "unreadable" };
  }
}

function verifiersMatch(verifiers: readonly FileVerifier[]): boolean {
  for (const expected of verifiers) {
    if (expected.stamp === "unreadable") return false;
    const actual = captureVerifier(expected.path);
    if (actual.kind !== expected.kind || actual.stamp !== expected.stamp) {
      return false;
    }
  }
  return true;
}

const ENV_FILES = [
  "tsconfig.json",
  "funkscript.json",
  "package.json",
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "bun.lock",
  "bun.lockb",
  path.join("node_modules", ".package-lock.json"),
] as const;

function collectTsconfigExtends(
  tsconfigPath: string,
  seen: Set<string>,
  out: FileVerifier[],
): void {
  if (seen.has(tsconfigPath)) return;
  seen.add(tsconfigPath);
  const v = captureVerifier(tsconfigPath);
  out.push(v);
  if (v.kind !== "file") return;
  try {
    const text = readFileSync(tsconfigPath, "utf8");
    const match = /"extends"\s*:\s*(?:"([^"]+)"|\[([^\]]+)\])/.exec(text);
    if (!match) return;
    const targets: string[] = [];
    if (match[1]) {
      targets.push(match[1]);
    } else if (match[2]) {
      for (const m of match[2].matchAll(/"([^"]+)"/g)) {
        if (m[1]) targets.push(m[1]);
      }
    }
    const dir = path.dirname(tsconfigPath);
    for (const target of targets) {
      if (!target.startsWith(".")) continue;
      const resolved = path.resolve(
        dir,
        target.endsWith(".json") ? target : `${target}.json`,
      );
      collectTsconfigExtends(resolved, seen, out);
    }
  } catch {
    // Ignore unreadable tsconfig; verifier already captured state.
  }
}

/** Collect stat verifiers for tsconfig/funkscript/package/lockfiles walking upward. */
export function collectEnvironmentVerifiers(
  directories: Iterable<string>,
): FileVerifier[] {
  const seen = new Set<string>();
  const out: FileVerifier[] = [];
  for (const startDir of directories) {
    let current = path.resolve(startDir);
    for (;;) {
      for (const name of ENV_FILES) {
        const candidate = path.join(current, name);
        if (seen.has(candidate)) continue;
        if (name === "tsconfig.json") {
          collectTsconfigExtends(candidate, seen, out);
        } else {
          seen.add(candidate);
          out.push(captureVerifier(candidate));
        }
      }
      const parent = path.dirname(current);
      if (parent === current) break;
      current = parent;
    }
  }
  return out;
}

function readBinaryEntry<T>(filePath: string): T | undefined {
  try {
    const buf = readFileSync(filePath);
    return v8.deserialize(buf) as T;
  } catch {
    return undefined;
  }
}

function writeBinaryEntry(filePath: string, value: unknown): void {
  try {
    mkdirSync(path.dirname(filePath), { recursive: true });
    const tmpPath = `${filePath}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
    writeFileSync(tmpPath, v8.serialize(value));
    try {
      renameSync(tmpPath, filePath);
    } catch {
      try {
        unlinkSync(tmpPath);
      } catch {
        // Ignore cleanup failure.
      }
    }
  } catch {
    // Never fail type-checking due to unwritable cache directories.
  }
}

function fileCachePath(key: string): string {
  return path.join(resolveCacheRoot(), "files", key.slice(0, 2), `${key}.bin`);
}

function checkCachePath(key: string): string {
  return path.join(resolveCacheRoot(), "checks", key.slice(0, 2), `${key}.bin`);
}

export function computeCompiledFileCacheKey(params: {
  sourcePath: string;
  sourceHash: string;
  transitiveFunHashes: ReadonlyArray<readonly [string, string]>;
  policy: unknown;
  compilerOptions: unknown;
  banShadowing: unknown;
}): string {
  const hash = createHash("sha256");
  hash.update(getCompilerFingerprint());
  hash.update("\0file\0");
  hash.update(
    JSON.stringify([
      params.sourcePath,
      params.sourceHash,
      params.transitiveFunHashes,
      params.policy,
      params.compilerOptions ?? null,
      params.banShadowing ?? null,
    ]),
  );
  return hash.digest("hex");
}

export function readCompiledFileCache(
  key: string,
): CachedCompiledFile | undefined {
  if (!isPersistentCheckCacheEnabled()) return undefined;
  const entry = readBinaryEntry<StoredFileCacheEntry>(fileCachePath(key));
  if (!entry || entry.key !== key) return undefined;
  if (!verifiersMatch(entry.verifiers)) return undefined;
  return entry.compiled;
}

export function writeCompiledFileCache(
  key: string,
  verifiers: readonly FileVerifier[],
  compiled: CachedCompiledFile,
): void {
  if (!isPersistentCheckCacheEnabled()) return;
  const entry: StoredFileCacheEntry = { key, verifiers, compiled };
  writeBinaryEntry(fileCachePath(key), entry);
}

export function computeCheckCacheKey(params: {
  cwd: string;
  inputs: Readonly<Record<string, string>>;
  optionsSignature: unknown;
}): string {
  const hash = createHash("sha256");
  hash.update(getCompilerFingerprint());
  hash.update("\0check\0");
  hash.update(params.cwd);
  hash.update("\0");
  hash.update(JSON.stringify(params.optionsSignature));
  const sortedKeys = Object.keys(params.inputs).sort();
  for (const file of sortedKeys) {
    hash.update(`\0${file}\0${sha256(params.inputs[file] ?? "")}`);
  }
  return hash.digest("hex");
}

export function readWholeCheckCache(
  key: string,
): TypeScript7Diagnostic[] | undefined {
  if (!isPersistentCheckCacheEnabled()) return undefined;
  const entry = readBinaryEntry<StoredCheckCacheEntry>(checkCachePath(key));
  if (!entry || entry.key !== key) return undefined;
  if (!verifiersMatch(entry.verifiers)) return undefined;
  return entry.diagnostics;
}

export function writeWholeCheckCache(
  key: string,
  verifiers: readonly FileVerifier[],
  diagnostics: TypeScript7Diagnostic[],
): void {
  if (!isPersistentCheckCacheEnabled()) return;
  const entry: StoredCheckCacheEntry = { key, verifiers, diagnostics };
  writeBinaryEntry(checkCachePath(key), entry);
}

/** Build the complete verification manifest for a completed TypeScript 7 check. */
export function buildWholeCheckVerifiers(
  cwd: string,
  virtualFilePaths: ReadonlySet<string>,
  programSourceFileNames: readonly string[],
  inputPaths: Iterable<string>,
): FileVerifier[] {
  const seen = new Set<string>();
  const verifiers: FileVerifier[] = [];
  const add = (targetPath: string) => {
    const resolved = path.resolve(targetPath);
    if (seen.has(resolved)) return;
    seen.add(resolved);
    verifiers.push(captureVerifier(resolved));
  };

  const dirsToWatch = new Set<string>([path.resolve(cwd)]);
  const envDirs = new Set<string>([path.resolve(cwd)]);
  for (const inputPath of inputPaths) {
    const dir = path.dirname(path.resolve(cwd, inputPath));
    dirsToWatch.add(dir);
    envDirs.add(dir);
  }

  for (const fileName of programSourceFileNames) {
    const resolved = path.resolve(fileName);
    if (virtualFilePaths.has(resolved)) continue;
    if (path.basename(resolved).startsWith("__funkscript_")) continue;
    add(resolved);
    if (!resolved.includes(`${path.sep}node_modules${path.sep}`)) {
      const dir = path.dirname(resolved);
      dirsToWatch.add(dir);
      envDirs.add(dir);
    }
  }

  for (const dir of dirsToWatch) {
    add(dir);
  }
  for (const envVerifier of collectEnvironmentVerifiers(envDirs)) {
    if (!seen.has(envVerifier.path)) {
      seen.add(envVerifier.path);
      verifiers.push(envVerifier);
    }
  }
  return verifiers;
}
