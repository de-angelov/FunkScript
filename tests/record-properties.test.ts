import { expect, it } from "vitest";
import { format } from "../src/formatter/index.js";
import { execute } from "./helpers/compiler.js";

it("matches immutable record updates for every sequence of three writes and spreads", async () => {
  const initial = { user: { id: 0, score: 0 }, active: false };
  const operations = [
    "user.score: draft",
    "user.id: draft_",
    "...replacement",
    "...flags",
  ];
  const declarations = [
    "export base = { user: { id: 0, score: 0 }, active: false }",
    "export replacement = { user: { id: 7, score: 9 } }",
    "flags = { active: true }",
    "draft = 42",
    "draft_ = 12",
  ];
  const expected: Record<string, typeof initial> = {};
  // Compile one module so the exhaustive cases share compiler setup.
  for (const a of operations)
    for (const b of operations)
      for (const c of operations) {
        const steps = [a, b, c];
        const name =
          "case" + steps.map((step) => operations.indexOf(step)).join("");
        declarations.push(`export ${name} = { ...base, ${steps.join(", ")} }`);
        let value = initial;
        for (const step of steps) {
          switch (step) {
            case "user.score: draft":
              value = { ...value, user: { ...value.user, score: 42 } };
              break;
            case "user.id: draft_":
              value = { ...value, user: { ...value.user, id: 12 } };
              break;
            case "...replacement":
              value = { ...value, user: { id: 7, score: 9 } };
              break;
            case "...flags":
              value = { ...value, active: true };
              break;
          }
        }
        expected[name] = value;
      }
  const source = declarations.join("\n");
  const formatted = format(source);
  expect(format(formatted)).toBe(formatted);
  for (const program of new Set([source, formatted])) {
    expect(await execute(program)).toEqual({
      base: initial,
      replacement: { user: { id: 7, score: 9 } },
      ...expected,
    });
  }
});
