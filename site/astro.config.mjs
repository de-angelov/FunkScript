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
      title: process.env.DOCS_RELEASE
        ? `FunkScript v${process.env.DOCS_RELEASE}`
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
      sidebar: [
        { label: "Playground", link: "/playground/" },
        {
          label: "Getting started",
          items: [
            { label: "Your first app", slug: "guides/overview" },
            { label: "Applications and starters", slug: "guides/applications" },
            { label: "Build, test and edit", slug: "guides/tooling" },
          ],
        },
        {
          label: "Learn FunkScript",
          items: [
            { label: "Syntax tour", slug: "guides/syntax" },
            { label: "Pipelines", slug: "guides/pipelines" },
            { label: "Language in depth", slug: "guides/language-overview" },
            { label: "Valibot interop", slug: "guides/interop-valibot" },
            { label: "Runnable examples", slug: "reference/examples" },
            { label: "Tested snippets", slug: "reference/tested-examples" },
          ],
        },
        {
          label: "AI-assisted development",
          items: [
            { label: "Agent workflow", slug: "guides/agents" },
            {
              label: "Safe refactoring",
              link: "/reference/configuration/#compare-a-change-with-git",
            },
            { label: "Benchmarks", slug: "guides/ai-benchmarks" },
          ],
        },
        {
          label: "Reference",
          items: [
            { label: "Language", slug: "reference/language" },
            { label: "Configuration", slug: "reference/configuration" },
            { label: "CLI", slug: "reference/cli" },
            { label: "Package entry points", slug: "reference/api" },
            { label: "Diagnostics", slug: "reference/diagnostics" },
            { label: "Feature map", slug: "reference/features" },
          ],
        },
        {
          label: "Project",
          items: [
            { label: "Changelog", slug: "project/changelog" },
            { label: "Compatibility", slug: "guides/compatibility" },
            { label: "Roadmap", slug: "project/roadmap" },
            { label: "Contributing", slug: "project/contributing" },
          ],
        },
      ],
    }),
  ],
});
