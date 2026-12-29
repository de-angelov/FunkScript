import { it, expect } from "vitest";
import {
  findBalancedEnd,
  splitTopLevel,
  hasBalancedDelimiters,
} from "../src/compiler/diagnostics-json/common.js";
import { buildProvideServiceEdits } from "../src/compiler/diagnostics-json/service-repairs.js";

it("keeps arrow types and quoted delimiters inside type arguments", () => {
  const text = 'Effect<(x: "a,b") => Map<X, Y>, never, Store>';
  expect(findBalancedEnd(text, 6, "<", ">")).toBe(text.length - 1);
  expect(splitTopLevel(text.slice(7, -1), ",")).toEqual([
    '(x: "a,b") => Map<X, Y>',
    "never",
    "Store",
  ]);
  expect(hasBalancedDelimiters("([)]")).toBe(false);
  expect(hasBalancedDelimiters('call("unfinished)')).toBe(false);
});

it("places service edits after the actual closing brace despite comments and strings", () => {
  const edits = buildProvideServiceEdits(
    {
      file: "x.fun",
      line: 1,
      column: 1,
      endLine: 1,
      endColumn: 2,
      message: "",
    },
    ["x = effect {", "  // }", "  /* } */", '  => "}"', "}"],
    "|> provide",
  );
  expect(edits).toMatchObject([
    { startLine: 5, startColumn: 2, endLine: 5, endColumn: 2 },
  ]);
});
