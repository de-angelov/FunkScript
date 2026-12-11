# Package entry point migration

Update projects to use the current imports from the [package reference](reference/api.md).
The Vite integration exports `funkscriptPlugin` from `funkscript/vite`. The
Bun and esbuild integrations export `funkscriptBunPlugin` and
`funkscriptEsbuildPlugin`.

Use `funkscript.config.fun` for project configuration and the `funkscript.`
prefix for VS Code settings. Environment variables such as
`FUNKSCRIPT_NO_CACHE` use the `FUNKSCRIPT_` prefix. Rebuild generated TypeScript
and regenerate the type view under `.funkscript/types` after updating a project.
