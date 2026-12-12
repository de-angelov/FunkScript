import * as fs from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "..");
const SCAN_ROOTS = ["examples", "tests/fixtures"];
const EXTENSIONS = new Set([".fun", ".funx"]);

const LEGACY_ERROR = /^\s*(?:export\s+)?error\s+[A-Z][A-Za-z0-9_]*\s*\(/;
const LEGACY_SERVICE =
  /^\s*(?:export\s+)?service\s+[A-Z][A-Za-z0-9_]*(?:\s+"[^"]*")?\s*$/;

function* walk(dir: string): Generator<string> {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      yield* walk(full);
    } else if (EXTENSIONS.has(path.extname(entry.name))) {
      yield full;
    }
  }
}

/**
 * The legacy `error Name(...)` and indented `service Name` bodies were removed
 * under the Strict Zero-Alias policy. Keep examples and fixtures on the
 * canonical braced form so documentation cannot drift back.
 */
describe("legacy declaration syntax guard", () => {
  it("keeps examples and fixtures on the canonical braced form", () => {
    const offenders: string[] = [];
    for (const root of SCAN_ROOTS) {
      const absolute = path.join(ROOT, root);
      if (!fs.existsSync(absolute)) continue;
      for (const file of walk(absolute)) {
        const lines = fs.readFileSync(file, "utf8").split("\n");
        for (const [index, line] of lines.entries()) {
          if (LEGACY_ERROR.test(line) || LEGACY_SERVICE.test(line)) {
            offenders.push(
              `${path.relative(ROOT, file)}:${index + 1}: ${line.trim()}`,
            );
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
