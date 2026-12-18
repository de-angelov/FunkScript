import { readFile, readdir, stat } from "node:fs/promises";
import { dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(import.meta.dirname, "..");
const DIST = resolve(ROOT, "site", "dist");

const EXTERNAL_PREFIXES = [
  "http://",
  "https://",
  "//",
  "mailto:",
  "tel:",
  "data:",
  "javascript:",
  "blob:",
];

const htmlFiles = async (directory) => {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const file = join(directory, entry.name);
      if (entry.isDirectory()) return htmlFiles(file);
      return entry.isFile() && entry.name.endsWith(".html") ? [file] : [];
    }),
  );
  return nested.flat();
};

const isFile = async (file) => {
  try {
    return (await stat(file)).isFile();
  } catch {
    return false;
  }
};

const decode = (value) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

const withinDist = (dist, file) =>
  file === dist || file.startsWith(`${dist}${sep}`);

const candidateFiles = (dist, sourceFile, pathname) => {
  const target = pathname.startsWith("/")
    ? join(dist, pathname)
    : resolve(dirname(sourceFile), pathname);
  const candidates =
    pathname.endsWith("/") || extname(target) === ""
      ? [join(target, "index.html"), `${target}.html`]
      : [target];
  return candidates.filter((file) => withinDist(dist, file));
};

const resolveLocal = async (dist, sourceFile, href) => {
  const [rawPath, rawFragment = ""] = href.split("#");
  const pathname = decode(rawPath.split("?")[0]);
  if (!pathname) return { file: sourceFile, fragment: decode(rawFragment) };
  const candidates = candidateFiles(dist, sourceFile, pathname);
  for (const candidate of candidates) {
    if (await isFile(candidate)) {
      return { file: candidate, fragment: decode(rawFragment) };
    }
  }
  return { missing: true, target: pathname };
};

const hasAnchor = async (file, fragment, cache) => {
  if (!fragment || !file.endsWith(".html")) return true;
  let text = cache.get(file);
  if (text === undefined) {
    text = await readFile(file, "utf8");
    cache.set(file, text);
  }
  return (
    text.includes(`id="${fragment}"`) || text.includes(`name="${fragment}"`)
  );
};

export const checkSiteLinks = async ({
  dist = DIST,
  base = "",
  log = console.log,
  errorLog = console.error,
} = {}) => {
  const resolvedDist = resolve(dist);
  if (!(await isFile(join(resolvedDist, "index.html")))) {
    throw new Error(
      "site/dist/index.html is missing. Run `npm run site:check` or `npm --prefix site run build` first.",
    );
  }

  const files = await htmlFiles(resolvedDist);
  const failures = [];
  const anchorCache = new Map();
  const seen = new Set();

  for (const file of files) {
    const html = await readFile(file, "utf8");
    for (const match of html.matchAll(/\b(?:href|src)="([^"]*)"/g)) {
      const href = match[1].trim();
      if (
        !href ||
        href.startsWith("#") ||
        EXTERNAL_PREFIXES.some((prefix) => href.startsWith(prefix))
      )
        continue;
      const key = `${file}\0${href}`;
      if (seen.has(key)) continue;
      seen.add(key);

      if (base && href.startsWith("/") && !href.startsWith(base + "/")) {
        failures.push(
          `${relative(resolvedDist, file)}: outside ${base}/: '${href}'`,
        );
        continue;
      }
      const local = href.startsWith("/") ? href.slice(base.length) : href;
      const resolved = await resolveLocal(resolvedDist, file, local);
      const page =
        relative(resolvedDist, file).replaceAll("\\", "/") || "index.html";
      if (resolved.missing) {
        failures.push(`${page}: missing target '${href}'`);
        continue;
      }
      if (resolved.file?.startsWith(resolvedDist) && resolved.fragment) {
        if (!(await hasAnchor(resolved.file, resolved.fragment, anchorCache))) {
          failures.push(
            `${page}: missing anchor '${href}' in ${relative(resolvedDist, resolved.file).replaceAll("\\", "/")}`,
          );
        }
      }
    }
  }

  if (failures.length) {
    for (const failure of failures) errorLog(`Broken link: ${failure}`);
    errorLog(`Found ${failures.length} broken internal link(s).`);
    return { ok: false, failures };
  }

  log(`Checked ${files.length} HTML pages; no broken internal links.`);
  return { ok: true, failures: [] };
};

if (
  process.argv[1] &&
  resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1])
) {
  const result = await checkSiteLinks({ base: "/FunkScript" });
  if (!result.ok) process.exitCode = 1;
}
