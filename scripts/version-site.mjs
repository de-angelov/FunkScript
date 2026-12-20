import { readFile, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function pinLinks(content, version) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error("Invalid docs release");
  return pinSource(
    content,
    `v${version}`,
    `Documentation for FunkScript v${version}.`,
  );
}

export function pinMainLinks(content, commit) {
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error("Invalid docs commit");
  return pinSource(
    content,
    commit,
    `Documentation built from main at ${commit}. Features may differ from the published package.`,
  );
}

function pinSource(content, ref, description) {
  return content
    .replaceAll(
      /(https:\/\/github\.com\/de-angelov\/FunkScript\/(?:blob|tree))\/main\//gi,
      `$1/${ref}/`,
    )
    .replaceAll(
      /(https:\/\/raw\.githubusercontent\.com\/de-angelov\/FunkScript)\/main\//gi,
      `$1/${ref}/`,
    )
    .replace("Online sources track main.", description);
}

async function verifyRelease(root, dist, version) {
  const { version: packaged } = JSON.parse(
    await readFile(join(root, "package.json"), "utf8"),
  );
  if (version !== packaged)
    throw new Error("Site version must match package.json");

  const notes = await readFile(
    join(dist, "project/changelog/index.html"),
    "utf8",
  );
  if (!notes.includes(`>${version}<`))
    throw new Error("Missing release notes for " + version);
}

async function versionSite(root, version, commit) {
  if (version && commit) throw new Error("Choose one docs source");
  const dist = join(root, "site", "dist");
  if (version) await verifyRelease(root, dist, version);
  for (const name of await readdir(dist, { recursive: true })) {
    if (!name.endsWith(".html") && name !== "llms.txt") continue;
    const target = join(dist, name);
    const original = await readFile(target, "utf8");
    const pinned = version
      ? pinLinks(original, version)
      : pinMainLinks(original, commit);
    if (original !== pinned) await writeFile(target, pinned);
  }
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url) &&
  (process.env.DOCS_RELEASE || process.env.DOCS_COMMIT)
) {
  await versionSite(
    resolve(import.meta.dirname, ".."),
    process.env.DOCS_RELEASE,
    process.env.DOCS_COMMIT,
  );
}
