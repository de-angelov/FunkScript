# FunkScript documentation

Use Node.js 22.23.4 or newer and a current npm release. From the repository
root, install dependencies with `npm ci` and generate references with
`npm run docs:generate`. Run `npm run site:check` to install site dependencies,
build the site and check links.

To preview the site locally, run `npm --prefix site run dev` and open the
`/FunkScript/` path on the URL Astro prints.

The primary handbook is `site/src/content/docs/docs.mdx`, with the landing page
in `site/src/content/docs/index.md`. Legacy pages under `site/src/content/docs/guides/`
remain published so existing URLs keep working, but the primary sidebar links to
the handbook instead. The [sync script](../scripts/sync-site-reference-docs.mjs)
lists the source for each generated page. The agent guide comes from
[docs/agents.md](../docs/agents.md). The changelog shows versioned entries
from [CHANGELOG.md](../CHANGELOG.md).

Local and CI previews display a Preview label. The [release workflow](../docs/ci-release.md)
sets `DOCS_RELEASE` for a tagged npm release and publishes to GitHub Pages.

To [deploy without a release](../docs/ci-release.md#deploy-documentation-between-releases),
run **Deploy docs site** on `main` with source **main**. This pins source links
to the selected commit. Choose **latest-release** to restore the published docs.

## Documentation directory

The sidebar in `src/navigation.mjs` exposes Home, Get started, the handbook,
Playground, and collapsed Reference and Project appendices. Add new appendices
there with a short frontmatter description. Edit the Zod and Valibot guides in
`docs/interop-*.md` at the repository root, then run `npm run docs:generate` to
refresh the site copies.

The example topics and package usage snippets live in
`scripts/reference-content.mjs`. After building the package, run
`npm run docs:test` from the repository root with Node and Bun installed.
It runs the package snippets and adapter examples, checks the broken and
repaired match and verifies the CLI greeting. Keep those TypeScript snippets
executable as ES modules. CI runs this check separately from the site build.

## Playground execution

Install the root and site dependencies. The site's dev and build commands bundle
the runtime into an ignored asset using the root dependencies. After changing
the compiler, run `npm run playground:build` at the repository root and include
the updated browser compiler in the commit.

Run (Ctrl/Cmd+Enter) executes an exported `main` value, zero-argument function
or Effect. The runtime captures console messages, waits for promises and
renders JSX as static text. It loads only on demand. Opening a shared link
only compiles the source. Each run uses a new worker in a sandboxed frame
with no same-origin access and a restrictive network policy. The runner
limits execution to five seconds and displays up to 200 messages.
