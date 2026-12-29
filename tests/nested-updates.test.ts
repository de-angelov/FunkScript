import { expect, it } from "vitest";
import { execute } from "./helpers/compiler.js";
it("preserves spreads and evaluates nested updates in source order", async () => {
  const calls: string[] = [];
  const { run, base } = await execute(
    `export base = { user: { name: "Ann" } }
export run = { ...base, ...extra(), user.name: change(), ...replace(), user.name: last() }`,
    {
      scope: {
        extra: () => {
          calls.push("extra");
          return { active: 1 };
        },
        change: () => {
          calls.push("change");
          return "Sam";
        },
        replace: () => {
          calls.push("replace");
          return { user: { name: "Pat", id: 2 } };
        },
        last: () => {
          calls.push("last");
          return "Kim";
        },
      },
    },
  );
  expect(calls).toEqual(["extra", "change", "replace", "last"]);
  expect(run).toEqual({ active: 1, user: { name: "Kim", id: 2 } });
  expect(base.user.name).toBe("Ann");
});
