import { describe, expect, it } from "vitest";
import { format } from "../src/formatter/index.js";
import { execute, typeCheck } from "./helpers/index.js";

describe("flexible indentation", () => {
  it("keeps uneven but consistent block widths in their intended scope", async () => {
    const source = `ts { declare function report(message: string): void; }
export run = (flag: Boolean) =>
   when (flag)
       report("conditional")
   report("always")
   => 1
`;
    const checked = await typeCheck(source, "indentation.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const calls: string[] = [];
    const result = await execute(source, {
      scope: { report: (s: string) => calls.push(s) },
    });
    expect(result.run(false)).toBe(1);
    expect(calls).toEqual(["always"]);
    calls.length = 0;
    expect(result.run(true)).toBe(1);
    expect(calls).toEqual(["conditional", "always"]);
    const formatted = format(source);
    const formattedCheck = await typeCheck(
      formatted,
      "formatted-indentation.fun",
    );
    expect(formattedCheck.success, formattedCheck.formattedOutput).toBe(true);
    expect(format(formatted)).toBe(formatted);
  });

  it("accepts visually aligned tabs, spaces, and tab-indented arrays", async () => {
    const source =
      "export values = () =>\n\titems = [\n\t\t1,\n\t\t2\n\t]\n    => items\n";
    const checked = await typeCheck(source, "tabbed-indentation.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const result = await execute(source);
    expect(result.values()).toEqual([1, 2]);
    const formatted = format(source);
    expect(formatted).not.toContain("\t");
    expect(format(formatted)).toBe(formatted);
  });

  it("rejects a partial dedent before it can change control flow", async () => {
    const source = `ts { declare function report(message: string): void; }
export run = (flag: Boolean) =>
  when (flag)
      report("first")
     report("second")
  => 1
`;
    const checked = await typeCheck(source, "ambiguous-indentation.fun");
    expect(checked.success).toBe(false);
    expect(checked.formattedOutput).toContain(
      "Indentation does not match an open block",
    );
  });
});
