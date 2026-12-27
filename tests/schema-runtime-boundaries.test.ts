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
    expect(typescript).not.toContain("MsgFromUnknown");
    expect(typescript).not.toContain("ContainerFromUnknown");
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

  it("continues to accept intentionally unknown values", async () => {
    const { BoxFromUnknown } = await execute(
      "export schema Box = { payload: Unknown }",
    );
    expect(BoxFromUnknown({ payload: [1] })).toEqual({ payload: [1] });
  });
});
