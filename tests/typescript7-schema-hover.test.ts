import * as path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { findHover } from "../src/lsp/hover.js";

describe("TypeScript schema hover", () => {
  it("shows imported TypeScript properties and derived Effect schema", () => {
    const source =
      'import { fromTs } from "funkscript/schema"\nimport type { User as UserType } from "./fixtures/imported-schemas/model.js"\nexport User = fromTs(UserType)';
    const uri = pathToFileURL(
      path.resolve("tests/__ts7_schema_hover__.fun"),
    ).href;
    const hover = findHover(source, uri, { line: 2, character: 8 });
    const text =
      (hover?.contents as { value?: string } | undefined)?.value ?? "";
    expect(text).toContain("TypeScript type:");
    expect(text).toContain("id: string");
    expect(text).toContain("age?: number");
    expect(text).toContain("Effect Schema:");
    expect(text).toContain("Schema.Struct");
  });

  it("resolves extensionless relative TypeScript schema imports", () => {
    const source =
      'import { fromTs } from "funkscript/schema"\nimport type { User as UserType } from "./fixtures/imported-schemas/model"\nexport User = fromTs(UserType)';
    const uri = pathToFileURL(
      path.resolve("tests/__ts7_schema_hover__.fun"),
    ).href;
    const hover = findHover(source, uri, { line: 2, character: 8 });
    const text =
      (hover?.contents as { value?: string } | undefined)?.value ?? "";
    expect(text).toContain("id: string");
    expect(text).toContain("Schema.Struct");
  });

  it("retains type arguments when showing an imported generic schema", () => {
    const source =
      'import { fromTs } from "funkscript/schema"\nimport type { NamedValue } from "./fixtures/imported-schemas/model.js"\nexport NumericValue = fromTs(NamedValue<Number>)';
    const uri = pathToFileURL(
      path.resolve("tests/__ts7_schema_hover__.fun"),
    ).href;
    const hover = findHover(source, uri, { line: 2, character: 10 });
    const text =
      (hover?.contents as { value?: string } | undefined)?.value ?? "";
    expect(text).toContain("value: number");
    expect(text).toContain("Schema.Number");
  });
});
