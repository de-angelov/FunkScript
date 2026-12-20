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

To [deploy without a release](../docs/ci-release.md#deploy-documentation-between-releases),
run **Deploy docs site** on `main` with source **main**. This pins source links
to the selected commit. Choose **latest-release** to restore the published docs.

## Documentation directory

Add each guide, reference or project page to `src/navigation.mjs` and give it a
short frontmatter description. The sidebar and `/FunkScript/docs/` use the same
groups. The site build checks that every page in those folders is listed.
Edit the Zod and Valibot guides in `docs/interop-*.md` at the repository root,
then run `npm run docs:generate` to refresh the site copies.

The example topics and package usage snippets live in
`scripts/reference-content.mjs`. After building the package, run
`npm run docs:test` from the repository root with Node and Bun installed.
It runs the package snippets and adapter examples, checks the broken and
repaired match and verifies the CLI greeting. Keep those TypeScript snippets
executable as ES modules. CI runs this check separately from the site build.
