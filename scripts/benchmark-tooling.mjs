#!/usr/bin/env node

/**
 * FunkScript Tooling & Compilation Benchmark Runner
 *
 * Measures:
 * 1. .funx JSX component compilation (compileString)
 * 2. Multi-file project compilation and real import resolution (typeCheckFiles)
 * 3. LSP semantic diagnostics on first open and subsequent edits
 *
 * Usage:
 *   node scripts/benchmark-tooling.mjs [--lsp-only|--lsp-project-only] [--iterations <n>] [--warmup <n>] [--json]
 */

import { once } from "node:events";
import { mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import os from "node:os";
import { pathToFileURL } from "node:url";
import { performance } from "node:perf_hooks";
import { Effect } from "effect";
import { compileString, typeCheckFiles, lsp } from "../dist/index.js";

const { FunkScriptLspServer } = lsp;

// CLI parameter parsing
const args = process.argv.slice(2);
const isJson = args.includes("--json");
const lspOnly = args.includes("--lsp-only");
const lspProjectOnly = args.includes("--lsp-project-only");
const customIterationsIdx = args.indexOf("--iterations");
const customIterations =
  customIterationsIdx !== -1
    ? parseInt(args[customIterationsIdx + 1], 10)
    : undefined;
const customWarmupIdx = args.indexOf("--warmup");
const customWarmup =
  customWarmupIdx !== -1 ? parseInt(args[customWarmupIdx + 1], 10) : undefined;

function getEnvironmentInfo() {
  const cpus = os.cpus();
  return {
    nodeVersion: process.version,
    v8Version: process.versions.v8,
    platform: process.platform,
    osType: os.type(),
    osRelease: os.release(),
    architecture: process.arch,
    cpuModel: cpus[0]?.model ?? "Unknown CPU",
    cpuCores: cpus.length,
    totalMemoryGb: (os.totalmem() / 1024 ** 3).toFixed(1),
    timestamp: new Date().toISOString(),
  };
}

function calculateDistribution(samples) {
  if (samples.length === 0) {
    return { count: 0, min: 0, max: 0, mean: 0, median: 0, p95: 0, stddev: 0 };
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const n = sorted.length;
  const min = sorted[0];
  const max = sorted[n - 1];
  const sum = sorted.reduce((acc, val) => acc + val, 0);
  const mean = sum / n;
  const median =
    n % 2 === 0
      ? (sorted[n / 2 - 1] + sorted[n / 2]) / 2
      : sorted[Math.floor(n / 2)];
  const p95Index = Math.min(Math.floor(n * 0.95), n - 1);
  const p95 = sorted[p95Index];
  const variance =
    sorted.reduce((acc, val) => acc + Math.pow(val - mean, 2), 0) / n;
  const stddev = Math.sqrt(variance);

  return {
    count: n,
    min,
    max,
    mean,
    median,
    p95,
    stddev,
  };
}

async function benchmarkFunxCompile(rootDir, warmupCount, sampleCount) {
  const fixturePath = resolve(rootDir, "tests/fixtures/benchmarks/widget.funx");
  const source = await readFile(fixturePath, "utf-8");
  const options = { sourcemap: true };

  // Warmup iterations outside the measurement
  for (let i = 0; i < warmupCount; i++) {
    const res = await Effect.runPromise(
      compileString(source, "tests/fixtures/benchmarks/widget.funx", options),
    );
    if (res.targetExtension !== ".tsx") {
      throw new Error(
        `Unexpected targetExtension in warmup: ${res.targetExtension}`,
      );
    }
  }

  // Measured iterations
  const samples = [];
  for (let i = 0; i < sampleCount; i++) {
    const t0 = performance.now();
    const res = await Effect.runPromise(
      compileString(source, "tests/fixtures/benchmarks/widget.funx", options),
    );
    const t1 = performance.now();

    if (res.targetExtension !== ".tsx") {
      throw new Error(
        `Expected .tsx targetExtension, got ${res.targetExtension}`,
      );
    }
    if (!res.typescript.includes("export const Button")) {
      throw new Error("Missing expected emitted TSX output");
    }
    samples.push(t1 - t0);
  }

  return {
    label: "funx-compile",
    title: ".funx JSX Component Compilation",
    description:
      "Compiles a .funx component AST to TSX and generates source map",
    entryPoint: "compileString(source, 'widget.funx', { sourcemap: true })",
    fixture: "tests/fixtures/benchmarks/widget.funx",
    fixtureBytes: Buffer.byteLength(source, "utf-8"),
    warmupCount,
    sampleCount,
    stats: calculateDistribution(samples),
  };
}

async function benchmarkMultiFileProject(rootDir, warmupCount, sampleCount) {
  const projDir = resolve(rootDir, "tests/fixtures/benchmarks/project");
  const mathFile = join(projDir, "math.fun");
  const appFile = join(projDir, "app.fun");
  const files = [mathFile, appFile];
  const options = {
    compilerOptions: {
      rootDir: projDir,
      types: [],
    },
  };

  const mathSource = await readFile(mathFile, "utf-8");
  const appSource = await readFile(appFile, "utf-8");
  const totalBytes =
    Buffer.byteLength(mathSource, "utf-8") +
    Buffer.byteLength(appSource, "utf-8");

  // Warmup iterations outside the measurement
  for (let i = 0; i < warmupCount; i++) {
    const res = await Effect.runPromise(typeCheckFiles(files, options));
    if (!res.success) {
      throw new Error(
        `Multi-file check failed in warmup: ${JSON.stringify(res.diagnostics)}`,
      );
    }
  }

  // Measured iterations
  const samples = [];
  for (let i = 0; i < sampleCount; i++) {
    const t0 = performance.now();
    const res = await Effect.runPromise(typeCheckFiles(files, options));
    const t1 = performance.now();

    if (!res.success) {
      throw new Error(
        `Multi-file check failed: ${JSON.stringify(res.diagnostics)}`,
      );
    }
    if (res.diagnostics.length !== 0) {
      throw new Error(`Expected 0 diagnostics, got ${res.diagnostics.length}`);
    }
    samples.push(t1 - t0);
  }

  return {
    label: "multi-file-project",
    title: "Multi-File Project Import Resolution & Typecheck",
    description:
      "Compiles multiple modules and resolves real import across module boundary via TypeScript host",
    entryPoint: "typeCheckFiles([math.fun, app.fun], { compilerOptions })",
    fixture: "tests/fixtures/benchmarks/project/{math.fun,app.fun}",
    fixtureBytes: totalBytes,
    warmupCount,
    sampleCount,
    stats: calculateDistribution(samples),
  };
}

async function measureLspDiagnostics(server, notify, verify, timeout = 30_000) {
  const response = once(server, "diagnosticTiming", {
    signal: AbortSignal.timeout(timeout),
  });
  const start = performance.now();
  notify();
  const [timing, diagnostics] = await response;
  const elapsedMs = performance.now() - start;
  const [check] = timing.checks;
  if (
    timing.checks.length !== 1 ||
    !check?.native.enabled ||
    !check.native.totals.requestCount
  ) {
    throw new Error("Expected timing for one native diagnostics project");
  }
  verify(diagnostics);
  return {
    elapsedMs,
    workerMs: timing.workerMs,
    validationMs: timing.validationMs,
    ...check,
  };
}

function summarizeLspDiagnostics(workload, warmupCount, samples) {
  return {
    description:
      "Measures editor notification through final semantic diagnostics, including debounce and profiling overhead",
    ...workload,
    warmupCount,
    sampleCount: samples.length,
    stats: calculateDistribution(samples.map((sample) => sample.elapsedMs)),
    timings: samples,
  };
}

async function benchmarkLspDiagnostics(rootDir, warmupCount, sampleCount) {
  const fixture = "tests/fixtures/benchmarks/lsp-diagnostics.fun";
  const fixturePath = resolve(rootDir, fixture);
  const fixtureSource = await readFile(fixturePath, "utf-8");
  const source = fixtureSource.replace(
    "let legacy = true",
    "export accept = (value: Number) => value",
  );
  const docUri = pathToFileURL(fixturePath).href;
  const server = new FunkScriptLspServer({ profileDiagnostics: true });

  function measure(version) {
    const invalid = version % 2 === 1;
    const text = `${source}\nexport result = accept(${invalid ? '"bad"' : "1"})\n`;
    const textDocument = { uri: docUri, version };
    return measureLspDiagnostics(
      server,
      () => {
        if (version === 1) {
          server.onDidOpenHandler({
            textDocument: { ...textDocument, languageId: "funkscript", text },
          });
        } else {
          server.onDidChangeHandler({
            textDocument,
            contentChanges: [{ text }],
          });
        }
      },
      (diagnostics) => {
        const result = diagnostics.find((item) => item.uri === docUri);
        const hasError = result?.diagnostics.some(
          (item) => item.code === "TS2345",
        );
        if (result?.version !== version || hasError !== invalid) {
          throw new Error(
            `Missing expected semantic diagnostics for document version ${version}`,
          );
        }
      },
    );
  }

  function summarize(operation, warmups, samples) {
    const isOpen = operation === "open";
    return summarizeLspDiagnostics(
      {
        label: `lsp-diagnostic-${operation}`,
        title: `LSP Semantic Diagnostics on ${isOpen ? "First Open" : "Edit"}`,
        entryPoint: `server.${isOpen ? "onDidOpenHandler" : "onDidChangeHandler"} -> diagnosticTiming`,
        fixture,
        fixtureBytes: Buffer.byteLength(fixtureSource, "utf-8"),
      },
      warmups,
      samples,
    );
  }

  try {
    const opened = await measure(1);
    let version = 2;
    for (let i = 0; i < warmupCount; i++) await measure(version++);
    const edits = [];
    for (let i = 0; i < sampleCount; i++) edits.push(await measure(version++));
    return [
      summarize("open", 0, [opened]),
      summarize("edit", warmupCount, edits),
    ];
  } finally {
    server.dispose();
  }
}

async function benchmarkLspProject(rootDir, warmupCount, sampleCount) {
  const fixture = "tests/fixtures/benchmarks/project";
  const fixturePath = resolve(rootDir, fixture);
  const [mathSource, appSource] = await Promise.all([
    readFile(join(fixturePath, "math.fun"), "utf-8"),
    readFile(join(fixturePath, "app.fun"), "utf-8"),
  ]);
  // Keep the shared module valid for either schema while its consumers keep
  // supplying numbers. Only the diagnostics in the consumers should change.
  const math = mathSource.replace("config.multiplier * input", "input");
  const changedMath = math.replace("multiplier: Number", "multiplier: String");
  const changedApp = appSource.replace("multiplier: 5", 'multiplier: "bad"');
  if (math === mathSource || changedMath === math || changedApp === appSource) {
    throw new Error(
      "The multi-file LSP benchmark edits no longer match their fixtures",
    );
  }

  const workspace = await mkdtemp(
    join(os.tmpdir(), "funkscript-lsp-benchmark-"),
  );
  const mathUri = pathToFileURL(join(workspace, "math.fun")).href;
  const appUris = Array.from(
    { length: 8 },
    (_, index) =>
      pathToFileURL(join(workspace, `benchmark-app-${index}.fun`)).href,
  );
  const [leafUri] = appUris;
  const documents = new Map([
    [mathUri, math],
    ...appUris.map((uri) => [uri, appSource]),
  ]);
  const versions = new Map([...documents.keys()].map((uri) => [uri, 1]));
  const server = new FunkScriptLspServer({ profileDiagnostics: true });

  function check(notify, expectedErrors) {
    return measureLspDiagnostics(
      server,
      notify,
      (diagnostics) => {
        const results = new Map(diagnostics.map((item) => [item.uri, item]));
        if (results.size !== documents.size)
          throw new Error("Expected semantic diagnostics for every open file");
        for (const [uri, version] of versions) {
          const result = results.get(uri);
          const errors = result?.diagnostics.filter(
            (item) => item.severity === 1,
          );
          const expected = expectedErrors.has(uri);
          if (
            result?.version !== version ||
            (expected
              ? errors?.length !== 1 || errors[0].code !== "TS2322"
              : errors?.length !== 0)
          ) {
            throw new Error(
              `Unexpected semantic diagnostics for ${uri} at version ${version}: ${JSON.stringify(result?.diagnostics)}`,
            );
          }
        }
      },
      60_000,
    );
  }

  function edit(uri, text, expectedErrors) {
    const version = versions.get(uri) + 1;
    versions.set(uri, version);
    return check(
      () =>
        server.onDidChangeHandler({
          textDocument: { uri, version },
          contentChanges: [{ text }],
        }),
      expectedErrors,
    );
  }

  async function measureEdits(label, title, uri, good, bad, affected) {
    const samples = [];
    for (let i = 0; i < warmupCount + sampleCount; i++) {
      const invalid = i % 2 === 0;
      const sample = await edit(
        uri,
        invalid ? bad : good,
        new Set(invalid ? affected : []),
      );
      if (i >= warmupCount) samples.push(sample);
    }
    if ((warmupCount + sampleCount) % 2 === 1) await edit(uri, good, new Set());
    return summarizeLspDiagnostics(
      {
        label,
        title,
        entryPoint: "server.onDidChangeHandler -> diagnosticTiming",
        fixture: `${fixture} (${documents.size} open files)`,
        affectedFiles: affected.length,
        fixtureBytes: [...documents.values()].reduce(
          (bytes, text) => bytes + Buffer.byteLength(text, "utf-8"),
          0,
        ),
      },
      warmupCount,
      samples,
    );
  }

  try {
    await writeFile(
      join(workspace, "funkscript.config.fun"),
      "export config = {}\n",
    );
    await writeFile(join(workspace, "package.json"), '{"type":"module"}\n');
    await writeFile(
      join(workspace, "tsconfig.json"),
      '{"compilerOptions":{"rootDir":".","types":[]}}\n',
    );
    await symlink(
      join(rootDir, "node_modules"),
      join(workspace, "node_modules"),
      "junction",
    );
    await check(() => {
      for (const [uri, text] of documents) {
        server.onDidOpenHandler({
          textDocument: { uri, languageId: "funkscript", version: 1, text },
        });
      }
    }, new Set());
    return [
      await measureEdits(
        "lsp-project-leaf",
        "LSP Diagnostics on a Leaf Edit",
        leafUri,
        appSource,
        changedApp,
        [leafUri],
      ),
      await measureEdits(
        "lsp-project-shared",
        "LSP Diagnostics on a Shared Dependency Edit",
        mathUri,
        math,
        changedMath,
        appUris,
      ),
    ];
  } finally {
    server.dispose();
    await rm(workspace, { recursive: true, force: true });
  }
}

function formatTable(workloads) {
  const headers = [
    "Workload",
    "Warmup",
    "Samples",
    "Min (ms)",
    "Median (ms)",
    "Mean (ms)",
    "p95 (ms)",
    "Max (ms)",
    "StdDev (ms)",
  ];
  const rows = workloads.map((w) => [
    w.label,
    String(w.warmupCount),
    String(w.sampleCount),
    w.stats.min.toFixed(3),
    w.stats.median.toFixed(3),
    w.stats.mean.toFixed(3),
    w.stats.p95.toFixed(3),
    w.stats.max.toFixed(3),
    w.stats.stddev.toFixed(3),
  ]);

  const colWidths = headers.map((h, i) =>
    Math.max(h.length, ...rows.map((r) => r[i].length)),
  );

  const formatRow = (cols) =>
    cols.map((col, i) => col.padEnd(colWidths[i])).join("  ");

  const separator = colWidths.map((w) => "-".repeat(w)).join("  ");

  return [formatRow(headers), separator, ...rows.map(formatRow)].join("\n");
}

async function main() {
  const rootDir = resolve(import.meta.dirname, "..");
  const env = getEnvironmentInfo();

  // Workload parameters (balanced for precision and fast execution)
  const funxWarmup = customWarmup ?? 5;
  const funxSamples = customIterations ?? 20;

  const multiWarmup = customWarmup ?? 2;
  const multiSamples = customIterations ?? 5;

  const lspWarmup = customWarmup ?? 5;
  const lspSamples = customIterations ?? 20;

  const results = [];

  if (!lspOnly && !lspProjectOnly) {
    results.push(await benchmarkFunxCompile(rootDir, funxWarmup, funxSamples));
    results.push(
      await benchmarkMultiFileProject(rootDir, multiWarmup, multiSamples),
    );
  }
  results.push(
    ...(lspProjectOnly
      ? await benchmarkLspProject(
          rootDir,
          customWarmup ?? 2,
          customIterations ?? 4,
        )
      : await benchmarkLspDiagnostics(rootDir, lspWarmup, lspSamples)),
  );

  if (isJson) {
    console.log(
      JSON.stringify({ environment: env, workloads: results }, null, 2),
    );
    return;
  }

  console.log(
    "================================================================================",
  );
  console.log(
    "                FunkScript Tooling & Compilation Benchmarks                      ",
  );
  console.log(
    "================================================================================",
  );
  console.log(
    `Environment : Node ${env.nodeVersion} (V8 ${env.v8Version}) on ${env.platform} (${env.architecture})`,
  );
  console.log(`Host CPU    : ${env.cpuModel} (${env.cpuCores} logical cores)`);
  console.log(`Memory      : ${env.totalMemoryGb} GB total`);
  console.log(`Timestamp   : ${env.timestamp}`);
  console.log(
    "--------------------------------------------------------------------------------\n",
  );

  for (const w of results) {
    console.log(`● Workload: ${w.title} [${w.label}]`);
    console.log(`  Description : ${w.description}`);
    console.log(`  Entry Point : ${w.entryPoint}`);
    console.log(`  Fixture     : ${w.fixture} (${w.fixtureBytes} bytes)`);
    console.log(
      `  Samples     : ${w.sampleCount} measured iterations (${w.warmupCount} warmups)`,
    );
    console.log(
      `  Median      : ${w.stats.median.toFixed(3)} ms (p95: ${w.stats.p95.toFixed(3)} ms, spread: ${(w.stats.max - w.stats.min).toFixed(3)} ms)`,
    );
    if (w.timings?.length) {
      const median = (getSample) =>
        calculateDistribution(w.timings.map(getSample)).median.toFixed(1);
      console.log(
        `  Breakdown  : worker ${median((sample) => sample.workerMs)} ms, snapshot ${median((sample) => sample.snapshotMs)} ms, native processing ${median((sample) => sample.native.totals.serverTimeMs)} ms`,
      );
      console.log(
        `  Worker stages: validation ${median((sample) => sample.validationMs)} ms, source preparation ${median((sample) => sample.preparationMs)} ms (dependency scan ${median((sample) => sample.dependencyMs)} ms, compilation ${median((sample) => sample.compileMs)} ms), checking ${median((sample) => sample.checkMs)} ms`,
      );
      console.log(
        `  Compiler passes: imported schema facts ${median((sample) => sample.schemaFactsMs)} ms, pipeline inference ${median((sample) => sample.pipelineInferenceMs)} ms, optional arguments ${median((sample) => sample.optionalArgumentsMs)} ms`,
      );
      console.log(
        `  Source files: ${median((sample) => sample.compiledFiles)} compiled, ${median((sample) => sample.reusedCompilations)} reused`,
      );
    }
    console.log("");
  }

  console.log(
    "--------------------------------------------------------------------------------",
  );
  console.log(
    "                             Benchmark Summary Table                            ",
  );
  console.log(
    "--------------------------------------------------------------------------------",
  );
  console.log(formatTable(results));
  console.log(
    "--------------------------------------------------------------------------------",
  );
  console.log("Baseline investigation guidance:");
  console.log(
    "- Run-to-run variation is typically 5-15% on multi-tasking desktop/CI environments.",
  );
  console.log(
    "- A single outlier iteration does not indicate a regression; evaluate median shifts.",
  );
  console.log(
    "- Investigation threshold: sustained >25% median latency increase across repeated runs.",
  );
  console.log(
    "================================================================================\n",
  );
}

main().catch((err) => {
  console.error("Benchmark failed with error:", err);
  process.exit(1);
});
