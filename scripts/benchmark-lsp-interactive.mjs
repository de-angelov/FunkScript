#!/usr/bin/env node

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { performance } from "node:perf_hooks";
import os from "node:os";
import { lsp } from "../dist/index.js";

const INITIAL_DIAGNOSTIC_TIMEOUT_MS = 120_000;
const REQUEST_TIMEOUT_MS = 120_000;
const OVERLAP_TIMEOUT_MS = 10 * 60_000;

function parseArguments(args) {
  const options = new Map([
    ["--project", undefined],
    ["--file", "app/routes/home/home.funx"],
    ["--warmup", "5"],
    ["--iterations", "30"],
    ["--overlap-iterations", "10"],
  ]);
  const seen = new Set();
  for (let i = 0; i < args.length; i++) {
    const option = args[i];
    if (!options.has(option)) {
      throw new Error(`Unknown option: ${option}`);
    }
    if (seen.has(option)) {
      throw new Error(`Option ${option} may only be specified once.`);
    }
    const value = args[++i];
    if (value === undefined || value.startsWith("--")) {
      throw new Error(`Expected a value after ${option}.`);
    }
    options.set(option, value);
    seen.add(option);
  }

  const projectValue = options.get("--project");
  if (typeof projectValue !== "string" || projectValue.length === 0) {
    throw new Error(
      "Pass --project <country-rank2-path> (and optionally --file <relative-path>).",
    );
  }

  const count = (option, minimum) => {
    const value = options.get(option);
    if (!/^\d+$/.test(value)) {
      throw new Error(`${option} must be an integer of at least ${minimum}.`);
    }
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed < minimum) {
      throw new Error(`${option} must be an integer of at least ${minimum}.`);
    }
    return parsed;
  };

  const file = options.get("--file");
  if (file.length === 0) {
    throw new Error("--file must not be empty.");
  }
  return {
    project: resolve(projectValue),
    file,
    warmupCount: count("--warmup", 0),
    sampleCount: count("--iterations", 1),
    overlapCount: count("--overlap-iterations", 1),
  };
}

const { project, file, warmupCount, sampleCount, overlapCount } =
  parseArguments(process.argv.slice(2));
const filePath = resolve(project, file);
const fileUri = pathToFileURL(filePath).href;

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

function withTimeout(promise, timeoutMs, message) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(message)), timeoutMs);
    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timeout);
        resolve(value);
      },
      (error) => {
        clearTimeout(timeout);
        reject(error);
      },
    );
  });
}

async function waitForDiagnosticStart(server, timeoutMs = 10_000) {
  // The server exposes no public "worker started" event. Read this internal
  // state only in this benchmark so overlap samples are truly taken in-flight.
  const deadline = performance.now() + timeoutMs;
  for (let i = 0; i < 10_000 && performance.now() < deadline; i++) {
    if (server.diagnosticBusy) return true;
    await delay(1);
  }
  return false;
}

function waitForDiagnosticTiming(server) {
  let listener;
  const promise = new Promise((resolve) => {
    listener = (timing) => resolve(timing);
    server.once("diagnosticTiming", listener);
  });
  return {
    promise,
    cancel: () => server.removeListener("diagnosticTiming", listener),
  };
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
  const server = new lsp.FunkScriptLspServer({
    profileDiagnostics: true,
    profileSignatureHelp: true,
  });
  const diagnosticTimings = [];
  const signatureHelpTimings = [];
  server.on("diagnosticTiming", (timing) => diagnosticTimings.push(timing));
  server.on("signatureHelpTiming", (timing) =>
    signatureHelpTimings.push(timing),
  );

  try {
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
    const initialCheck = waitForDiagnosticTiming(server);
    try {
      server.onDidOpenHandler({
        textDocument: {
          uri: fileUri,
          languageId: "funkscript",
          version: ++version,
          text: source,
        },
      });
      await withTimeout(
        initialCheck.promise,
        INITIAL_DIAGNOSTIC_TIMEOUT_MS,
        "Timed out waiting for initial diagnostics",
      );
    } finally {
      initialCheck.cancel();
    }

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
    const requestWithTimeout = (name, request) =>
      withTimeout(
        request(),
        REQUEST_TIMEOUT_MS,
        `Timed out waiting for the ${name} request`,
      );
    const results = { idle: {}, duringDiagnostics: {} };

    for (const [name, request] of Object.entries(requests)) {
      const firstStart = performance.now();
      const firstResult = await requestWithTimeout(name, request);
      const firstRequestMs = performance.now() - firstStart;
      if (
        firstResult == null ||
        (name === "completion" && !firstResult.length)
      ) {
        throw new Error(
          `The ${name} request returned no result at its cursor.`,
        );
      }
      for (let i = 0; i < warmupCount; i++) {
        await requestWithTimeout(name, request);
      }
      const samples = [];
      for (let i = 0; i < sampleCount; i++) {
        const start = performance.now();
        const result = await requestWithTimeout(name, request);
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
    const overlapDeadline = performance.now() + OVERLAP_TIMEOUT_MS;
    while (
      Object.values(overlapSamples).some(
        (samples) => samples.length < overlapCount,
      )
    ) {
      if (performance.now() >= overlapDeadline) {
        throw new Error(
          `Timed out collecting overlap samples after ${OVERLAP_TIMEOUT_MS / 1000} seconds.`,
        );
      }
      if (!server.diagnosticBusy) {
        const text = textByUri.get(fileUri);
        server.onDidChangeHandler({
          textDocument: { uri: fileUri, version: ++version },
          contentChanges: [{ text }],
        });
        const remainingMs = overlapDeadline - performance.now();
        if (
          !(await waitForDiagnosticStart(server, Math.min(10_000, remainingMs)))
        ) {
          continue;
        }
        checksStarted++;
      }
      for (const [name, request] of Object.entries(requests)) {
        if (!server.diagnosticBusy) break;
        const samples = overlapSamples[name];
        if (samples.length >= overlapCount) continue;
        const start = performance.now();
        const remainingMs = overlapDeadline - performance.now();
        if (remainingMs <= 0) {
          throw new Error(
            `Timed out collecting overlap samples after ${OVERLAP_TIMEOUT_MS / 1000} seconds.`,
          );
        }
        await withTimeout(
          request(),
          Math.min(REQUEST_TIMEOUT_MS, remainingMs),
          `Timed out waiting for the ${name} request during diagnostic overlap`,
        );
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
      signatureHelpTimings,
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
