import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import * as Effect from "effect/Effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { extractDocTestSnippets } from "../src/tooling/doc.js";
import { runDoctests } from "../src/cli/doctest.js";
import { testCommand } from "../src/cli/test.js";

const { spawnMock } = vi.hoisted(() => ({ spawnMock: vi.fn() }));
vi.mock("node:child_process", () => ({ spawn: spawnMock }));

const temporaryDirectories: string[] = [];
const originalCwd = process.cwd();
const originalExitCode = process.exitCode;

async function createProject(): Promise<string> {
  const directory = await mkdtemp(path.join(tmpdir(), "funkscript-doctest-"));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(async () => {
  process.chdir(originalCwd);
  process.exitCode = originalExitCode;
  spawnMock.mockClear();
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe("FunkScript doctests", () => {
  it("extracts only documented funkscript fences and tracks snippet lines", () => {
    const snippets = extractDocTestSnippets(`/// Example:
/// \`\`\`funkscript
/// 1 + 2
/// \`\`\`
/// \`\`\`ts
/// notFunkScript()
/// \`\`\`
// \`\`\`funkscript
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
/// \`\`\`funkscript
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
/// \`\`\`funkscript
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

  it("runs doctests standalone and selects only positional FunkScript files", async () => {
    const directory = await createProject();
    await writeFile(
      path.join(directory, "selected.fun"),
      `/// \`\`\`funkscript
/// 1 + 2
/// \`\`\`
`,
    );
    await writeFile(
      path.join(directory, "unselected.fun"),
      `/// \`\`\`funkscript
/// missing(1)
/// \`\`\`
`,
    );
    await writeFile(
      path.join(directory, "runner-config.fun"),
      `/// \`\`\`funkscript
/// missing(2)
/// \`\`\`
`,
    );

    process.chdir(directory);
    process.exitCode = undefined;
    await Effect.runPromise(
      testCommand([
        "--doctest",
        "selected.fun",
        "--coverage",
        "--config",
        "runner-config.fun",
        "--engine",
        "invalid-runner-is-ignored",
      ]),
    );

    expect(process.exitCode).toBe(0);
    expect(spawnMock).not.toHaveBeenCalled();
  });

  it("uses project-wide discovery without file filters and keeps doctest failure authoritative", async () => {
    const directory = await createProject();
    await writeFile(
      path.join(directory, "broken.fun"),
      `/// \`\`\`funkscript
/// missing(1)
/// \`\`\`
`,
    );

    process.chdir(directory);
    process.exitCode = undefined;
    await Effect.runPromise(testCommand(["--doctest", "--engine", "bun"]));

    expect(process.exitCode).toBe(1);
    expect(spawnMock).not.toHaveBeenCalled();
  });
});
