# Publishing FunkScript

The npm package is `funkscript`. Its version comes from the root `package.json`.
The package includes the built CLI, library, runtime adapters, source maps, and
license. The `funkscript` command is the preferred CLI; `funscript` is an alias.

For a first manual publication, sign in with `npm login`, verify the account with
`npm whoami`, then run `npm run pr:check` and `npm publish --access public` from
the repository root. Complete npm's authentication and two-factor prompts.
The package name and version must be available on npm. Publishing is permanent
for that name and version.

For subsequent releases, configure npm trusted publishing for repository
`de-angelov/FunkScript`, workflow file `release.yml`, and environment
`npm-release`. Run **Release npm and VS Code** on `main`, choose `npm` as the
publish target and select a version increment. The workflow verifies the package,
increments its version, commits the changes, and publishes the tarball. The
same workflow can also publish both packages together. See [CI and release operations](ci-release.md) for
setup and retry instructions.

Trusted publishing requires configuration in the npm package settings and a
GitHub-hosted runner; adding the workflow alone does not authorize it. See
[npm's trusted publishing documentation](https://docs.npmjs.com/trusted-publishers/).
