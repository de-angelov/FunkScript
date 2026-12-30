import { expect, it } from "vitest";
import { Lexer } from "../src/lexer/lexer.js";
import { Parser } from "../src/parser/parser.js";
import { analyzePipelineScopes } from "../src/compiler/pipelines/scopes.js";
import {
  collectPipelines,
  unrollPipeline,
} from "../src/compiler/pipelines/collection.js";

it("keeps local companion names inside their function", () => {
  const source = `inside = (map) => values |> map
outside = values |> map`;
  const ast = new Parser(new Lexer(source).tokenize()).parse();
  const scopes = analyzePipelineScopes(ast);
  expect(
    collectPipelines(ast).map((pipeline) =>
      scopes.isShadowed(unrollPipeline(pipeline)[1]!.span.start.offset, "map"),
    ),
  ).toEqual([true, false]);
});
it("resets inferred companions between checker passes without losing scope information", () => {
  const ast = new Parser(
    new Lexer("result = values |> sort\nsize = result |> length").tokenize(),
  ).parse();
  const [values, size] = collectPipelines(ast);
  const scopes = analyzePipelineScopes(ast);
  scopes.recordBinding(values!, "Array");
  expect(scopes.lookupBindingCompanion(size!.span.start.offset, "result")).toBe(
    "Array",
  );
  scopes.resetBindings();
  expect(
    scopes.lookupBindingCompanion(size!.span.start.offset, "result"),
  ).toBeUndefined();
});
