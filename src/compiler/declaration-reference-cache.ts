import { randomUUID } from "node:crypto";
import * as fs from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import * as path from "node:path";

const MAX_ENTRIES = 20_000;
const MAX_FILE_BYTES = 8 * 1024 * 1024;

function cacheFile(): string {
  const { version } = createRequire(import.meta.url)(
    "typescript71/package.json",
  ) as { version: string };
  const home = homedir();
  const base =
    process.platform === "win32"
      ? process.env.LOCALAPPDATA || path.join(home, "AppData", "Local")
      : process.env.XDG_CACHE_HOME ||
        (process.platform === "darwin"
          ? path.join(home, "Library", "Caches")
          : path.join(home, ".cache"));
  return path.join(
    base,
    "funkscript",
    `declaration-references-v1-${version}.json`,
  );
}

function readEntries(filename: string): Map<string, string[]> {
  const entries = new Map<string, string[]>();
  try {
    if (fs.statSync(filename).size > MAX_FILE_BYTES) return entries;
    const saved: unknown = JSON.parse(fs.readFileSync(filename, "utf8"));
    if (!Array.isArray(saved)) return entries;
    for (const entry of saved.slice(-MAX_ENTRIES)) {
      if (
        Array.isArray(entry) &&
        typeof entry[0] === "string" &&
        Array.isArray(entry[1]) &&
        entry[1].every((item: unknown) => typeof item === "string")
      ) {
        entries.set(entry[0], entry[1]);
      }
    }
  } catch {
    // Missing, unreadable, or invalid cache data is a cache miss.
  }
  return entries;
}

/** Saves parsed declaration references across CLI and language server processes. */
export class DeclarationReferenceCache {
  private entries?: Map<string, string[]>;
  private dirty = false;

  constructor(private readonly filename = cacheFile()) {}

  getOrParse(key: string, parse: () => string[]): readonly string[] {
    const entries = (this.entries ??= readEntries(this.filename));
    const cached = entries.get(key);
    if (cached) return cached;
    const references = parse();
    entries.set(key, references);
    if (entries.size > MAX_ENTRIES)
      entries.delete(entries.keys().next().value!);
    this.dirty = true;
    return references;
  }

  flush(): void {
    if (!this.dirty || !this.entries) return;
    this.dirty = false;
    const data = JSON.stringify([...this.entries]);
    if (Buffer.byteLength(data) > MAX_FILE_BYTES) return;
    const temporary = `${this.filename}.${randomUUID()}.tmp`;
    try {
      fs.mkdirSync(path.dirname(this.filename), {
        recursive: true,
        mode: 0o700,
      });
      const fd = fs.openSync(temporary, "wx", 0o600);
      try {
        try {
          fs.writeFileSync(fd, data);
        } finally {
          fs.closeSync(fd);
        }
        fs.renameSync(temporary, this.filename);
      } finally {
        fs.rmSync(temporary, { force: true });
      }
    } catch {
      // The parsed references remain available in memory if persistence fails.
    }
  }
}
