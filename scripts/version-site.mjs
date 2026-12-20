import { readFile, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function pinLinks(content, version) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error("Invalid docs release");
  return content
    .replaceAll(
      /(https:\/\/github\.com\/de-angelov\/FunkScript\/(?:blob|tree))\/main\//gi,
      `$1/v${version}/`,
    )
    .replaceAll(
      /(https:\/\/raw\.githubusercontent\.com\/de-angelov\/FunkScript)\/main\//gi,
      `$1/v${version}/`,
    )
    .replace(
      "Online sources track main.",
      `Documentation for FunkScript v${version}.`,
    );
}

export async function versionSite(root, version) {
  const { version: packaged } = JSON.parse(
    await readFile(join(root, "package.json"), "utf8"),
  );
  if (version !== packaged)
    throw new Error("Site version must match package.json");
  const dist = join(root, "site", "dist");
  const notes = await readFile(
    join(dist, "project/changelog/index.html"),
    "utf8",
  );
  if (!notes.includes(`>${version}<`))
    throw new Error("Missing release notes for " + version);
  for (const name of await readdir(dist, { recursive: true })) {
    if (!name.endsWith(".html") && name !== "llms.txt") continue;
    const target = join(dist, name);
    const original = await readFile(target, "utf8");
    const pinned = pinLinks(original, version);
    if (original !== pinned) await writeFile(target, pinned);
  }
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url) &&
  process.env.DOCS_RELEASE
) {
  await versionSite(
    resolve(import.meta.dirname, ".."),
    process.env.DOCS_RELEASE,
  );
}
