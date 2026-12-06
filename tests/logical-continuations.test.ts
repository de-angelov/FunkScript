import { describe, expect, it } from "vitest";
import { format } from "../src/formatter/index.js";
import { execute, typeCheck } from "./helpers/index.js";

describe("logical operator continuations", () => {
  it("parses and evaluates leading and trailing forms", async () => {
    const source = `
export a = true
export b = false
export c = true
export leading =
  a
  and b
  or c
export trailing = a and
  b or
  c
`.trim();

    const checked = await typeCheck(source, "logical.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);

    const exports = await execute(source);
    expect(exports.leading).toBe(true);
    expect(exports.trailing).toBe(true);
  });

  it("preserves and-over-or precedence across lines", async () => {
    const source = `
export a = true
export b = false
export c = false
export result =
  a
  or b
  and c
`.trim();

    const exports = await execute(source);
    expect(exports.result).toBe(true);
  });

  it("supports leading and trailing forms in match guards", async () => {
    const source = `
export classify = (value: Number) =>
  match value
    | n when n > 0
      and n < 10 => "single"
    | n when n >= 10 and
      n < 20 => "teen"
    | _ => "other"
`.trim();

    const exports = await execute(source);
    expect(exports.classify(5)).toBe("single");
    expect(exports.classify(15)).toBe("teen");
    expect(exports.classify(30)).toBe("other");
  });

  it("normalizes trailing continuations to leading style", () => {
    const once = format("export c = a and\n  b or\n  c\n");
    expect(once).toBe("export c =\n  a\n  and b\n  or c\n");
    expect(format(once)).toBe(once);
  });

  it("preserves leading continuations", () => {
    const source = "export c =\n  a\n  and b\n  or c\n";
    expect(format(source)).toBe(source);
  });
});
