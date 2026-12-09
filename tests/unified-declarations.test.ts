import { describe, expect, it } from "vitest";
import { Effect } from "effect";
import { compileString } from "../src/compiler.js";
import { format } from "../src/formatter/index.js";
import { findHover } from "../src/lsp/hover.js";
import { findFoldingRanges } from "../src/lsp/folding.js";

const compile = (source: string) =>
  Effect.runPromise(compileString(source, "unified.fun"));

function hoverAt(source: string, word: string): string {
  const match = new RegExp(`\\b${word}\\b`).exec(source);
  if (!match) throw new Error(`missing ${word}`);
  const before = source.slice(0, match.index);
  const line = before.split("\n").length - 1;
  const character = match.index - before.lastIndexOf("\n") - 1;
  const hover = findHover(source, "file:///project/unified.fun", {
    line,
    character,
  });
  return (hover?.contents as { value?: string } | undefined)?.value ?? "";
}

describe("unified declaration shape", () => {
  it("compiles `error Name = { ... }` to the same tagged error as the legacy form", async () => {
    const newForm = await compile(`error UserNotFound = {\n  id: Number\n}`);
    const legacy = await compile(`error UserNotFound(id: Number)`);
    expect(newForm.typescript).toBe(legacy.typescript);
  });

  it("compiles `service Name [tag] = { ... }` to a Context.Service", async () => {
    const result = await compile(
      `service Greeter "custom/greeter" = {\n  greet: (name: String) => Effect<String>\n}`,
    );
    expect(result.typescript).toContain(
      `class Greeter extends Context.Service<Greeter, {`,
    );
    expect(result.typescript).toContain(`("custom/greeter") {}`);
  });

  it("keeps legacy forms formatting as before", () => {
    const source = `export error NotFound(id: String)\n\nexport service Greeter "greeter-v1"\n  greet: (name: String) => Effect<String>\n`;
    expect(format(source)).toBe(source);
  });

  it("keeps bare legacy errors bare", () => {
    expect(format("export error Empty\n")).toBe("export error Empty\n");
  });

  it("formats the new forms with braces and is idempotent", () => {
    const formatted = format(
      `error NotFound = {\n  id: String\n}\nservice Greeter = {\n  greet: (name: String) => Effect<String>\n}\n`,
    );
    expect(formatted).toBe(
      `error NotFound = {\n  id: String\n}\n\nservice Greeter = {\n  greet: (name: String) => Effect<String>\n}\n`,
    );
    expect(format(formatted)).toBe(formatted);
  });

  it("folds braced error and service declarations", () => {
    const source = `error NotFound = {\n  id: String\n}\n\nservice Greeter = {\n  greet: (name: String) => Effect<String>\n}`;
    const ranges = findFoldingRanges(source, "file:///project/unified.fun");
    expect(ranges.some((r) => r.startLine === 0 && r.endLine === 2)).toBe(true);
    expect(ranges.some((r) => r.startLine === 4 && r.endLine === 6)).toBe(true);
  });

  it("hovers new-form declarations with the unified syntax", () => {
    const source = `export error NotFound = {\n  id: String\n}\n\nexport service Greeter "custom/greeter" = {\n  greet: (name: String) => Effect<String>\n}`;
    expect(hoverAt(source, "NotFound")).toContain("export error NotFound = {");
    expect(hoverAt(source, "Greeter")).toContain(
      'export service Greeter "custom/greeter" = {',
    );
  });

  it("hovers legacy declarations with their original syntax", () => {
    const source = `export error NotFound(id: String)\n\nexport service Greeter\n  greet: (name: String) => Effect<String>`;
    expect(hoverAt(source, "NotFound")).toContain("export error NotFound(");
    expect(hoverAt(source, "Greeter")).toContain("export service Greeter\n");
  });

  it("reports actionable diagnostics for generic error/service declarations", async () => {
    await expect(compile(`error Box<T> = {\n  value: T\n}`)).rejects.toThrow(
      /Generic error declarations are not supported yet/,
    );
    await expect(
      compile(`service Repo<T> = {\n  get: () => Effect<T>\n}`),
    ).rejects.toThrow(/Generic service declarations are not supported yet/);
  });
});
