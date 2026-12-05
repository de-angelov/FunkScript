# Diagnostics

`funkscript check --json` and the language server use stable `FS_*` identifiers
for diagnostics with a FunkScript-specific mapping. The LSP `Diagnostic.code`
and `data.diagnosticCode` match the CLI JSON `code`; TypeScript diagnostics
without a mapping retain their numeric TypeScript code.

Use `funkscript explain <code>` for the summary, explanation, and suggested
action for a diagnostic. For example:

```sh
funkscript explain FS_UNHANDLED_ERROR
funkscript explain FS_NON_EXHAUSTIVE_MATCH --json
funkscript explain --list
```

The explain command also accepts the corresponding `FUN_*` presentation codes,
compiler intermediate codes, and numeric TypeScript identifiers in `TS####`
form. The old LSP lexer identifier `FS_LEXER` remains accepted as an alias for
`FS_SYNTAX`.

The code-backed registry in `src/compiler/diagnostic-catalog.ts` is the source
for stable identifiers, broad `FUN_*` classifications, and per-code
explanations. Its entries are tested against compiler rule emissions and both
diagnostic presentation surfaces.
