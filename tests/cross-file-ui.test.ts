import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { expect, it } from "vitest";

const cli = resolve("dist/cli/index.js");
const fixture = resolve("tests/fixtures/cross-file-ui");
const run = promisify(execFile);

it("checks and runs an Effect program with an imported tagged union and JSX view", async () => {
  const check = await run(process.execPath, [cli, "check", ".", "--json"], {
    cwd: fixture,
  });
  expect(JSON.parse(check.stdout)).toMatchObject({
    success: true,
    diagnostics: [],
  });
  const result = await run(process.execPath, [cli, "run", "main.fun"], {
    cwd: fixture,
    env: { ...process.env, FUNKSCRIPT_NO_CACHE: "1" },
  });
  const html =
    '<!DOCTYPE html><article data-slug="hello"><h1>Hello &amp; goodbye</h1></article>';
  expect(result.stdout.trim().split("\n")).toEqual([
    html,
    html,
    html,
    "{}",
    '{"bio":null}',
  ]);
});
