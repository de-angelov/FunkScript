# Optional developer toolchain helper

After cloning the repository, run `sh scripts/toolchain.sh status` on macOS/Linux or
`./scripts/toolchain.ps1 status` in PowerShell on Windows. The helper supports Node.js
20+ and npm 10+. For checkout development, it links this checkout's `funkscript` executable globally for the current
npm prefix (a published CLI package is also available on npm as `funkscript`). It does not install
Node.js or npm. Install Node.js 20+ and npm 10+ from [nodejs.org](https://nodejs.org/) first.
Some example-only development dependencies require Node.js 22.19+; use that version
for a strict-engine development install and for the HTTP example.

Use `install`, `update`, or `uninstall` as the subcommand. Each displays the affected
tool and command, then asks for an interactive confirmation. `--dry-run` (PowerShell:
`-DryRun`) prints the proposed command without executing it. `status` is read-only.
Only the FunkScript npm link is removed by `uninstall`; Node, npm, editors, and their
configuration are never changed.

The helper supports POSIX shells on macOS/Linux and PowerShell on Windows, provided
`node` and `npm` are on PATH. Other package managers and unsupported environments
should use the manual route: install Node.js 22.19+ for development, run `npm install` in this checkout,
then `npm link`. To repair a link, run `npm unlink -g funkscript` and `npm link` from
the checkout. To roll back, run `npm unlink -g funkscript`.

VS Code is detected when its `code` command is available. The published VS Code extension (`de-angelov.funkscript-vscode`) is installed separately through VS Code or from a packaged VSIX and is not managed by this helper. Corepack and other recommended tools are optional and
are not modified.

Inspect the complete helper before running it: `sed -n '1,240p' scripts/toolchain.sh`
or `Get-Content scripts/toolchain.ps1`. All commands are repository-owned; nothing is
downloaded or executed remotely.

## Optional TypeScript 7.1 content mapper

FunkScript's content mapper targets the stable TypeScript 7.1 API. The mapper
integration remains opt-in; add this top-level entry to `tsconfig.json` in a
project configured for TypeScript 7.1.

```json
{
  "contentMappers": [
    { "package": "funkscript", "extensions": [".fun", ".funx"] }
  ]
}
```

In VS Code, use the TypeScript 7 extension in a trusted workspace and grant permission to run the mapper. The FunkScript extension registers both extensions so TypeScript can discover configured projects when a FunkScript file opens. Configured projects take their mapper settings from `tsconfig.json`. Standalone LSP clients enable external code with `initializationOptions.runExternalCode`. The `--runExternalCode` flag is for the compiler CLI. [TypeScript 7.1 package](https://www.npmjs.com/package/typescript/v/7.1.2) · [TypeScript 7.1 API announcement](https://devblogs.microsoft.com/typescript/announcing-typescript-7-1-rc/) · [Content mapper protocol](https://github.com/microsoft/typescript-go/pull/4712)

Import `./greet.fun` and `./badge.funx` directly for live TypeScript checks. Type-only imports such as `import type { User } from "./model.fun"` resolve exported types, including types generated for `fromTs` schemas. To keep an existing `./greet.js` import, add a forwarding file at `.funkscript/types/greet.ts` with `export * from "../../greet.fun";` and set `rootDirs` to `[".", ".funkscript/types"]` for that layout. Forward a default export separately when needed. Use a `.tsx` forwarding file for a `.funx` source. Existing generated implementation mirrors can serve saved types, so use a separate overlay directory if a build plugin continues to generate those mirrors.

The mapper maps unchanged text for diagnostics and navigation. Diagnostics in rewritten code can be reported at the top of the original file. The FunkScript language server continues to handle source edits such as rename and formatting. The generated type view remains the default because TypeScript versions without content mappers and configured projects without an approved mapper still need it.

Run `npm run build` and `node scripts/check-content-mapper.mjs` to reproduce the headless editor checks. The script starts TypeScript's native language server and verifies unsaved edits to both extensions, direct imports and `.js` forwarding imports, declaration navigation, and exact UTF-16 diagnostic ranges. Set `FUNKSCRIPT_MAPPER_TSC` to an absolute path to another native TypeScript version's `bin/tsc` to run the same checks.

## Compilation performance benchmarking

To establish reproducible compilation baselines for small files and pipelines, run
the compilation benchmark script:

```bash
npm run build
node scripts/benchmark-compile.mjs
```

### Options

The benchmark runner supports the following options:

- `-i, --iterations <n>`: Number of measured iterations per test case (default: `5`).
- `-w, --warmups <n>`: Number of initial unmeasured warmup iterations (default: `3`).
- `--json`: Output full benchmark results and environment metadata as JSON.
- `-h, --help`: Display usage and available options.

### Capturing a baseline

To capture and persist a baseline for regression tracking or environment comparison:

```bash
node scripts/benchmark-compile.mjs --json > benchmark-baseline.json
```

Or for human-readable output:

```bash
node scripts/benchmark-compile.mjs > baseline.txt
```

### Context construction and measurement boundaries

- **Setup outside timed region**: File I/O (reading `.fun` fixture files from `tests/fixtures/benchmarks/`)
  and module initialization (`import { compileString } from "../dist/index.js"`) are performed
  prior to the measurement loop.
- **Context construction included**: Each call to the public `compileString` entry point constructs
  an instance of `TypeScriptCompilationContext` to infer type-directed pipeline companions, validate
  numeric comparison constraints, and apply JavaScript interop nullability. Because context
  construction is an integral step of compilation rather than pre-warmed external state, it is
  included in each measurement iteration.
- **Warmup phase**: Unmeasured warmup iterations run first to allow the V8 JIT compiler and internal
  caches to stabilize before timings are recorded.

### Comparison limitations

When interpreting or comparing benchmark results:

1. **Hardware and OS variations**: Timing values vary across CPU architectures, clock frequencies,
   core counts, available memory, and operating systems.
2. **Environment-specific, not universal targets**: Timings must be evaluated relative to a baseline
   captured on the _same machine and configuration_, not treated as universal SLAs or hard CI gates.
3. **TypeScript program initialization**: Pipeline compilation triggers TypeScript type-checking
   over Effect library declarations, which dominates small-file parse and emit times. Variations in
   disk or memory cache state can introduce jitter between runs.

### Example baseline

The following baseline illustrates representative output from an AMD Ryzen AI 7 350 workstation
running Linux under WSL2 with Node.js v20.20.2:

```text
===============================================================
            FunkScript Compilation Benchmark Baseline
===============================================================
Node.js:      v20.20.2 (V8 11.3.244.8-node.38)
System:       Linux 6.18.54.1-microsoft-standard-WSL2 (linux x64)
CPU:          AMD Ryzen AI 7 350 w/ Radeon 860M (16 cores)
Memory:       15.21 GB total (11.31 GB free)
Config:       3 warmups, 5 measured iterations per case
Context:      Included in each measurement (TypeScriptCompilationContext)
---------------------------------------------------------------
Running benchmark: Small file compilation (small-file)...
  File:    tests/fixtures/benchmarks/small.fun
  Context: included (TypeScriptCompilationContext created per compileString call)
  Runs:    [0.9ms, 0.7ms, 0.6ms, 0.5ms, 0.5ms]
  Median:  0.57 ms
  Spread:  0.36 ms (min: 0.50 ms, max: 0.86 ms)
  Mean:    0.64 ms (stddev: 0.14 ms)

Running benchmark: Pipeline compilation (pipeline)...
  File:    tests/fixtures/benchmarks/pipeline.fun
  Context: included (TypeScriptCompilationContext created per compileString call)
  Runs:    [1072.8ms, 1084.6ms, 1092.4ms, 1201.9ms, 1011.1ms]
  Median:  1084.58 ms
  Spread:  190.80 ms (min: 1011.13 ms, max: 1201.93 ms)
  Mean:    1092.57 ms (stddev: 61.72 ms)

===============================================================
Benchmark complete.
```

## Tooling and compilation benchmarks

Run the tooling and compiler benchmark suite to measure single-component `.funx` compilation, multi-file compilation with real import resolution, and LSP diagnostic response latency:

```bash
npm run build
node scripts/benchmark-tooling.mjs
```

Pass `--lsp-only` to run the single-file diagnostics workloads or `--lsp-project-only` to run the multi-file diagnostics workloads. Use `--json` for machine-readable output and `--iterations <n>` and `--warmup <n>` to customize sampling.

### Measured workloads

1. **`.funx` JSX Component Compilation (`funx-compile`)**:
   - **Entry point**: `compileString(source, "widget.funx", { sourcemap: true })`
   - **Fixture**: `tests/fixtures/benchmarks/widget.funx`
   - **Behavior**: Measures full tokenization, AST construction, TSX emission (`targetExtension: .tsx`), and source map generation for a typed JSX component with props and children.

2. **Multi-File Project Import Resolution (`multi-file-project`)**:
   - **Entry point**: `typeCheckFiles([math.fun, app.fun], { compilerOptions })`
   - **Fixture**: `tests/fixtures/benchmarks/project/{math.fun,app.fun}`
   - **Behavior**: Measures multi-module compilation and real cross-module import resolution via TypeScript compiler host (`app.fun` imports `CalculationConfig` and `compute` from `./math.js`).

3. **LSP Semantic Diagnostics (`lsp-diagnostic-open`, `lsp-diagnostic-edit`)**
   - Each benchmark run measures one first open, then changes a typed function call to introduce and clear a TypeScript error in `tests/fixtures/benchmarks/lsp-diagnostics.fun`.
   - End-to-end latency includes the editor's 250 ms debounce. The timing breakdown reports worker elapsed time, snapshot creation or update, and native checker processing time. These intervals overlap. Other native processes used for compilation or inference are outside the checker API totals.
   - `--json` reports whether each sample reused a snapshot, plus per-sample totals and recent requests from TypeScript's `getTimingInfo`. The cumulative round-trip total can exceed wall-clock time when requests overlap during native callbacks. Profiling is enabled by the benchmark and disabled for normal editor sessions.

4. **Multi-File LSP Semantic Diagnostics (`lsp-project-leaf`, `lsp-project-shared`)**
   - Opens one shared math module and eight consumers derived from `project/app.fun` in an isolated temporary project. A leaf edit changes one consumer's argument. A shared edit changes the schema consumed by all eight files. Each sample verifies the latest semantic diagnostics for all nine open files, including clearing the errors when the edit is reverted.
   - Worker stages measure document validation, source preparation, and checking. Source preparation includes dependency fingerprinting and lowering or inference on compilation misses. Checking includes native snapshot setup and FunkScript diagnostic rules. The JSON report includes compilation counts, snapshot reuse, and time spent collecting imported schema facts, inferring pipeline companions, and resolving optional arguments.

### Repeatable baseline capture & environment context

Benchmark metrics are heavily influenced by the execution environment (Node.js runtime, V8 JIT tiering, CPU architectures, thermal limits, and concurrent OS activity). Baselines represent reference captures on a specific host environment rather than absolute hardware-independent limits.

Captured reference baseline on Linux x64 (Node v20.20.2, AMD Ryzen AI 7 350, 16 cores):

| Workload             | Warmup | Samples | Min (ms) | Median (ms) | Mean (ms) | p95 (ms) | Max (ms) | StdDev (ms) |
| :------------------- | :----- | :------ | :------- | :---------- | :-------- | :------- | :------- | :---------- |
| `funx-compile`       | 5      | 20      | 0.315    | 0.637       | 0.827     | 3.571    | 3.571    | 0.674       |
| `multi-file-project` | 2      | 5       | 557.999  | 625.592     | 617.222   | 679.558  | 679.558  | 46.332      |

TypeScript `7.1.0-beta` diagnostics before and after snapshot reuse on Linux x64 with Node v26.13.1 and AMD Ryzen AI 7 350. Each edit row reports medians from 10 edits after 3 warmups. Each first-open row is a single sample.

| Workload                   | End-to-end (ms) | Worker (ms) | Snapshot (ms) | Native processing (ms) |
| :------------------------- | --------------: | ----------: | ------------: | ---------------------: |
| First open before reuse    |            4933 |        4448 |           910 |                   1044 |
| First open with tracking   |            4580 |        4136 |          1256 |                   1994 |
| Warm edit before reuse     |            2451 |        2199 |           755 |                    824 |
| Warm edit reusing snapshot |            1704 |        1453 |             2 |                      8 |

All 10 measured edits reused the snapshot. The checker rebuilds when generated roots or compiler options change, or when it detects a change to disk paths consulted during checking or resolution.

```bash
node scripts/benchmark-tooling.mjs --lsp-only --warmup 3 --iterations 10 --json
```

Stage timings on the same host and TypeScript version. Each row reports the median of four warm edits after two warmup edits. The multi-file workloads used nine open files.

| Warm edit         | End-to-end (ms) | Validation (ms) | Dependencies (ms) | Compilation (ms) | Checking (ms) | Files compiled |
| :---------------- | --------------: | --------------: | ----------------: | ---------------: | ------------: | -------------: |
| Single file       |             607 |             0.6 |                46 |              289 |            23 |              1 |
| One consumer      |             364 |             1.1 |                47 |               38 |            23 |              1 |
| Shared dependency |             619 |             0.7 |                54 |              291 |            25 |              9 |

Both multi-file runs produced and cleared the expected errors in all affected files. Every measured edit reused the diagnostic snapshot. The leaf and shared edits took 364 ms and 619 ms at the median.

```bash
node scripts/benchmark-tooling.mjs --lsp-project-only --warmup 2 --iterations 4 --json
```

Compiler pass medians from four measured edits after two warmups in the nine-file project. Each column has its own median.

| Warm edit         | Compilation (ms) | Imported schema facts (ms) | Pipeline inference (ms) | Optional arguments (ms) |
| :---------------- | ---------------: | -------------------------: | ----------------------: | ----------------------: |
| One consumer      |               38 |                         13 |                      11 |                      13 |
| Shared dependency |              291 |                        103 |                      96 |                      91 |

Optional-argument resolution accounted for about a third of compilation time on shared edits. This pass includes preparing auxiliary sources, emitting marked calls, and running the native TypeScript probe.

### Interactive LSP request latency

To measure hover, completion, and signature-help handler latency on a real consumer route, use:

```bash
BENCHMARK_REVISION=7f3eff9 node scripts/benchmark-lsp-interactive.mjs \
  --project ../country-rank2 \
  --warmup 5 \
  --iterations 30 \
  --overlap-iterations 30
```

The runner opens the selected file in memory, waits for initial diagnostics, then reports first-request time and warmed distributions while idle and during a diagnostic check. It does not edit the consumer project. These are in-process language-server handler timings; they exclude JSON-RPC transport and editor rendering. Run the same command at both revisions on the same host for a before/after comparison.

The runner rejects unknown, duplicate, or incomplete options and invalid iteration counts. Initial diagnostics and each handler request have a two-minute timeout; collecting overlap samples is bounded to ten minutes. A timeout fails the run rather than emitting partial timing data. Server cleanup runs on initialization and measurement failures as well as successful runs.

The editor shares one optional-argument probe across every file that recompiles in a pass. A stable synthetic root in the source directory keeps the native file set stable, so only the root contents change between files. Auxiliary sources are limited to the reachable import graph. Probes load DOM declarations and the project's `@types/node` only when the generated source needs them, so browser-only and Node-only probes do not pay for each other's ambient types. The editor session still provides disk invalidation and keeps the probe in a separate native project from final diagnostics. The same workload measured the following medians.

| Warm edit         | Optional arguments baseline (ms) | Optional arguments current (ms) | End-to-end baseline (ms) | End-to-end current (ms) |
| :---------------- | -------------------------------: | ------------------------------: | -----------------------: | ----------------------: |
| One consumer      |                              716 |                              13 |                     1478 |                     364 |
| Shared dependency |                             5806 |                              91 |                     9772 |                     619 |

The baseline column predates the probe-option and shared-project changes. The current column also includes reachable-only auxiliary sources, conditional DOM/Node ambient types, and the shared probe project.

#### Country Rank project check

Three temporary compiler builds compared isolated, retained, and shared optional-argument probes using Country Rank's dogfood checkout at `656a4cf`. The source-only project copy used its package dependencies and `tsconfig.json` and opened `app/lib/utils.fun`, `app/countries/country.fun`, and `app/countries/fixtures.fun`. The data file contains 249 countries. Each row is the median of three measured edits after one warmup; the shared-probe build used five measured edits.

| Unsaved edit              | Isolated end-to-end (ms) | Retained end-to-end (ms) | Shared-probe end-to-end (ms) | Isolated optional probe (ms) | Retained optional probe (ms) | Shared-probe optional probe (ms) |
| :------------------------ | -----------------------: | -----------------------: | ---------------------------: | ---------------------------: | ---------------------------: | -------------------------------: |
| Utility return annotation |                     1976 |                     1166 |                          794 |                          789 |                           20 |                               13 |
| Shared country name type  |                     3043 |                     3032 |                         1802 |                         1937 |                         1917 |                              975 |

All builds published identical error sets. The utility edit produced one error. Changing `Country.name` from `String` to `Number` produced 249 errors in the data file. Reverting each edit cleared its errors. The shared-probe build still spends 975 ms in the native probe on the shared edit because the changed data file itself contains 249 country rows; the other open files reuse the probe project.

### Run-to-run variation and practical investigation thresholds

When evaluating performance changes against the baseline:

- **Expected run-to-run variation**: Normal desktop and CI execution exhibits 5% to 15% variation in median timing between subsequent runs due to V8 garbage collection cycles, dynamic CPU throttling, and operating system scheduling.
- **Do not treat noise as regression**: A single outlier sample (visible in max or p95) or a single run's minor fluctuation does not constitute a regression. Never fail builds or assert hard millisecond gates on individual runs.
- **Evaluation protocol**:
  1. Always run `npm run build` prior to running benchmarks so compiled artifacts in `dist/` are up to date.
  2. Execute at least two consecutive runs to observe the warm median distribution.
  3. Compare the **median (`p50`)** latency rather than the maximum or single-sample timings.
- **Practical investigation threshold**:
  - **Sustained shift > 25%**: A regression is confirmed when median latency increases by more than **25%** across multiple repeated benchmark executions (or a sustained >3 standard deviation shift), indicating unexpected overhead in lexing, parsing, emitter allocation, or type-checking resolution.
  - **Shifts < 20%**: Shifts under 20% are within standard multi-tasking OS noise and should be retested before treating as an anomaly.

## Unified compiler and LSP performance benchmarks

Run the unified benchmark suite covering single files (cold and warm), pipeline analysis with TypeScript context reuse, `.funx` JSX components, multi-file projects, and LSP operations:

```bash
npm run build
npm run benchmark
# or run with regression assertion verification
node scripts/benchmark.mjs --assert
```

Or execute the Vitest benchmark test gate:

```bash
npx vitest run tests/benchmark.test.ts --reporter=dot
```

The benchmark test runs all workloads, prints recorded timings, and verifies assertions against established baseline regression thresholds.
