export const sidebar = [
  { label: "Home", link: "/" },
  { label: "Get started", link: "/docs/#get-started" },
  { label: "Documentation", slug: "docs" },
  { label: "Playground", link: "/playground/" },
  {
    label: "Reference",
    collapsed: true,
    items: [
      { label: "Language rules", slug: "reference/language-rules" },
      { label: "Keyword and operator index", slug: "reference/language" },
      { label: "Configuration", slug: "reference/configuration" },
      { label: "CLI", slug: "reference/cli" },
      { label: "Package entry points", slug: "reference/api" },
      { label: "Official helpers", slug: "guides/helpers" },
      { label: "Diagnostics", slug: "reference/diagnostics" },
      { label: "Feature map", slug: "reference/features" },
      { label: "Example programs", slug: "reference/examples" },
      { label: "Tested snippets", slug: "reference/tested-examples" },
    ],
  },
  {
    label: "Project",
    collapsed: true,
    items: [
      { label: "Changelog", slug: "project/changelog" },
      { label: "Roadmap", slug: "project/roadmap" },
      { label: "Contributing", slug: "project/contributing" },
    ],
  },
];
