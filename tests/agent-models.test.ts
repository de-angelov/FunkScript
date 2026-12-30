import { readFileSync } from "node:fs";
import { Option } from "effect";
import { expect, it } from "vitest";
import { execute, typeCheck } from "./helpers/index.js";

const guide = readFileSync("docs/agents.md", "utf8");
async function example(declaration: string) {
  const source = guide
    .split("```funkscript\n")
    .slice(1)
    .map((block) => block.split("```")[0] ?? "")
    .find((code) => code.includes(declaration));
  if (!source) throw new Error(`Missing guide example for ${declaration}`);
  const result = await typeCheck(source, "model.fun");
  expect(result.success, result.formattedOutput).toBe(true);
  return execute(source);
}

it("preserves the intent of profile updates in the agent guide", async () => {
  const { bioUpdate, applyBio } = await example("export bioUpdate");
  for (const previous of [Option.none(), Option.some("old")]) {
    expect(applyBio(previous, bioUpdate(undefined))).toEqual(previous);
    expect(applyBio(previous, bioUpdate(null))).toEqual(Option.none());
    for (const text of ["", "new"]) {
      expect(applyBio(previous, bioUpdate(text))).toEqual(Option.some(text));
    }
  }
});
it("handles each session and request state in the agent guide", async () => {
  const { accountLabel, articleLabel } = await example("export accountLabel");
  expect(accountLabel({ _tag: "CheckingSession" })).toBe("Checking session…");
  expect(accountLabel({ _tag: "Anonymous" })).toBe("Sign in");
  expect(
    accountLabel({
      _tag: "Authenticated",
      user: { username: "Ada" },
      token: "test",
    }),
  ).toBe("Ada");
  expect(articleLabel({ _tag: "NotAsked" })).toBe("Select an article");
  expect(articleLabel({ _tag: "Loading" })).toBe("Loading article…");
  expect(articleLabel({ _tag: "Failed", message: "Try again" })).toBe(
    "Try again",
  );
  expect(articleLabel({ _tag: "Loaded", value: { title: "Hello" } })).toBe(
    "Hello",
  );
});
