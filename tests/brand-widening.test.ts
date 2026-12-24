import { expect, it } from "vitest";
import { typeCheck } from "./helpers/index.js";

it("reports actual Effect brands at primitive storage and return sites", async () => {
  const result = await typeCheck(
    `import { Schema } from "effect"
export schema UserId = Int |> Schema.brand("UserId")
export schema Row = { id: UserId }
export widen = (row: Row): Number => row.id
export copy = (id: UserId) =>
  raw: Number = id
  => raw
export preserve = (id: UserId): UserId => id
export ordinary = (n: Number): Number => n
export increment = (id: UserId): Number => id + 1
export schema Public = { id: Number }
export expose = (userId: UserId): Public => ({ id: userId })`,
    "brands.fun",
    { ruleSettings: { noBrandWidening: "warning" } },
  );
  expect(
    result.diagnostics.map((d) => [d.diagnosticCode, d.category, d.line]),
  ).toEqual([
    ["FS_BRAND_WIDENING", "warning", 4],
    ["FS_BRAND_WIDENING", "warning", 6],
    ["FS_BRAND_WIDENING", "warning", 12],
  ]);
});
