import { expect, it } from "vitest";
import { execute, expectNoDiagnostics } from "./helpers/compiler.js";

it("keeps outer values visible in a mut pipeline even when names match generated parameters", async () => {
  const source = `__mutInput = "outer"
__mutInput1 = "!"
export items = ["first"]
export updated = items |> mut (draft) =>
  draft.push(__mutInput + __mutInput1)
  draft`;
  const { items, updated } = await execute(source);
  expect(updated).toEqual(["first", "outer!"]);
  expect(items).toEqual(["first"]);
  await expectNoDiagnostics(source, "mut-capture.fun");
});
