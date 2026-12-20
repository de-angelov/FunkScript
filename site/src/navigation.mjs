export const sections = [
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
      { label: "Runnable examples", slug: "reference/examples" },
      { label: "Tested snippets", slug: "reference/tested-examples" },
    ],
  },
  {
    label: "Schemas and validation",
    items: [
      { label: "Choose a schema", slug: "guides/schemas" },
      { label: "Zod", slug: "guides/interop-zod" },
      { label: "Valibot", slug: "guides/interop-valibot" },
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
];
