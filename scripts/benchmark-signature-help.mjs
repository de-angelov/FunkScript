#!/usr/bin/env node

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { performance } from "node:perf_hooks";
import { findSignatureHelp } from "../dist/lsp/signature-help.js";
import { ParsedDocumentCache } from "../dist/lsp/parsed-documents.js";

function parseArguments(args) {
  const options = new Map([
    ["--project", undefined],
    ["--file", "app/components/country-ranking/country-ranking.funx"],
    ["--marker", "useMemo("],
    ["--warmup", "1"],
    ["--iterations", "5"],
    ["--force-recompile", "false"],
  ]);
  for (let index = 0; index < args.length; index++) {
    const option = args[index];
    if (!options.has(option)) throw new Error(`Unknown option: ${option}`);
    const value = args[++index];
    if (value === undefined || value.startsWith("--"))
      throw new Error(`Expected a value after ${option}`);
    options.set(option, value);
  }
  const project = resolve(options.get("--project") ?? "");
  if (!options.get("--project")) throw new Error("Pass --project <path>");
  const forceRecompile = options.get("--force-recompile");
  if (forceRecompile !== "true" && forceRecompile !== "false")
    throw new Error("--force-recompile must be true or false");
  const integer = (name, minimum) => {
    const value = options.get(name);
    if (!/^\d+$/.test(value) || Number(value) < minimum)
      throw new Error(`${name} must be an integer of at least ${minimum}`);
    return Number(value);
  };
  return {
    project,
    file: options.get("--file"),
    marker: options.get("--marker"),
    warmups: integer("--warmup", 0),
    iterations: integer("--iterations", 1),
    forceRecompile: forceRecompile === "true",
  };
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
    medianMs: percentile(samples, 0.5),
    p95Ms: percentile(samples, 0.95),
    maxMs: Math.max(...samples),
  };
}

const options = parseArguments(process.argv.slice(2));
const file = resolve(options.project, options.file);
const uri = pathToFileURL(file).href;
const source = await readFile(file, "utf8");
const markerOffset = source.indexOf(options.marker);
if (markerOffset < 0)
  throw new Error(`Cursor marker not found: ${options.marker}`);
const cursorOffset = markerOffset + options.marker.length;
const prefix = source.slice(0, cursorOffset).split("\n");
const position = {
  line: prefix.length - 1,
  character: prefix.at(-1).length,
};
process.chdir(options.project);

const cache = new ParsedDocumentCache();
let currentSource = source;
let alternateArgument = false;
let alternateRecompile = false;
const documents = () => [{ uri, text: currentSource }];
const samples = [];
const run = () =>
  findSignatureHelp(
    currentSource,
    uri,
    position,
    documents(),
    cache,
    (timing) => samples.push(timing),
  );
const editActiveArgument = () => {
  const from = alternateArgument
    ? "props.sortCountrieS"
    : "props.sortCountries";
  const to = alternateArgument ? "props.sortCountries" : "props.sortCountrieS";
  currentSource = currentSource.replace(from, to);
  alternateArgument = !alternateArgument;
};
const editOutsideActiveArgument = () => {
  currentSource = source + (alternateRecompile ? "\n  " : "\n ");
  alternateRecompile = !alternateRecompile;
};
const prepareNextRequest = options.forceRecompile
  ? editOutsideActiveArgument
  : editActiveArgument;

const firstStart = performance.now();
if (!run()) throw new Error("Signature help returned no result");
const firstRequestMs = performance.now() - firstStart;
const firstRequestTiming = samples.at(-1);
prepareNextRequest();
for (let index = 0; index < options.warmups; index++) {
  if (!run())
    throw new Error("Signature help returned no result during warmup");
  prepareNextRequest();
}
const measured = [];
const stageNames = ["importsMs", "compileMs", "typeScriptLookupMs", "totalMs"];
for (let index = 0; index < options.iterations; index++) {
  const start = performance.now();
  if (!run()) throw new Error("Signature help returned no result");
  measured.push({ elapsedMs: performance.now() - start, ...samples.at(-1) });
  prepareNextRequest();
}

console.log(
  JSON.stringify(
    {
      project: options.project,
      file: options.file,
      position,
      node: process.version,
      platform: process.platform,
      architecture: process.arch,
      cpu: (await import("node:os")).cpus()[0]?.model,
      warmups: options.warmups,
      iterations: options.iterations,
      editsWithinActiveArgument: !options.forceRecompile,
      forceRecompile: options.forceRecompile,
      firstRequestMs,
      firstRequestTiming,
      stages: Object.fromEntries(
        stageNames.map((name) => [
          name,
          summarize(measured.map((sample) => sample[name])),
        ]),
      ),
      compilerPasses: Object.fromEntries(
        ["schemaFactsMs", "pipelineInferenceMs", "optionalArgumentsMs"].map(
          (name) => [
            name,
            summarize(measured.map((sample) => sample.compilerPasses[name])),
          ],
        ),
      ),
      samples: measured,
    },
    null,
    2,
  ),
);
