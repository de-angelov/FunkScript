import { describe, expect, it } from "vitest";
import { Effect } from "effect";
import { compileString } from "../src/compiler.js";
import { typeCheckSource } from "../src/compiler/check.js";

const funFile = `${process.cwd()}/pipeline-companion-inference.fun`;
const funxFile = `${process.cwd()}/pipeline-companion-inference.funx`;

async function checkCompiles(source: string, file = funFile) {
  const compiled = await Effect.runPromise(
    compileString(source, file, { sourcemap: false }),
  );
  const checked = await Effect.runPromise(typeCheckSource(source, file));
  expect(checked.success, checked.formattedOutput).toBe(true);
  return compiled;
}

describe("unqualified pipeline stage companion inference", () => {
  it("resolves Array chains and transitions to Option/String/Number/Record", async () => {
    const source = `export run = (items: Array<String>) =>
  first = items |> filter((s) => s #! "") |> head |> getOrElse(() => "none") |> trim
  len = items |> join(",") |> length |> increment
  grouped = items |> groupBy((s) => s) |> keys
  => { first, len, grouped }`;
    const compiled = await checkCompiles(source);
    expect(compiled.typescript).toContain("Array.filter");
    expect(compiled.typescript).toContain("Array.head");
    expect(compiled.typescript).toContain("Option.getOrElse");
    expect(compiled.typescript).toContain("String.trim");
    expect(compiled.typescript).toContain("Array.join");
    expect(compiled.typescript).toContain("String.length");
    expect(compiled.typescript).toContain("Number.increment");
    expect(compiled.typescript).toContain("Array.groupBy");
    expect(compiled.typescript).toContain("Record.keys");
  });

  it("resolves Option and Result chains including getOrElse transitions", async () => {
    const source = `import { Option, Result } from "effect"

export fromOpt = (opt: Option.Option<Array<String>>) =>
  opt |> map((xs) => xs |> filter((s) => s #! "")) |> getOrElse(() => []) |> join(",")

export fromRes = (res: Result.Result<String, String>) =>
  res |> map((s) => s |> trim) |> getSuccess |> getOrElse(() => "fallback") |> split(":")`;
    const compiled = await checkCompiles(source);
    expect(compiled.typescript).toContain("Option.map");
    expect(compiled.typescript).toContain("Array.filter");
    expect(compiled.typescript).toContain("Option.getOrElse");
    expect(compiled.typescript).toContain("Array.join");
    expect(compiled.typescript).toContain("Result.map");
    expect(compiled.typescript).toContain("String.trim");
    expect(compiled.typescript).toContain("Result.getSuccess");
    expect(compiled.typescript).toContain("String.split");
  });

  it("resolves Stream and Chunk chains including Stream -> Effect -> Chunk transitions", async () => {
    const source = `import { Chunk, Stream } from "effect"

export runStream = (s: Stream.Stream<Number>) =>
  s |> map((n) => n + 1) |> filter((n) => n > 0) |> runCollect |> map((xs) => xs |> filter((n) => n > 1) |> length)

export runChunk = (c: Chunk.Chunk<String>) =>
  c |> map((s) => s |> trim) |> head |> getOrElse(() => "empty")`;
    const compiled = await checkCompiles(source);
    expect(compiled.typescript).toContain("Stream.map");
    expect(compiled.typescript).toContain("Stream.filter");
    expect(compiled.typescript).toContain("Stream.runCollect");
    expect(compiled.typescript).toContain("Effect.map");
    expect(compiled.typescript).toContain("Array.filter");
    expect(compiled.typescript).toContain("Array.length");
    expect(compiled.typescript).toContain("Chunk.map");
    expect(compiled.typescript).toContain("Chunk.head");
  });

  it("resolves readonly arrays, NonEmptyArray, branded types, and constrained generics", async () => {
    const source = `import { Array, Schema } from "effect"

schema Tags = Array<String> |> Schema.brand("Tags")

export fromReadonly = (xs: ReadonlyArray<Number>) => xs |> map((n) => n + 1) |> filter((n) => n > 0)
export fromNonEmpty = (xs: Array.NonEmptyReadonlyArray<String>) => xs |> map((s) => s |> trim) |> head
export fromBranded = (tags: Tags) => tags |> filter((t) => t #! "") |> join(",")
export fromGeneric = <T extends Array<Number>>(xs: T) => xs |> map((n) => n * 2)`;
    const compiled = await checkCompiles(source);
    expect(compiled.typescript).toContain("Array.map");
    expect(compiled.typescript).toContain("Array.filter");
    expect(compiled.typescript).toContain("Array.head");
    expect(compiled.typescript).toContain("Array.join");
  });

  it("resolves unqualified pipelines inside effect blocks and .funx JSX expressions", async () => {
    const effectSource = `import { Effect, Option } from "effect"

export program = (opt: Option.Option<Array<String>>) => effect {
  items <- Effect.succeed(opt |> getOrElse(() => ["a", "b"]))
  => items |> map((s) => s |> toUpperCase) |> join("-")
}`;
    const effectCompiled = await checkCompiles(effectSource);
    expect(effectCompiled.typescript).toContain("Option.getOrElse");
    expect(effectCompiled.typescript).toContain("Array.map");
    expect(effectCompiled.typescript).toContain("String.toUpperCase");
    expect(effectCompiled.typescript).toContain("Array.join");

    const funxSource = `import { Option } from "effect"

export Badge = (props: { items: Array<String>, label: Option.Option<String> }) =>
  <div title={props.label |> map((s) => s |> trim) |> getOrElse(() => "none")}>
    {props.items |> filter((s) => s #! "") |> map((s) => s |> toUpperCase) |> join(", ")}
  </div>`;
    const funxCompiled = await checkCompiles(funxSource, funxFile);
    expect(funxCompiled.typescript).toContain("Option.map");
    expect(funxCompiled.typescript).toContain("String.trim");
    expect(funxCompiled.typescript).toContain("Option.getOrElse");
    expect(funxCompiled.typescript).toContain("Array.filter");
    expect(funxCompiled.typescript).toContain("Array.map");
    expect(funxCompiled.typescript).toContain("String.toUpperCase");
    expect(funxCompiled.typescript).toContain("Array.join");
  });

  it("resolves String length/predicates, fromNullishOr, and Effect runSync transitions", async () => {
    const source = `import { Effect, Option } from "effect"

export strLen = (opt: Option.Option<String>) =>
  opt |> getOrElse(() => "hello") |> length |> increment

export nullish = (m: Map<String, String>) =>
  m.get("k") |> fromNullishOr |> map((s) => s |> trim) |> getOrElse(() => "fallback")`;
    const compiled = await checkCompiles(source);
    expect(compiled.typescript).toContain("Option.getOrElse");
    expect(compiled.typescript).toContain("String.length");
    expect(compiled.typescript).toContain("Number.increment");
    expect(compiled.typescript).toContain("fromNullishOr");
    expect(compiled.typescript).toContain("Option.map");
    expect(compiled.typescript).toContain("String.trim");

    const entrySource = `import { Effect } from "effect"

export main = () =>
  Effect.succeed([1, -2, 3]) |> map((xs) => xs |> filter((n) => n > 0)) |> runSync |> map((n) => n * 2)`;
    const entryCompiled = await checkCompiles(
      entrySource,
      `${process.cwd()}/main.fun`,
    );
    expect(entryCompiled.typescript).toContain("Effect.map");
    expect(entryCompiled.typescript).toContain("Array.filter");
    expect(entryCompiled.typescript).toContain("Effect.runSync");
    expect(entryCompiled.typescript).toContain("Array.map");
  });
});
