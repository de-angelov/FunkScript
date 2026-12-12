#!/usr/bin/env node

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { performance } from "node:perf_hooks";
import os from "node:os";
import { lsp } from "../dist/index.js";

const args = process.argv.slice(2);
const value = (name, fallback) => {
  const index = args.indexOf(name);
  return index < 0 ? fallback : args[index + 1];
};
const project = resolve(value("--project", ""));
const file = value("--file", "app/routes/home/home.funx");
const warmupCount = Number(value("--warmup", "5"));
const sampleCount = Number(value("--iterations", "30"));
const overlapCount = Number(value("--overlap-iterations", "10"));
const filePath = resolve(project, file);
const fileUri = pathToFileURL(filePath).href;

if (!args.includes("--project")) {
  throw new Error(
    "Pass --project <country-rank2-path> (and optionally --file <relative-path>).",
  );
}
if (
  !Number.isInteger(warmupCount) ||
  !Number.isInteger(sampleCount) ||
  !Number.isInteger(overlapCount) ||
  warmupCount < 0 ||
  sampleCount < 1 ||
  overlapCount < 1
) {
  throw new Error("Warmup and iteration counts must be positive integers.");
}

function positionAt(text, offset) {
  const before = text.slice(0, offset);
  const lines = before.split("\n");
  return { line: lines.length - 1, character: lines.at(-1).length };
}

function percentile(samples, fraction) {
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[
    Math.min(Math.ceil(sorted.length * fraction) - 1, sorted.length - 1)
  ];
}

function summarize(samples) {
  return {
    count: samples.length,
    minMs: Math.min(...samples),
    medianMs: percentile(samples, 0.5),
    p95Ms: percentile(samples, 0.95),
    maxMs: Math.max(...samples),
  };
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForDiagnosticStart(server) {
  // The server exposes no public "worker started" event. Read this internal
  // state only in this benchmark so overlap samples are truly taken in-flight.
  for (let i = 0; i < 10_000; i++) {
    if (server.diagnosticBusy) return true;
    await delay(1);
  }
  return false;
}

async function main() {
  const source = await readFile(filePath, "utf8");
  const hoverOffset = source.indexOf("displayedCountries = useMemo");
  const completionOffset =
    source.indexOf("countries={displayedCountries}") +
    "countries={displayed".length;
  const signatureOffset = source.indexOf("useMemo(") + "useMemo(".length;
  if (
    [hoverOffset, completionOffset, signatureOffset].some(
      (offset) => offset < 0,
    )
  ) {
    throw new Error(
      `Benchmark cursor markers were not found in ${file}; update this script for the current fixture.`,
    );
  }

  const positions = {
    hover: positionAt(source, hoverOffset + "displayedCountries".length / 2),
    completion: positionAt(source, completionOffset),
    signatureHelp: positionAt(source, signatureOffset),
  };
  const server = new lsp.FunkScriptLspServer({ profileDiagnostics: true });
  const diagnosticTimings = [];
  server.on("diagnosticTiming", (timing) => diagnosticTimings.push(timing));

  // TypeScript's native API uses process.cwd() for its initial host context.
  // Change it before the first editor request, while leaving the consumer files
  // untouched.
  process.chdir(project);
  server.onInitializeHandler({
    rootUri: pathToFileURL(project).href,
    capabilities: {},
  });

  let version = 0;
  const textByUri = new Map([[fileUri, source]]);

  const initialCheck = new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error("Timed out waiting for initial diagnostics")),
      120_000,
    );
    server.once("diagnosticTiming", (timing) => {
      clearTimeout(timeout);
      resolve(timing);
    });
  });
  server.onDidOpenHandler({
    textDocument: {
      uri: fileUri,
      languageId: "funkscript",
      version: ++version,
      text: source,
    },
  });
  await initialCheck;

  const requests = {
    hover: () =>
      server.onHoverHandler({
        textDocument: { uri: fileUri },
        position: positions.hover,
      }),
    completion: () =>
      server.onCompletionHandler({
        textDocument: { uri: fileUri },
        position: positions.completion,
      }),
    signatureHelp: () =>
      server.onSignatureHelpHandler({
        textDocument: { uri: fileUri },
        position: positions.signatureHelp,
      }),
  };
  const results = { idle: {}, duringDiagnostics: {} };

  try {
    for (const [name, request] of Object.entries(requests)) {
      const firstStart = performance.now();
      const firstResult = await request();
      const firstRequestMs = performance.now() - firstStart;
      if (
        firstResult == null ||
        (name === "completion" && !firstResult.length)
      ) {
        throw new Error(
          `The ${name} request returned no result at its cursor.`,
        );
      }
      for (let i = 0; i < warmupCount; i++) await request();
      const samples = [];
      for (let i = 0; i < sampleCount; i++) {
        const start = performance.now();
        const result = await request();
        samples.push(performance.now() - start);
        if (result == null || (name === "completion" && !result.length)) {
          throw new Error(
            `The ${name} request returned no result at its cursor.`,
          );
        }
      }
      results.idle[name] = { firstRequestMs, ...summarize(samples) };
    }

    const overlapSamples = Object.fromEntries(
      Object.keys(requests).map((name) => [name, []]),
    );
    let checksStarted = 0;
    while (
      Object.values(overlapSamples).some(
        (samples) => samples.length < overlapCount,
      )
    ) {
      if (!server.diagnosticBusy) {
        const text = textByUri.get(fileUri);
        server.onDidChangeHandler({
          textDocument: { uri: fileUri, version: ++version },
          contentChanges: [{ text }],
        });
        if (!(await waitForDiagnosticStart(server))) continue;
        checksStarted++;
      }
      for (const [name, request] of Object.entries(requests)) {
        if (!server.diagnosticBusy) break;
        const samples = overlapSamples[name];
        if (samples.length >= overlapCount) continue;
        const start = performance.now();
        await request();
        samples.push(performance.now() - start);
      }
    }
    results.duringDiagnostics = Object.fromEntries(
      Object.entries(overlapSamples).map(([name, samples]) => [
        name,
        summarize(samples),
      ]),
    );

    const report = {
      revision: process.env.BENCHMARK_REVISION ?? "unknown",
      project: project,
      file: file,
      openDocuments: 1,
      warmupCount,
      idleIterations: sampleCount,
      overlapIterationsPerRequest: overlapCount,
      diagnosticChecksDuringSampling: checksStarted,
      lastDiagnosticWorkerMs: diagnosticTimings.at(-1)?.workerMs,
      environment: {
        node: process.version,
        platform: process.platform,
        architecture: process.arch,
        cpu: os.cpus()[0]?.model,
      },
      positions,
      results,
    };
    console.log(JSON.stringify(report, null, 2));
  } finally {
    server.dispose();
  }
}

await main();
