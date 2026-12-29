import { Effect } from "effect";
import { expect, it } from "vitest";
import { execute } from "./helpers/compiler.js";

it.each(["", "  => { x }\n"])(
  "runs every discarded parallel task and hides its result with return %j",
  async (tail) => {
    const calls: string[] = [];
    const task = (name: string) =>
      Effect.sync(() => {
        calls.push(name);
        return name;
      });
    const result = await execute(
      `export run = par {
  _ <- task("first")
  _ <- task("second")
  x <- task("value")
${tail}}`,
      { scope: { task } },
    );
    expect(await Effect.runPromise(result.run)).toEqual({ x: "value" });
    expect(calls.sort()).toEqual(["first", "second", "value"]);
  },
);

it("returns an empty record when all parallel effects are discarded", async () => {
  const result = await execute(
    "export run = par {\n  _ <- Effect.succeed(1)\n}",
  );
  expect(await Effect.runPromise(result.run)).toEqual({});
});
