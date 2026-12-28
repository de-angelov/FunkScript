import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import { Emitter } from "../src/emitter/emitter.js";
import { Lexer } from "../src/lexer/lexer.js";
import { Parser } from "../src/parser/parser.js";
import { compile, execute, expectCompileError } from "./helpers/index.js";

describe("runtime schema boundaries", () => {
  it("rejects unresolved record, error, and union field decoders", async () => {
    for (const code of [
      "schema A = { x: Array<Missing> }",
      "error Bad = { x: Missing }",
      "schema Event = | Read(x: Missing)",
      "schema Event = | { x: Missing } | { ok: Boolean }",
    ]) {
      await expectCompileError(code, /Cannot validate 'Missing'/);
    }
  });
  it("keeps constructors for static payloads without emitting an unchecked decoder", async () => {
    const source = `schema Callback = (input: String) => String
export schema Msg = | Run(callback: Callback) | Stop
export schema Container = { msg: Msg }`;
    const { typescript } = await compile(source);
    expect(typescript).not.toContain("Schema.Unknown");
    expect(typescript).not.toContain("export const Msg =");
    expect(typescript).not.toContain("export const Container =");
    const { Run } = await execute(source);
    expect(Run((s: string) => s.trim()).callback(" x ")).toBe("x");
  });
  it("requires a resolved TypeScript schema outside inference probes", () => {
    const source = `import { fromTs } from "funkscript/schema"
import type { Remote } from "./remote.js"
export Person = fromTs(Remote)`;
    const filename = "unresolved.fun";
    const ast = new Parser(
      new Lexer(source, filename).tokenize(),
      filename,
      source,
    ).parse();
    expect(() => new Emitter(ast).emit()).toThrow(/Cannot resolve fromTs/);
    const probe = new Emitter(ast, undefined, {
      allowAmbiguousPipeline: true,
    }).emit();
    expect(probe).toContain("Schema.Never");
    expect(probe).not.toContain("Schema.Unknown");
  });

  it("distinguishes unresolved generic decoders from static contract fields", async () => {
    const header = 'import type { ExternalBox as Box } from "./types.js"\n';
    await expectCompileError(
      header + "export schema Bad = { items: Array<Box<Number>> }",
      /Cannot derive a runtime schema for generic 'Box'/,
    );
    const { typescript } = await compile(
      header +
        "export schema Props = { item: Box<Number>, onClick: () => Void }",
    );
    expect(typescript).toContain("Box<number>");
    expect(typescript).not.toContain("export const Props =");
    expect(typescript).not.toContain("Schema.Unknown");
  });

  it("rejects deriving a runtime schema from a shadowed static built-in name", async () => {
    await expectCompileError(
      `schema String = { cb: (x: String) => String }
export schema Holder = String |> Schema.brand("Holder")`,
      /Cannot resolve .* to a runtime schema/,
    );
  });

  it("continues to accept intentionally unknown values", async () => {
    const { Box } = await execute("export schema Box = { payload: Unknown }");
    const decodeBox = Schema.decodeUnknownSync(Box);
    expect(decodeBox({ payload: [1] })).toEqual({ payload: [1] });
  });
});
