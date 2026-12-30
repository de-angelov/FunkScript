import { assertFormattingIdempotent } from "./helpers/conformance.js";
import { describe, expect, it } from "vitest";
import prettier from "prettier";
import { format } from "../src/formatter/index.js";
import prettierPlugin from "../src/formatter/prettier.js";
import { Lexer } from "../src/lexer/lexer.js";
import { Parser } from "../src/parser/parser.js";
import { execute, typeCheck } from "./helpers/index.js";

function importBindings(source: string): unknown {
  const declaration = new Parser(new Lexer(source).tokenize()).parse().body[0]!;
  if (declaration.kind !== "ImportDeclaration")
    throw new Error("Expected import");
  return {
    isTypeOnly: declaration.isTypeOnly,
    defaultBinding: declaration.defaultBinding?.name,
    specifiers: declaration.specifiers.map((specifier) => ({
      imported: specifier.imported.name,
      local: specifier.local.name,
      isTypeOnly: specifier.isTypeOnly,
    })),
    source: declaration.source.parts.map((part) =>
      part.kind === "StringRawPart" ? part.value : part.kind,
    ),
  };
}

describe("flexible indentation", () => {
  it("formats commented imports consistently through the Prettier plugin", async () => {
    const source = 'import {\n     A, // first\n  B\n} from "pkg"\n';
    const expected = format(source, { indentSize: 4 });
    expect(
      await prettier.format(source, {
        parser: "funkscript",
        plugins: [prettierPlugin],
        tabWidth: 4,
      }),
    ).toBe(expected);
    expect(expected).toContain("    A,  // first");
  });
  it("normalizes multiline imports without changing their bindings", () => {
    const source =
      'import Default, {\n\tConsole,\n\tEffect as E,\n\ttype Config,\n} from "effect"\n';
    const formatted = assertFormattingIdempotent(source);
    expect(formatted).toBe(
      'import Default, { Console, Effect as E, type Config } from "effect"\n',
    );
  });

  it("keeps allowing commas and closing braces on later lines", () => {
    const source = 'import {\n  Console\n  , Effect\n} from "effect"\n';
    expect(format(source)).toBe('import { Console, Effect } from "effect"\n');
  });

  it.each([
    'import {\n // first\n A, B as C, // pair\n // last\n type T\n // closing\n} from "pkg"\n',
    'import {\n       A,\n  B, // mixed widths\n     C\n} from "pkg"\n',
    'import type {\n\t// types\n\tA as B,\n\tC,\n} from "pkg"\n',
    'import Default, {\n // default alias\n default as Other,\n A\n} from "pkg"\n',
  ])("preserves import bindings and comments through formatting", (source) => {
    const formatted = assertFormattingIdempotent(source);
    expect(importBindings(formatted)).toEqual(importBindings(source));
    expect(formatted.match(/\/\/[^\n]*/g)).toEqual(source.match(/\/\/[^\n]*/g));
    expect(formatted).not.toContain("\t");
  });

  it("preserves comments inside multiline imports", () => {
    const source =
      'import { // services\n\t// output\n\tConsole, // used for logging\n\tEffect as E, type Config\n} from "effect" // library\n';
    const formatted = assertFormattingIdempotent(source);
    expect(formatted).toBe(
      'import {  // services\n  // output\n  Console,  // used for logging\n  Effect as E,\n  type Config,\n} from "effect"  // library\n',
    );
  });

  it("keeps comments inside their when block", () => {
    const source = `run = (x: Number) =>
    when (x > 0)
       // positive
       Console.log("yes")
    // done
    => x
`;
    const formatted = assertFormattingIdempotent(source);
    expect(formatted).toMatch(
      /when \(x > 0\) \{\n\s+\/\/ positive\n\s+Console\.log/,
    );
  });
  it("keeps uneven but consistent block widths in their intended scope", async () => {
    const source = `ts { declare function report(message: string): void; }
export run = (flag: Boolean) =>
   when (flag)
       report("conditional")
   report("always")
   => 1
`;
    const checked = await typeCheck(source, "indentation.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const calls: string[] = [];
    const result = await execute(source, {
      scope: { report: (s: string) => calls.push(s) },
    });
    expect(result.run(false)).toBe(1);
    expect(calls).toEqual(["always"]);
    calls.length = 0;
    expect(result.run(true)).toBe(1);
    expect(calls).toEqual(["conditional", "always"]);
    const formatted = assertFormattingIdempotent(source);
    const formattedCheck = await typeCheck(
      formatted,
      "formatted-indentation.fun",
    );
    expect(formattedCheck.success, formattedCheck.formattedOutput).toBe(true);
  });

  it("accepts visually aligned tabs, spaces, and tab-indented arrays", async () => {
    const source =
      "export values = () =>\n\titems = [\n\t\t1,\n\t\t2\n\t]\n    => items\n";
    const checked = await typeCheck(source, "tabbed-indentation.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const result = await execute(source);
    expect(result.values()).toEqual([1, 2]);
    const formatted = assertFormattingIdempotent(source);
    expect(formatted).not.toContain("\t");
  });

  it("rejects a partial dedent before it can change control flow", async () => {
    const source = `ts { declare function report(message: string): void; }
export run = (flag: Boolean) =>
  when (flag)
      report("first")
     report("second")
  => 1
`;
    const checked = await typeCheck(source, "ambiguous-indentation.fun");
    expect(checked.success).toBe(false);
    expect(checked.formattedOutput).toContain(
      "Indentation does not match an open block",
    );
  });
});

it.each(["{ a: 1, b: 2, c: 3 }", "{ a: { x: 1, y: 2, z: 3 }, b: 2 }"])(
  "keeps a trailing comment on the closing brace when expanding %s",
  (record) => {
    const result = assertFormattingIdempotent("v = " + record + " // outer");
    expect(result.trimEnd().split("\n").at(-1)).toBe("}  // outer");
    expect(result.match(/\/\/ outer/g)).toHaveLength(1);
  },
);

it("keeps comments attached to both fields and the entire record", () => {
  const source = "v = {\n  a: 1  // first\n  b: 2  // second\n}  // outer\n";
  expect(assertFormattingIdempotent(source)).toBe(source);
});

it.each([
  ["[", "]"],
  ["f(", ")"],
])("preserves comments between %s and %s", (open, close) => {
  const source = `v = ${open}
  // first item
  1,  // one
  2  // two
  // end
${close}  // outside
`;
  expect(assertFormattingIdempotent(source)).toBe(source);
  const compact = `v = ${open}1, // one
2${close}`;
  expect(assertFormattingIdempotent(compact)).toContain("  1,  // one\n  2");
});
it("keeps nested comments when measuring pipeline width", () => {
  const source =
    "v = [\n  f(\n    1, // argument\n    2\n  ), // element\n  3\n] |> reverse";
  const formatted = assertFormattingIdempotent(source);
  expect(formatted.match(/\/\/ [a-z]+/g)).toEqual([
    "// argument",
    "// element",
  ]);
});

it.each([
  ["{ a: 1, // first\nb: 2 }", "  a: 1  // first\n  b: 2"],
  ["{ a: 1,\n// about b\nb: 2 }", "  a: 1\n  // about b\n  b: 2"],
  ["{\n  a: 1\n  // end\n}", "  a: 1\n  // end"],
])("keeps internal comments when expanding %s", (record, fields) => {
  expect(assertFormattingIdempotent("v = " + record)).toBe(
    "v = {\n" + fields + "\n}\n",
  );
});

it.each([
  ["par", ""],
  ["par (2)", "  // result\n  => x + y  // sum\n"],
])("preserves comments in %s blocks", (prefix, result) => {
  const source = `v = ${prefix} {
  // first task
  x <- fetch()  // source
  // second task
  y <- next()
${result}  // end
}  // outside
`;
  expect(assertFormattingIdempotent(source)).toBe(source);
});
