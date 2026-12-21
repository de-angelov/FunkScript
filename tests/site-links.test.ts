import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkSiteLinks } from "../scripts/check-site-links.mjs";

const makeDist = () => mkdtemp(join(tmpdir(), "funkscript-site-links-"));

describe("site link checker", () => {
  it("accepts existing pages and anchors", async () => {
    const dist = await makeDist();
    try {
      await mkdir(join(dist, "about"), { recursive: true });
      await writeFile(
        join(dist, "index.html"),
        [
          '<a href="/about/">about</a>',
          '<a href="/about/#team">team</a>',
          '<a href="https://example.com">external</a>',
          '<link rel="canonical" href="https://example.com/missing/">',
        ].join("\n"),
      );
      await writeFile(
        join(dist, "about", "index.html"),
        '<h1 id="team">Team</h1>',
      );

      const result = await checkSiteLinks({
        dist,
        log: () => {},
        errorLog: () => {},
      });

      expect(result.ok).toBe(true);
      expect(result.failures).toEqual([]);
    } finally {
      await rm(dist, { recursive: true, force: true });
    }
  });

  it("checks project links and rejects paths that leave the Pages base", async () => {
    const dist = await makeDist();
    try {
      await writeFile(join(dist, "llms.txt"), "FunkScript");
      await writeFile(
        join(dist, "index.html"),
        '<a href="./llms.txt">relative</a><a href="/FunkScript/llms.txt">valid</a><a href="/llms.txt">wrong base</a>',
      );
      const result = await checkSiteLinks({
        dist,
        base: "/FunkScript",
        log: () => {},
        errorLog: () => {},
      });
      expect(result.failures).toEqual([
        "index.html: outside /FunkScript/: '/llms.txt'",
      ]);
    } finally {
      await rm(dist, { recursive: true, force: true });
    }
  });

  it("checks same-page fragments and absolute same-origin links", async () => {
    const dist = await makeDist();
    try {
      await mkdir(join(dist, "about"), { recursive: true });
      await writeFile(
        join(dist, "index.html"),
        [
          '<h1 id="top">Top</h1>',
          '<a href="#top">top</a>',
          '<a href="#missing-self">missing self</a>',
          '<a href="https://denisangelov.xyz/FunkScript/about/#team">absolute</a>',
          '<a href="https://denisangelov.xyz/FunkScript/about/#missing-team">absolute missing</a>',
          '<a href="https://example.com/#elsewhere">external</a>',
        ].join("\n"),
      );
      await writeFile(
        join(dist, "about", "index.html"),
        '<h1 id="team">Team</h1>',
      );

      const result = await checkSiteLinks({
        dist,
        base: "/FunkScript",
        log: () => {},
        errorLog: () => {},
      });

      expect(result.ok).toBe(false);
      expect(result.failures).toEqual([
        "index.html: missing anchor '#missing-self' in index.html",
        "index.html: missing anchor 'https://denisangelov.xyz/FunkScript/about/#missing-team' in about/index.html",
      ]);
    } finally {
      await rm(dist, { recursive: true, force: true });
    }
  });

  it("reports missing pages and anchors", async () => {
    const dist = await makeDist();
    try {
      await mkdir(join(dist, "about"), { recursive: true });
      await writeFile(
        join(dist, "index.html"),
        [
          '<a href="/about/">about</a>',
          '<a href="/missing/">missing</a>',
          '<a href="/about/#nope">nope</a>',
        ].join("\n"),
      );
      await writeFile(
        join(dist, "about", "index.html"),
        '<h1 id="team">Team</h1>',
      );

      const errors: string[] = [];
      const result = await checkSiteLinks({
        dist,
        log: () => {},
        errorLog: (message: string) => errors.push(message),
      });

      expect(result.ok).toBe(false);
      expect(result.failures).toHaveLength(2);
      expect(errors.join("\n")).toContain("missing target '/missing/'");
      expect(errors.join("\n")).toContain("missing anchor '/about/#nope'");
    } finally {
      await rm(dist, { recursive: true, force: true });
    }
  });
});
