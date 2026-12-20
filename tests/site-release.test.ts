import { expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { promoteRelease } from "../scripts/prepare-release-notes.mjs";
import { pinLinks } from "../scripts/version-site.mjs";

it("promotes exactly one section and preserves previous releases", () => {
  const prior = "## 1.0.0\n\n- Previous release.\n";
  const draft = "# Changelog\n\n## Unreleased\n\n- New feature.\n\n" + prior;
  const promoted = promoteRelease(draft, "1.1.0");
  expect(promoted).toBe(
    "# Changelog\n\n## Unreleased\n\n## 1.1.0\n\n- New feature.\n\n" + prior,
  );
  expect(() => promoteRelease(promoted, "1.1.0")).toThrow("already exist");
  expect(() => promoteRelease(prior, "1.1.0")).toThrow("Unreleased");
  expect(promoteRelease(promoted, "1.1.1")).toContain("funkscript/v/1.1.1");
});

it("pins source and agent links without rewriting independent application repos", () => {
  const urls = [
    "https://github.com/de-angelov/FunkScript/blob/main/examples/hello.fun",
    "https://raw.githubusercontent.com/de-angelov/FunkScript/main/docs/syntax.md",
    "https://github.com/de-angelov/FunkScript-user-login/tree/main/node",
    "Online sources track main.",
  ];
  const release = pinLinks(urls.join("\n"), "1.2.3");
  expect(release.split("\n")).toEqual([
    urls[0].replace("/main/", "/v1.2.3/"),
    urls[1].replace("/main/", "/v1.2.3/"),
    urls[2],
    "Documentation for FunkScript v1.2.3.",
  ]);
  expect(() => pinLinks("", "main")).toThrow("Invalid docs release");
});

it("keeps development tasks and unreleased notes off the public site", async () => {
  const read = (file: string) => readFile(file, "utf8");
  const changelog = await read("site/src/content/docs/project/changelog.md");
  expect(changelog).not.toContain("## Unreleased");
  expect(changelog).not.toContain("## Earlier history");
  expect(changelog).toMatch(/^## \d+\.\d+\.\d+$/m);
  expect(await read("site/astro.config.mjs")).not.toContain("docs-audit-plan");
  await expect(
    read("site/src/content/docs/project/docs-audit-plan.md"),
  ).rejects.toMatchObject({ code: "ENOENT" });
});
