import * as path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { findHover } from "../src/lsp/hover.js";

describe("TypeScript schema hover", () => {
  it("shows imported TypeScript properties and derived Effect schema", () => {
    const source =
      'import type { User as UserType } from "./fixtures/imported-schemas/model.js"\nexport schema User = from ts<UserType>';
    const uri = pathToFileURL(
      path.resolve("tests/__ts7_schema_hover__.fun"),
    ).href;
    const hover = findHover(source, uri, { line: 1, character: 15 });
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
      'import type { User as UserType } from "./fixtures/imported-schemas/model"\nexport schema User = from ts<UserType>';
    const uri = pathToFileURL(
      path.resolve("tests/__ts7_schema_hover__.fun"),
    ).href;
    const hover = findHover(source, uri, { line: 1, character: 15 });
    const text =
      (hover?.contents as { value?: string } | undefined)?.value ?? "";
    expect(text).toContain("id: string");
    expect(text).toContain("Schema.Struct");
  });

  it("retains type arguments when showing an imported generic schema", () => {
    const source =
      'import type { NamedValue } from "./fixtures/imported-schemas/model.js"\nexport schema NumericValue = from ts<NamedValue<Number>>';
    const uri = pathToFileURL(
      path.resolve("tests/__ts7_schema_hover__.fun"),
    ).href;
    const hover = findHover(source, uri, { line: 1, character: 16 });
    const text =
      (hover?.contents as { value?: string } | undefined)?.value ?? "";
    expect(text).toContain("value: number");
    expect(text).toContain("Schema.Number");
  });
});
