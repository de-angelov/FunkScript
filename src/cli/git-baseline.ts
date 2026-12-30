import { execFileSync } from "node:child_process";
import * as path from "node:path";

function git(args: string[], input?: string) {
  return execFileSync("git", args, {
    input,
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["pipe", "pipe", "pipe"],
  });
}

/** Resolve once to an immutable commit. Never checkout or run historical project code. */
export function readBaseline(ref: string) {
  const commit = git([
    "rev-parse",
    "--verify",
    "--end-of-options",
    ref + "^{commit}",
  ])
    .toString()
    .trim();
  if (!/^[a-f0-9]{40,64}$/.test(commit))
    throw new Error("Invalid baseline commit");
  const entries = git(["ls-tree", "-rz", commit, "--", "."])
    .toString()
    .split("\0")
    .flatMap((row) => {
      const match =
        /^100[0-7]{3} blob ([a-f0-9]+)\t(.+\.(?:funx?|tsx?|mts|cts))$/s.exec(
          row,
        );
      if (
        !match?.[1] ||
        !match[2] ||
        /(^|\/)(\.[^/]*|node_modules|dist|build|coverage)\//.test(match[2])
      )
        return [];
      return [{ file: path.resolve(match[2]), oid: match[1] }];
    });
  const sources = new Map<string, string>();
  if (!entries.length) return sources;
  const data = git(
    ["cat-file", "--batch"],
    entries.map((e) => e.oid + "\n").join(""),
  );
  let pos = 0;
  for (const { file, oid } of entries) {
    const end = data.indexOf(10, pos);
    const [id, kind, length] = data.toString("utf8", pos, end).split(" ");
    const next = end + 1 + Number(length);
    if (id !== oid || kind !== "blob" || data[next] !== 10)
      throw new Error("Incomplete Git baseline");
    sources.set(file, data.toString("utf8", end + 1, next));
    pos = next + 1;
  }
  return sources;
}
export function underTarget(file: string, target: string) {
  const relative = path.relative(path.resolve(target), file);
  return (
    !path.isAbsolute(relative) &&
    relative !== ".." &&
    !relative.startsWith(".." + path.sep)
  );
}
