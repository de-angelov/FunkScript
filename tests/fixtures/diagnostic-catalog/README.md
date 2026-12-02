# Diagnostic regression catalog

Each case records a small broken program, a corrected program, and the parts of
its diagnostic that must remain useful. The catalog exercises the compiler checker and JSON repair-hint pipeline
through `tests/diagnostic-catalog.test.ts`.
It checks the source location, identifying message, applicable guidance, and
repair metadata where available. Fixed programs must produce no diagnostics.

To add a case:

1. Reduce a real confusing or misleading error to a standalone `.fun` file.
2. Add a corresponding `.fixed.fun` file that demonstrates a valid solution.
3. Add an entry to `catalog.json` with the expected code, one-based location,
   and the smallest stable message or guidance fragments that explain the issue.
   Include a repair hint kind or replacement when those are important to the case.
4. Run `npm run build` and `npx vitest run tests/diagnostic-catalog.test.ts`.

The checks intentionally avoid complete message snapshots so wording can improve
without losing the specific information users need. Changes to a location,
diagnostic code, or required guidance should be reviewed as user-facing changes.
