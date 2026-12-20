# CI and release operations

## Continuous integration

The `CI` workflow checks pushes and pull requests to `main`. It installs Node.js,
Bun and the locked dependencies, builds the compiler and VS Code extension, and
runs the repository's formatting, lint, test, documentation and package checks.

## Documentation site

The Astro/Starlight docs site lives in `site/` and is validated by
`npm run site:check` (install, build, and internal link/anchor checks). The
`Deploy docs site` workflow builds the same checks and publishes `site/dist` to
GitHub Pages at <https://denisangelov.xyz/FunkScript/>.

Repository settings for the Pages deployment:

- Set **Settings → Pages → Build and deployment → Source** to **GitHub Actions**.
- Leave the project custom domain blank to inherit the account domain and enable **Enforce HTTPS**.
- Keep Astro's base path and the link checker's project path aligned with `/FunkScript`.

CI builds a preview on pushes and pull requests.

### Deploy documentation between releases

In **Actions → Deploy docs site → Run workflow**, select the `main` branch
and choose a source.

- **main** deploys the commit selected when the run starts. The header shows
  **FunkScript (main)**. Source links in the site and `llms.txt` point to that
  commit. These docs can describe features ahead of the published package.
- **latest-release** restores the site from the Git tag matching npm's
  `latest` version. This also works for retrying a failed release deployment.

Both choices publish to the same GitHub Pages site. Neither changes package
versions, creates tags or publishes packages. The next npm release replaces
the manual deployment with its tagged documentation.

### Deploy with an npm release

A VS Code-only release leaves the site unchanged.

1. Add user-facing changes to `## Unreleased` in `CHANGELOG.md`.
2. On a new npm release the workflow moves that section under the new version,
   regenerates references, and checks the versioned site before publication.
3. After the npm tag succeeds, the reusable **Deploy docs site** workflow checks
   npm's `latest` version, the Git tag, the release commit and `package.json`.
   It regenerates and builds from that tag. Source links on the site and in
   `llms.txt` point to the release tag. The site header shows the same version.
4. If deployment fails, rerun the failed job or use **latest-release** above.
   A release must include the versioned site scripts and a matching
   `v<version>` tag.

## Releasing npm and the VS Code extension

The manually started **Release npm and VS Code** workflow increments the npm
package and extension versions independently. For example, `patch` advances
`0.2.5` to `0.2.6` and `0.1.0` to `0.1.1`. Select `minor` or `major` for a
larger increment. Choose `both`, `npm`, or `vscode` to publish a new release.
Only the selected packages have their versions incremented. In GitHub Actions,
open **Release npm and VS Code**, select **Run workflow**, and choose the target
and version increment from the dropdown menus.

Before using the workflow:

1. Configure npm trusted publishing for `funkscript` with repository owner
   `de-angelov`, repository `FunkScript`, workflow `release.yml`, and environment
   `npm-release`. The npm publish job needs the `id-token: write` permission;
   the workflow does not use an npm token. Enable direct publishing for the
   trusted publisher. The npm job leaves `registry-url` unset so setup-node does
   not add an authentication-token placeholder.
2. In the Visual Studio Marketplace publisher's **Trusted Publishing** settings,
   authorize owner `de-angelov`, repository `FunkScript`, workflow `release.yml`,
   and leave environment empty. The old `vscode-publish.yml` policy does not
   authorize the unified workflow. The publisher ID must be `de-angelov`.
3. Make sure GitHub Actions can push the release commit to `main`. If branch
   protection prevents that, configure an appropriate authorized bypass or use a
   release pull request instead; the workflow stops before publishing if the
   push fails. Configure the existing `npm-release` environment as desired.

Run a workflow on `main` and choose an increment. The release workflow checks out
the selected main commit, bumps the selected manifests and npm lockfile as needed,
regenerates reference docs,
runs the PR checks and extension grammar tests, and builds an npm tarball and a
VSIX. It then confirms `main` did not change, commits the verified version changes,
and publishes the selected artifacts using OIDC. The
verified artifacts remain available from the workflow run for 30 days.

After each successful publication, a separate job creates an annotated tag on
the release commit: `v<version>` for npm and `vscode-v<version>` for the
extension. If a tag job fails, rerun the failed job from the original workflow
run; it accepts an existing tag only when it points to the same commit. Check
repository tag protection rules if GitHub Actions cannot push tags.

Publishing to two registries is not atomic. If one succeeds and the other fails,
run the workflow again with `increment: resume` and `publish_target` set to
the failed publisher. By default, resume selects the latest `Release npm ...
and VS Code ...` commit on main. To resume an older release, supply its full
commit SHA in `resume_sha`. Resume rebuilds and verifies the artifacts from that
release commit without incrementing either version. Do not retry a package that was already
published: registry versions are immutable. A failure before the version commit
can be retried as a new release. If `main` changes while a new release is being
verified, the workflow stops before committing or publishing; run it again.

For a bad npm release, deprecate the affected version with an explanation and
publish a corrected version. Do not try to overwrite an existing version.
