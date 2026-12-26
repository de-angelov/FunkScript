import { describe, expect, it } from "vitest";
import { Effect } from "effect";
import * as path from "node:path";
import { Lexer } from "../src/lexer/lexer.js";
import { Parser } from "../src/parser/parser.js";
import { resolveImportedRecordFunctions } from "../src/compiler/schemas/imported-record-functions.js";
import { typeCheckVirtualFiles } from "../src/compiler/check.js";
import type { TypeNode } from "../src/ast/types.js";

describe("imported JSNullish schema provenance", () => {
  const base = path.join(process.cwd(), "tests", "virtual-nullish");
  const target = path.join(base, "props.fun");
  const bridge = path.join(base, "bridge.fun");
  const main = path.join(base, "main.fun");
  const props = `export schema Props = { text: JSNullish<String>, count: Number }`;
  const reexport = `export { Props as PublicProps } from "./props.js"`;
  const input = `import { PublicProps as LocalProps } from "./bridge.js"
export show = (props: LocalProps) =>
  match props.text
    | Some(value) => value
    | None(Null) => "null"
    | None(Undefined) => "undefined"`;

  it("recovers a renamed, re-exported nullish field separately from record contracts", () => {
    const ast = new Parser(
      new Lexer(input, main).tokenize(),
      main,
      input,
    ).parse();
    const files = new Map([
      [target, props],
      [bridge, reexport],
      [main, input],
    ]);
    const contracts = new Map();
    const nullish = new Map<string, Map<string, TypeNode>>();
    resolveImportedRecordFunctions(
      ast,
      main,
      files,
      contracts,
      undefined,
      undefined,
      undefined,
      nullish,
    );
    expect(nullish.get("LocalProps")?.get("text")).toMatchObject({
      kind: "TypeReferenceNode",
      name: { name: "JSNullish" },
    });
    expect(contracts.has("LocalProps")).toBe(false);
  });

  it("type-checks matching through an imported renamed schema", async () => {
    const result = await Effect.runPromise(
      typeCheckVirtualFiles(
        { [target]: props, [bridge]: reexport, [main]: input },
        { compilerOptions: { rootDir: process.cwd() } },
      ),
    );
    expect(result.success, result.formattedOutput).toBe(true);
  });

  it("follows required NullishOr fields through re-exports", async () => {
    const result = await Effect.runPromise(
      typeCheckVirtualFiles(
        {
          [target]: "export schema Props = { text: String |> NullishOr }",
          [bridge]: reexport,
          [main]: input,
        },
        { compilerOptions: { rootDir: process.cwd() } },
      ),
    );
    expect(result.success, result.formattedOutput).toBe(true);
  });

  it("uses the service signature for imported optional fields in an effect layer", async () => {
    const service = `import { Effect } from "effect"
import { Patch } from "./props.fun"
export service Articles = {
  update: (slug: String, patch: Patch) => Effect<String>
}
export live = Articles {
  effect {
    prefix <- Effect.succeed("title: ")
    => {
      update: (slug, fields) =>
        effect {
          title <- match fields.title
            | Some(text) => Effect.succeed(prefix + text)
            | None(Null) => Effect.succeed("clear")
            | None(Undefined) => Effect.succeed(slug)
          => title
        }
    }
  }
}`;
    const result = await Effect.runPromise(
      typeCheckVirtualFiles(
        {
          [target]: "export schema Patch = { title: JSNullish<String> }",
          [main]: service,
        },
        { compilerOptions: { rootDir: process.cwd() } },
      ),
    );
    expect(result.success, result.formattedOutput).toBe(true);
  });

  it("resolves nested field types in the defining module across re-exports", async () => {
    const result = await Effect.runPromise(
      typeCheckVirtualFiles(
        {
          [target]: `schema Patch = { title: JSNullish<String> }
export schema Body = { article: Patch }`,
          [bridge]: `export { Body as Update } from "./props.fun"`,
          [main]: `import { Update } from "./bridge.fun"
schema Patch = { title: Number }
export show = (body: Update) =>
  copy = body.article
  { title: current } = copy
  => match current
    | Some(text) => text
    | None(Null) => "clear"
    | None(Undefined) => "keep"`,
        },
        { compilerOptions: { rootDir: process.cwd() } },
      ),
    );
    expect(result.success, result.formattedOutput).toBe(true);
  });

  it("allows imported tagged unions with Failure(Null) and Failure(Undefined)", async () => {
    const unionFile = path.join(base, "union.fun");
    const consumerFile = path.join(base, "consumer.fun");
    const unionCode = `export schema Reason = | Null | Undefined
export schema Outcome = | Success(value: String) | Failure(reason: Reason)`;
    const consumerCode = `import { Outcome } from "./union.js"
export show = (outcome: Outcome) =>
  match outcome
    | Success(value) => value
    | Failure(Null) => "null"
    | Failure(Undefined) => "undefined"`;
    const result = await Effect.runPromise(
      typeCheckVirtualFiles(
        { [unionFile]: unionCode, [consumerFile]: consumerCode },
        { compilerOptions: { rootDir: process.cwd() } },
      ),
    );
    expect(result.success, result.formattedOutput).toBe(true);
  });
});
