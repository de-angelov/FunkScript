import { describe, expect, it } from "vitest";
import { format } from "../src/formatter/index.js";
import { execute, typeCheck } from "./helpers/index.js";

const source = `
export add = (n: Number) => n + 1
export sum = 1 +
  2
export piped = sum |>
  add
export text = "abc"
export size =
  text
  .length
export grouped = (
  2
  * 3
)
export array = [
  1
  2
]
export record = ({
  a: 1
  b: 2
})
export compared = 1 <
  2
`.trim();

describe("layout continuations", () => {
  it("parses trailing, leading, grouped, and newline-separated forms", async () => {
    const checked = await typeCheck(source);
    expect(checked.success, checked.formattedOutput).toBe(true);

    const exports = await execute(source);
    expect(exports.sum).toBe(3);
    expect(exports.piped).toBe(4);
    expect(exports.size).toBe(3);
    expect(exports.grouped).toBe(6);
    expect(exports.array).toEqual([1, 2]);
    expect(exports.record).toEqual({ a: 1, b: 2 });
    expect(exports.compared).toBe(true);
  });

  it("formats continuation forms idempotently", () => {
    const once = format(source);
    expect(format(once)).toBe(once);
  });

  it("dedents before attaching a leading continuation to the outer expression", async () => {
    const nested = `
export mapped =
  match 1
    | 1 => 2
    | _ => 3
  |> (n: Number) => n + 1
`.trim();

    const checked = await typeCheck(nested);
    expect(checked.success, checked.formattedOutput).toBe(true);

    const exports = await execute(nested);
    expect(exports.mapped).toBe(3);
  });
});
