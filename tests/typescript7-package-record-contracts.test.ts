import path from "node:path";
import { describe, expect, it } from "vitest";
import { Lexer } from "../src/lexer/lexer.js";
import { Parser } from "../src/parser/parser.js";
import { resolvePackageRecordContracts } from "../src/compiler/package-record-contracts.js";
import { TypeScriptCompilationContext } from "../src/compiler/typescript-context.js";

describe("TypeScript 7 package record contract probing", () => {
  it("recovers nested optional fields from unsaved declarations", () => {
    const root = path.resolve("__ts7_virtual_contracts__");
    const filename = path.join(root, "main.fun");
    const source =
      'import type { Props } from "./props.js"\nexport read = (props: Props) => props.title';
    const declaration = `declare const $funkscriptRecordContract: unique symbol;
export type Props = { title?: string; nested: { count?: number } } & { readonly [$funkscriptRecordContract]: true };`;
    const context = new TypeScriptCompilationContext(filename);
    context.setAuxiliarySources(
      new Map([[path.join(root, "props.ts"), declaration]]),
    );
    const ast = new Parser(
      new Lexer(source, filename).tokenize(),
      filename,
      source,
    ).parse();
    const contract = resolvePackageRecordContracts(ast, context, new Map()).get(
      "Props",
    );
    expect(contract).toBeDefined();
    const title = contract!.fields.find((field) => field.name.name === "title");
    expect(title?.optional).toBe(true);
    const nested = contract!.fields.find(
      (field) => field.name.name === "nested",
    );
    expect(nested?.typeAnnotation.kind).toBe("RecordTypeNode");
    if (nested?.typeAnnotation.kind !== "RecordTypeNode")
      throw new Error("missing nested contract");
    expect(
      nested.typeAnnotation.fields.find((field) => field.name.name === "count")
        ?.optional,
    ).toBe(true);
  });
});
