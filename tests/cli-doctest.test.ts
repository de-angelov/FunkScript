import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { extractDocTestSnippets } from "../src/tooling/doc.js";
import { runDoctests } from "../src/cli/doctest.js";

const temporaryDirectories: string[] = [];

async function createProject(): Promise<string> {
  const directory = await mkdtemp(path.join(tmpdir(), "funkscript-doctest-"));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe("FunScript doctests", () => {
  it("extracts only documented funscript fences and tracks snippet lines", () => {
    const snippets = extractDocTestSnippets(`/// Example:
/// \`\`\`funscript
/// 1 + 2
/// \`\`\`
/// \`\`\`ts
/// notFunScript()
/// \`\`\`
// \`\`\`funscript
// ignored()
// \`\`\``);

    expect(snippets).toEqual([{ code: "1 + 2", line: 3 }]);
  });

  it("passes valid expressions in the documented module context", async () => {
    const directory = await createProject();
    const library = path.join(directory, "math.fun");
    const file = path.join(directory, "main.fun");
    await mkdir(path.dirname(library), { recursive: true });
    await writeFile(
      library,
      "export add = (a: Number, b: Number): Number => a + b\n",
    );
    await writeFile(
      file,
      `import { add } from "./math.fun"
/// Adds two numbers.
/// \`\`\`funscript
/// add(1, 2)
/// \`\`\`
`,
    );

    await expect(runDoctests([file], directory)).resolves.toEqual({
      count: 1,
      failures: [],
    });
  });

  it("reports invalid expressions against their source file and snippet line", async () => {
    const directory = await createProject();
    const file = path.join(directory, "broken.fun");
    await writeFile(
      file,
      `/// This example has an unresolved name.
/// \`\`\`funscript
/// missing(1)
/// \`\`\`
`,
    );

    const result = await runDoctests([file], directory);

    expect(result.count).toBe(1);
    expect(result.failures).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          file,
          line: 3,
          message: expect.stringMatching(/missing/i),
        }),
      ]),
    );
  });
});
