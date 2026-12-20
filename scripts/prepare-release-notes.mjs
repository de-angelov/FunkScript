import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function promoteRelease(notes, version) {
  if (!/^\d+\.\d+\.\d+$/.test(version))
    throw new Error("Expected an npm release version");
  const marker = "## Unreleased\n";
  if (notes.split(marker).length !== 2)
    throw new Error("Expected one Unreleased heading");
  if (notes.split("\n").includes(`## ${version}`))
    throw new Error("Release notes already exist");
  const [header, rest] = notes.split(marker);
  const boundary = rest.search(/^## /m);
  const body = (boundary === -1 ? rest : rest.slice(0, boundary)).trim();
  const previous = boundary === -1 ? "" : rest.slice(boundary);
  const summary =
    body ||
    `- [View the published package](https://www.npmjs.com/package/funkscript/v/${version}).`;
  return (
    `${header}${marker}\n## ${version}\n\n${summary}\n\n${previous}`.trimEnd() +
    "\n"
  );
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const { version } = JSON.parse(await readFile("package.json", "utf8"));
  const file = "CHANGELOG.md";
  await writeFile(file, promoteRelease(await readFile(file, "utf8"), version));
}
