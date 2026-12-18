// @ts-check
import { readFileSync } from "node:fs";
import { defineConfig } from "astro/config";
import starlight from "@astrojs/starlight";

const funkscriptGrammar = () =>
  JSON.parse(
    readFileSync(
      new URL("./src/grammars/funkscript.tmLanguage.json", import.meta.url),
      "utf8",
    ),
  );

export default defineConfig({
  site: "https://denisangelov.xyz",
  base: "/FunkScript",
  integrations: [
    starlight({
      title: "FunkScript",
      logo: {
        src: "./src/assets/funkscript-mascot.png",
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
      sidebar: [
        {
          label: "Guides",
          items: [
            { label: "Overview", slug: "guides/overview" },
            { label: "AI coding agents", slug: "guides/agents" },
            { label: "Language Overview", slug: "guides/language-overview" },
            { label: "Syntax", slug: "guides/syntax" },
            { label: "Pipelines", slug: "guides/pipelines" },
            { label: "Tooling", slug: "guides/tooling" },
            { label: "Compatibility", slug: "guides/compatibility" },
            {
              label: "Valibot Interoperability",
              slug: "guides/interop-valibot",
            },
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
