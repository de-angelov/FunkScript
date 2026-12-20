# FunkScript documentation

Use Node.js 22.23.4 or newer and a current npm release. From the repository
root, install dependencies with `npm ci` and generate references with
`npm run docs:generate`. Run `npm run site:check` to install site dependencies,
build the site and check links.

To preview the site locally, run `npm --prefix site run dev` and open the
`/FunkScript/` path on the URL Astro prints.

Edit the guides under `site/src/content/docs`. The [sync script](../scripts/sync-site-reference-docs.mjs)
lists the source for each generated page. The agent guide comes from
[docs/agents.md](../docs/agents.md). The changelog shows versioned entries
from [CHANGELOG.md](../CHANGELOG.md).

Local and CI previews display a Preview label. The [release workflow](../docs/ci-release.md)
sets `DOCS_RELEASE` for a tagged npm release and publishes to GitHub Pages.
