export const sections = [
  {
    label: "Get started",
    items: [
      { label: "Your first app", slug: "guides/overview" },
      {
        label: "Try the playground",
        link: "/playground/",
        description:
          "Run a program in the browser, see console output and inspect the generated TypeScript.",
      },
      { label: "Applications and starters", slug: "guides/applications" },
    ],
  },
  {
    label: "Learn the language",
    items: [
      { label: "Syntax tour", slug: "guides/syntax" },
      { label: "Coming from TypeScript", slug: "guides/from-typescript" },
      { label: "Pipelines", slug: "guides/pipelines" },
      { label: "Language in depth", slug: "guides/language-overview" },
      { label: "Choose a schema", slug: "guides/schemas" },
      { label: "Zod", slug: "guides/interop-zod" },
      { label: "Valibot", slug: "guides/interop-valibot" },
    ],
  },
  {
    label: "Build and integrate",
    items: [
      { label: "Do notation and pipelines", slug: "guides/do-notation" },
      { label: "Load an article page", slug: "guides/article-page" },
      { label: "Build, test and edit", slug: "guides/tooling" },
      { label: "Agent workflow", slug: "guides/agents" },
      {
        label: "Safe refactoring",
        link: "/reference/configuration/#compare-a-change-with-git",
        description:
          "Review changes to exported types and error channels against a Git revision.",
      },
      { label: "Benchmarks", slug: "guides/ai-benchmarks" },
    ],
  },
  {
    label: "Reference",
    items: [
      { label: "Language rules", slug: "reference/language-rules" },
      { label: "Keyword and operator index", slug: "reference/language" },
      { label: "Configuration", slug: "reference/configuration" },
      { label: "CLI", slug: "reference/cli" },
      { label: "Package entry points", slug: "reference/api" },
      { label: "Diagnostics", slug: "reference/diagnostics" },
      { label: "Feature map", slug: "reference/features" },
      { label: "Example programs", slug: "reference/examples" },
      { label: "Tested snippets", slug: "reference/tested-examples" },
    ],
  },
  {
    label: "Releases and contribution",
    items: [
      { label: "Changelog", slug: "project/changelog" },
      { label: "Compatibility", slug: "guides/compatibility" },
      { label: "Roadmap", slug: "project/roadmap" },
      { label: "Contributing", slug: "project/contributing" },
    ],
  },
];
