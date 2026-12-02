import { describe, expect, it } from "vitest";
import { Effect } from "effect";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { Lexer } from "../src/lexer/lexer.js";
import { Parser } from "../src/parser/parser.js";
import { loadProjectConfig } from "../src/compiler/project-config.js";
import {
  getEffectRunnerName,
  isEntryModule,
} from "../src/compiler/entry-rules.js";
import {
  typeCheckSource,
  typeCheckVirtualFiles,
} from "../src/compiler/check.js";
import type { ASTNode, Span } from "../src/ast/types.js";

const TEST_SPAN: Span = {
  start: { offset: 0, line: 1, column: 1 },
  end: { offset: 0, line: 1, column: 1 },
};

function parseAst(source: string, filename = "test.fun") {
  return new Parser(
    new Lexer(source, filename).tokenize(),
    filename,
    source,
  ).parse();
}

describe("Entry rules and Effect runner boundaries", () => {
  it("flags Effect.runCallback, bare runCallback, and ManagedRuntime.make in library modules", async () => {
    const result = await Effect.runPromise(
      typeCheckSource(
        `
import { Effect, ManagedRuntime, Layer } from "effect"

task = Effect.succeed(42)
export cb = Effect.runCallback(task)
export rt = ManagedRuntime.make(Layer.empty)
`.trim(),
        "lib/runner.fun",
      ),
    );

    expect(result.success).toBe(false);
    const runnerDiags = result.diagnostics.filter(
      (d) => d.code === "EFFECT_RUN",
    );
    expect(runnerDiags.length).toBe(2);
    expect(result.formattedOutput).toContain("Effect.runCallback");
    expect(result.formattedOutput).toContain("ManagedRuntime.make");
  });

  it("detects bare runCallback without flagging unrelated make calls", () => {
    const cases: Array<[ASTNode, string | null]> = [
      [
        { kind: "Identifier", name: "runCallback", span: TEST_SPAN },
        "runCallback",
      ],
      [
        {
          kind: "MemberExpression",
          object: {
            kind: "UpperIdentifier",
            name: "ManagedRuntime",
            span: TEST_SPAN,
          },
          property: { kind: "Identifier", name: "make", span: TEST_SPAN },
          span: TEST_SPAN,
        },
        "ManagedRuntime.make",
      ],
      [
        {
          kind: "MemberExpression",
          object: { kind: "UpperIdentifier", name: "Ref", span: TEST_SPAN },
          property: { kind: "Identifier", name: "make", span: TEST_SPAN },
          span: TEST_SPAN,
        },
        null,
      ],
      [{ kind: "Identifier", name: "make", span: TEST_SPAN }, null],
    ];
    for (const [node, expected] of cases) {
      expect(getEffectRunnerName(node)).toBe(expected);
    }
  });

  it("supports entry array in funscript.config.fun and rejects invalid entry configs", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "funscript-entry-config-"));
    try {
      const configPath = path.join(dir, "funscript.config.fun");
      writeFileSync(
        configPath,
        'export config = { entry: ["src/cli.fun", "src/worker.fun"] }\n',
      );
      expect(loadProjectConfig(dir)).toEqual({
        entry: ["src/cli.fun", "src/worker.fun"],
      });

      for (const bad of [
        "export config = { entry: true }",
        'export config = { entry: ["../outside.fun"] }',
        "export config = { entry: [123] }",
      ]) {
        writeFileSync(configPath, bad);
        expect(() => loadProjectConfig(dir)).toThrow(
          "invalid FunkScript config",
        );
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("enforces explicit entry list in funscript.config.fun without auto-exempting unrelated main.fun or export main", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "funscript-entry-explicit-"));
    try {
      writeFileSync(
        path.join(dir, "funscript.config.fun"),
        'export config = { entry: ["src/cli.fun"] }\n',
      );

      const cliCode = `
import { Effect } from "effect"
export run = Effect.runPromise(Effect.succeed(1))
`.trim();
      const mainCode = `
import { Effect } from "effect"
export main = Effect.runPromise(Effect.succeed(2))
`.trim();

      expect(isEntryModule("src/cli.fun", parseAst(cliCode), dir)).toBe(true);
      expect(isEntryModule("src/main.fun", parseAst(mainCode), dir)).toBe(
        false,
      );
      expect(isEntryModule("server.fun", parseAst(mainCode), dir)).toBe(false);

      const result = await Effect.runPromise(
        typeCheckVirtualFiles(
          {
            "src/cli.fun": cliCode,
            "src/main.fun": mainCode,
          },
          { cwd: dir },
        ),
      );
      expect(result.success).toBe(false);
      expect(
        result.diagnostics.some(
          (d) => d.file.endsWith("src/main.fun") && d.code === "EFFECT_RUN",
        ),
      ).toBe(true);
      expect(
        result.diagnostics.some(
          (d) => d.file.endsWith("src/cli.fun") && d.code === "EFFECT_RUN",
        ),
      ).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("ignores legacy funscript.json when funscript.config.fun defines no entry", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "funscript-json-entry-"));
    try {
      writeFileSync(
        path.join(dir, "funscript.json"),
        JSON.stringify({ entry: ["src/job.fun"] }),
      );

      const astWithMain = parseAst("export main = 1");
      expect(
        isEntryModule("src/job.fun", parseAst("export value = 1"), dir),
      ).toBe(false);
      expect(isEntryModule("src/main.fun", astWithMain, dir)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("tightens default auto-exemption against unexported main bindings and nested main.fun", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "funscript-default-entry-"));
    try {
      mkdirSync(path.join(dir, "src"), { recursive: true });
      mkdirSync(path.join(dir, "lib"), { recursive: true });

      const unexportedMain = parseAst("main = 42\nexport helper = 1\n");
      const exportedMain = parseAst("export main = 42\n");
      const reexportedMain = parseAst('export { main } from "./app.fun"\n');
      const aliasedReexport = parseAst(
        'export { main as runApp } from "./app.fun"\n',
      );
      const plainAst = parseAst("export value = 1\n");

      expect(isEntryModule("main.fun", plainAst, dir)).toBe(true);
      expect(isEntryModule("src/main.fun", plainAst, dir)).toBe(true);
      expect(isEntryModule("lib/main.fun", plainAst, dir)).toBe(false);
      expect(isEntryModule("lib/helper.fun", unexportedMain, dir)).toBe(false);
      expect(isEntryModule("server.fun", exportedMain, dir)).toBe(true);
      expect(isEntryModule("index.fun", reexportedMain, dir)).toBe(true);
      expect(isEntryModule("lib/alias.fun", aliasedReexport, dir)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
