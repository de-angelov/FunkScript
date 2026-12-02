import * as Effect from "effect/Effect";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import {
  auditEscapeHatches,
  auditEscapeHatchesFiles,
  auditEscapeHatchesVirtualFiles,
  formatEscapeAudit,
} from "../src/compiler/escape-audit.js";

describe("escape-audit", () => {
  it("reports zero escape hatches for clean FunkScript code and ignores comments/strings", () => {
    const source = `
schema Shape =
  | Circle(radius: Number)
  | Square(side: Number)

area = (s: Shape) => match s
  | Circle(r) => 3.14 * r * r
  | Square(side) => side * side

hasValue = (opt: Option<Number>) => match opt
  | Some(_) => true
  | None => false

// Comments with ts { fake }, js call(), | _ =>, ??? should be ignored
note = "ts { not code } js foo ??? _"
`;
    const report = auditEscapeHatches(source, "clean.fun");
    expect(report.file).toBe("clean.fun");
    expect(report.counts).toEqual({
      rawTs: 0,
      jsInterop: 0,
      wildcardMatch: 0,
      typedHole: 0,
      total: 0,
    });
    expect(report.findings).toEqual([]);
  });

  it("detects raw-ts across declarations, schema types, annotations, and expressions", () => {
    const source = `
ts { type Timestamp = number; }

export schema Settings = ts { Record<string, string> }

now = (extra: ts { number | undefined }) => ts { Date.now() }
`;
    const report = auditEscapeHatches(source, "raw-ts.fun");
    expect(report.counts).toEqual({
      rawTs: 4,
      jsInterop: 0,
      wildcardMatch: 0,
      typedHole: 0,
      total: 4,
    });
    expect(
      report.findings.map((f) => ({
        kind: f.kind,
        line: f.line,
        declaration: f.declaration,
        snippet: f.snippet,
      })),
    ).toEqual([
      {
        kind: "raw-ts",
        line: 2,
        declaration: undefined,
        snippet: "ts { type Timestamp = number; }",
      },
      {
        kind: "raw-ts",
        line: 4,
        declaration: "Settings",
        snippet: "ts { Record<string, string> }",
      },
      {
        kind: "raw-ts",
        line: 6,
        declaration: "now",
        snippet: "ts { number | undefined }",
      },
      {
        kind: "raw-ts",
        line: 6,
        declaration: "now",
        snippet: "ts { Date.now() }",
      },
    ]);
  });

  it("detects js-interop across export js, js expressions, and |> js pipelines", () => {
    const source = `
import { Effect } from "effect"

foreignCall = (name: String) =>
  => Promise.resolve(name)

export js publicGreet = (name: String) =>
  effect {
    raw <- js foreignCall(name)
    => raw
  }

runIt = () => effect { => 42 } |> js
`;
    const report = auditEscapeHatches(source, "interop.fun");
    expect(report.counts).toEqual({
      rawTs: 0,
      jsInterop: 3,
      wildcardMatch: 0,
      typedHole: 0,
      total: 3,
    });
    expect(
      report.findings.map((f) => ({
        kind: f.kind,
        line: f.line,
        declaration: f.declaration,
      })),
    ).toEqual([
      { kind: "js-interop", line: 7, declaration: "publicGreet" },
      { kind: "js-interop", line: 9, declaration: "publicGreet" },
      { kind: "js-interop", line: 13, declaration: "runIt" },
    ]);
  });

  it("detects wildcard-match arms across scrutinee, pipeline, and subjectless matches", () => {
    const source = `
classify = (n: Number) => match n
  | 0 => "zero"
  | _ => "other"

pipeClassify = (n: Number) => n |> match
  | 1 => "one"
  | _ => "many"

guardClassify = (n: Number) => match
  | n < 0 => "neg"
  | _ => "non-neg"
`;
    const report = auditEscapeHatches(source, "matches.fun");
    expect(report.counts).toEqual({
      rawTs: 0,
      jsInterop: 0,
      wildcardMatch: 3,
      typedHole: 0,
      total: 3,
    });
    expect(report.findings.map((f) => f.declaration)).toEqual([
      "classify",
      "pipeClassify",
      "guardClassify",
    ]);
    expect(report.findings.every((f) => f.snippet.includes("_ =>"))).toBe(true);
  });

  it("detects typed-hole expressions, ParBlockExpression, and JSX spread/named attributes (.funx)", () => {
    const source = `
todoVal = ??? "implement me"

parallelJob = par {
  first <- js fetchFirst()
  second <- Effect.succeed(???)
  => first
}

Panel = (flag: Boolean) => match flag
  | true => <div data-id={ts { getId() }} {...ts { extraProps }}>
    <Badge label={???} />
    <span>{???}</span>
  </div>
  | _ => <span>done</span>
`;
    const report = auditEscapeHatches(source, "panel.funx");
    expect(report.counts).toEqual({
      rawTs: 2,
      jsInterop: 1,
      wildcardMatch: 1,
      typedHole: 4,
      total: 8,
    });
    expect(
      report.findings.map((f) => ({
        kind: f.kind,
        declaration: f.declaration,
      })),
    ).toEqual([
      { kind: "typed-hole", declaration: "todoVal" },
      { kind: "js-interop", declaration: "parallelJob" },
      { kind: "typed-hole", declaration: "parallelJob" },
      { kind: "raw-ts", declaration: "Panel" },
      { kind: "raw-ts", declaration: "Panel" },
      { kind: "typed-hole", declaration: "Panel" },
      { kind: "typed-hole", declaration: "Panel" },
      { kind: "wildcard-match", declaration: "Panel" },
    ]);
  });

  it("aggregates findings across virtual files and formats text and JSON reports", () => {
    const report = auditEscapeHatchesVirtualFiles({
      "a.fun": `a = ???\nb = ts { 1 }`,
      "b.fun": `c = (x: Number) => match x\n  | 0 => 1\n  | _ => 2`,
      "clean.fun": `x = 1`,
    });

    expect(report.schemaVersion).toBe(1);
    expect(report.counts).toEqual({
      rawTs: 1,
      jsInterop: 0,
      wildcardMatch: 1,
      typedHole: 1,
      total: 3,
    });
    expect(report.files).toHaveLength(3);

    const text = formatEscapeAudit(report);
    expect(text).toContain("a.fun:1:5 [typed-hole] (a)");
    expect(text).toContain("a.fun:2:5 [raw-ts] (b)");
    expect(text).toContain("b.fun:3:3 [wildcard-match] (c)");
    expect(text).toContain(
      "Summary: 3 escape hatch(es) across 3 file(s) (raw-ts: 1, js-interop: 0, wildcard-match: 1, typed-hole: 1)",
    );

    const jsonText = formatEscapeAudit(report, { json: true });
    expect(JSON.parse(jsonText)).toEqual(report);

    const cleanReport = auditEscapeHatchesVirtualFiles({
      "clean.fun": "x = 1",
    });
    expect(formatEscapeAudit(cleanReport)).toBe(
      "No escape hatches found across 1 file(s).",
    );
  });

  it("audits real files on disk via Effect and fails cleanly on missing files", async () => {
    const samplePath = path.resolve(
      process.cwd(),
      "examples/js-ts-interop.fun",
    );
    const report = await Effect.runPromise(
      auditEscapeHatchesFiles([samplePath]),
    );

    expect(report.schemaVersion).toBe(1);
    expect(report.counts).toEqual({
      rawTs: 2,
      jsInterop: 4,
      wildcardMatch: 0,
      typedHole: 0,
      total: 6,
    });
    expect(report.files[0]?.findings.map((f) => f.kind)).toEqual([
      "raw-ts",
      "raw-ts",
      "js-interop",
      "js-interop",
      "js-interop",
      "js-interop",
    ]);

    await expect(
      Effect.runPromise(auditEscapeHatchesFiles(["does-not-exist.fun"])),
    ).rejects.toThrow(/Failed to read file 'does-not-exist\.fun'/);
  });
});
