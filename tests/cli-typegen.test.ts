import { afterEach, describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const CLI_PATH = path.resolve("./dist/cli/index.js");
const roots: string[] = [];

async function project() {
  const root = await mkdtemp(path.join(tmpdir(), "funkscript-typegen-"));
  roots.push(root);
  return root;
}

afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true })),
  );
});

describe("funkscript typegen CLI command", () => {
  it("generates default app views for TypeScript tooling", async () => {
    const root = await project();
    await mkdir(path.join(root, "app/routes"), { recursive: true });
    await writeFile(
      path.join(root, "app/routes/login.funx"),
      "export loader = () => 42\nexport Page = () => <div />\nexport default Page\n",
    );

    const { stdout, stderr } = await execFileAsync(
      process.execPath,
      [CLI_PATH, "typegen"],
      { cwd: root },
    );

    expect(stderr).toBe("");
    expect(stdout).toContain(
      "Generated FunkScript type views in .funkscript/types.",
    );
    expect(
      await readFile(
        path.join(root, ".funkscript/types/app/routes/login.tsx"),
        "utf8",
      ),
    ).toContain("loader");
    expect(
      await readFile(
        path.join(root, ".funkscript/types/app/routes/login.d.funx.ts"),
        "utf8",
      ),
    ).toContain("export { default }");
    expect(
      await readFile(
        path.join(root, ".funkscript/types/.funkscript-type-view.json"),
        "utf8",
      ),
    ).toContain("app/routes/login.funx");
  }, 30_000);

  it("accepts selected input directories and a custom output directory", async () => {
    const root = await project();
    await mkdir(path.join(root, "app"), { recursive: true });
    await mkdir(path.join(root, "routes"), { recursive: true });
    await writeFile(path.join(root, "app/ignored.fun"), "export value = 0\n");
    await writeFile(path.join(root, "routes/page.fun"), "export value = 1\n");

    await execFileAsync(
      process.execPath,
      [CLI_PATH, "typegen", "routes", "--outDir", ".cache/fun-types"],
      { cwd: root },
    );

    expect(
      await readFile(
        path.join(root, ".cache/fun-types/routes/page.ts"),
        "utf8",
      ),
    ).toContain("value = 1");
    await expect(
      readFile(path.join(root, ".cache/fun-types/app/ignored.ts"), "utf8"),
    ).rejects.toThrow();
  }, 30_000);

  it("rejects unknown options", async () => {
    const root = await project();
    await expect(
      execFileAsync(process.execPath, [CLI_PATH, "typegen", "--bogus"], {
        cwd: root,
      }),
    ).rejects.toMatchObject({ code: 1 });
  });
});
