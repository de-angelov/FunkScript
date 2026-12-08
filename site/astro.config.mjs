// @ts-check
import { readFileSync } from "node:fs";
import { defineConfig } from "astro/config";
import starlight from "@astrojs/starlight";

const funscriptGrammar = () =>
  JSON.parse(
    readFileSync(
      new URL("./src/grammars/funscript.tmLanguage.json", import.meta.url),
      "utf8",
    ),
  );

export default defineConfig({
  site: "https://funscript.denisangelov.xyz",
  integrations: [
    starlight({
      title: "FunkScript",
      logo: {
        src: "./src/assets/funscript-mascot.png",
        alt: "FunkScript mascot: a purple chameleon in sunglasses under a sunset",
      },
      customCss: ["./src/styles/mascot.css"],
      expressiveCode: {
        shiki: {
          langs: [funscriptGrammar],
        },
      },
      social: [
        {
          icon: "github",
          label: "GitHub",
          href: "https://github.com/de-angelov/FunkScript",
        },
      ],
      sidebar: [
        {
          label: "Guides",
          items: [
            { label: "Overview", slug: "guides/overview" },
            { label: "Language Overview", slug: "guides/language-overview" },
            { label: "Syntax", slug: "guides/syntax" },
            { label: "Pipelines", slug: "guides/pipelines" },
            { label: "Tooling", slug: "guides/tooling" },
            { label: "Compatibility", slug: "guides/compatibility" },
          ],
        },
        {
          label: "Reference",
          items: [
            { label: "Language Reference", slug: "reference/language" },
            { label: "CLI Reference", slug: "reference/cli" },
            { label: "Package Entry Points", slug: "reference/api" },
            { label: "Diagnostics", slug: "reference/diagnostics" },
            { label: "Examples", slug: "reference/examples" },
            { label: "Tested Examples", slug: "reference/tested-examples" },
            { label: "Feature Map", slug: "reference/features" },
            {
              label: "Language Contracts",
              slug: "reference/language-contracts",
            },
          ],
        },
        {
          label: "Project",
          items: [
            { label: "Docs Audit Plan", slug: "project/docs-audit-plan" },
            { label: "Roadmap", slug: "project/roadmap" },
          ],
        },
      ],
    }),
  ],
});
