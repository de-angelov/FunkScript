// @ts-check
import { readFileSync } from "node:fs";
import { defineConfig } from "astro/config";
import { sections } from "./src/navigation.mjs";
import starlight from "@astrojs/starlight";

const funkscriptGrammar = () =>
  JSON.parse(
    readFileSync(
      new URL("./src/grammars/funkscript.tmLanguage.json", import.meta.url),
      "utf8",
    ),
  );

const searchFocusScript = readFileSync(
  new URL("./src/scripts/search-focus.js", import.meta.url),
  "utf8",
);

export default defineConfig({
  site: "https://denisangelov.xyz",
  base: "/FunkScript",
  integrations: [
    starlight({
      favicon: "/favicon.svg?v=funkscript",
      title: process.env.DOCS_RELEASE
        ? `FunkScript v${process.env.DOCS_RELEASE}`
        : process.env.DOCS_COMMIT
          ? "FunkScript (main)"
          : "FunkScript Preview",
      logo: {
        src: "./src/assets/mascotv2.svg",
        alt: "FunkScript mascot: a purple chameleon in sunglasses under a sunset",
      },
      customCss: ["./src/styles/mascot.css"],
      expressiveCode: {
        shiki: {
          langs: [funkscriptGrammar],
        },
      },
      social: [
        {
          icon: "github",
          label: "GitHub",
          href: "https://github.com/de-angelov/FunkScript",
        },
      ],
      components: {
        SiteTitle: "./src/components/SiteTitle.astro",
      },
      head: [
        {
          tag: "script",
          content: searchFocusScript,
        },
      ],
      sidebar: [
        { label: "All documentation", slug: "docs" },
        { label: "Playground", link: "/playground/" },
        ...sections.map(({ label, items }) => ({
          label,
          items: items.map(({ description: _description, ...item }) => item),
        })),
      ],
    }),
  ],
});
