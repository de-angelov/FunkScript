# Publishing FunkScript

The npm package is `funkscript`. Its version comes from the root `package.json`.
The package includes the built CLI, library, runtime adapters, source maps, and
license. The `funkscript` command is the preferred CLI; `funscript` is an alias.

For a first manual publication, sign in with `npm login`, verify the account with
`npm whoami`, then run `npm run pr:check` and `npm publish --access public` from
the repository root. Complete npm's authentication and two-factor prompts.
The package name and version must be available on npm. Publishing is permanent
for that name and version.

For subsequent releases, update the version in `package.json` and
`package-lock.json`, regenerate references with `npm run docs:generate`, and
merge the changes into `main`. Configure npm trusted publishing for the GitHub
repository `de-angelov/FunkScript`, workflow file `release.yml`, and environment
`npm-release`. Allow direct `npm publish` for the trusted publisher. Run the
**Prepare npm Release** workflow with the exact version and `publish` enabled.
The workflow verifies the package, creates a draft GitHub release, and publishes
the verified tarball. Prereleases receive the `next` npm tag; other releases
receive `latest`.

Trusted publishing requires configuration in the npm package settings and a
GitHub-hosted runner; adding the workflow alone does not authorize it. See
[npm's trusted publishing documentation](https://docs.npmjs.com/trusted-publishers/).
