import { spawnSync } from "node:child_process";
import * as fsSync from "node:fs";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { Effect } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import { initProject, type TemplateType } from "../src/cli/init.js";

const root = path.resolve(import.meta.dirname, "..");
const hasBun =
  spawnSync("bun", ["--version"], { stdio: "ignore" }).status === 0;
let projectDir: string | undefined;

async function scaffold(template: TemplateType): Promise<string> {
  projectDir = await fs.mkdtemp(
    path.join(os.tmpdir(), "funk-init-integration-"),
  );
  await Effect.runPromise(initProject(projectDir, { template }));
  const modules = path.join(projectDir, "node_modules");
  await fs.mkdir(modules);
  for (const entry of await fs.readdir(path.join(root, "node_modules"))) {
    if (entry === ".bin" || entry === "funkscript") continue;
    await fs.symlink(
      path.join(root, "node_modules", entry),
      path.join(modules, entry),
    );
  }
  await fs.symlink(root, path.join(modules, "funkscript"));
  const bin = path.join(modules, ".bin");
  await fs.mkdir(bin);
  for (const name of ["vite", "vitest"]) {
    await fs.symlink(
      path.join(root, "node_modules", ".bin", name),
      path.join(bin, name),
    );
  }
  await fs.symlink(
    path.join(root, "dist/cli/index.js"),
    path.join(bin, "funkscript"),
  );
  return projectDir;
}

function execute(cwd: string, command: string, args: string[]) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !/^(npm_|VITEST)/i.test(key) && key !== "NODE_ENV",
    ),
  );
  const capture = fsSync.mkdtempSync(path.join(os.tmpdir(), "funk-command-"));
  const stdoutPath = path.join(capture, "stdout");
  const stderrPath = path.join(capture, "stderr");
  const stdout = fsSync.openSync(stdoutPath, "w");
  const stderr = fsSync.openSync(stderrPath, "w");
  try {
    const result = spawnSync(command, args, {
      cwd,
      env,
      timeout: 90_000,
      stdio: ["ignore", stdout, stderr],
    });
    if (result.error) throw result.error;
    return {
      status: result.status,
      stdout: fsSync.readFileSync(stdoutPath, "utf8"),
      stderr: fsSync.readFileSync(stderrPath, "utf8"),
    };
  } finally {
    fsSync.closeSync(stdout);
    fsSync.closeSync(stderr);
    fsSync.rmSync(capture, { recursive: true, force: true });
  }
}

function run(cwd: string, command: string, args: string[]): string {
  const result = execute(cwd, command, args);
  if (result.status !== 0)
    throw new Error(
      `${command} ${args.join(" ")} failed: ${result.stdout}\n${result.stderr}`,
    );
  return result.stdout;
}

afterEach(async () => {
  if (projectDir) await fs.rm(projectDir, { recursive: true, force: true });
  projectDir = undefined;
});

describe.skipIf(process.platform === "win32")("initialized projects", () => {
  it("runs, tests, formats, checks, and builds the CLI template", async () => {
    const dir = await scaffold("effect-cli");
    expect(run(dir, "npm", ["start"])).toContain(
      "Hello, World! Hello, FunkScript! Hello, Effect!",
    );
    expect(
      run(dir, "npx", ["--no-install", "funkscript", "check", "src", "tests"]),
    ).toContain("0 errors");
    run(dir, "npm", ["run", "check"]);
    const testFile = path.join(dir, "tests/main.test.fun");
    await fs.writeFile(
      testFile,
      (await fs.readFile(testFile, "utf8")).replace(
        'expect(greet("Developer")).toBe("Hello, Developer!")',
        'expect(greet("Ada")).toBe("Hello, Ada!")',
      ),
    );
    expect(
      run(dir, "npx", ["--no-install", "funkscript", "check", "src", "tests"]),
    ).toContain("0 errors");
    run(dir, "npm", ["run", "fmt"]);
    expect(run(dir, "npm", ["run", "test"])).toContain("1 passed");
    run(dir, "npm", ["run", "build"]);
  }, 120_000);

  it.each(["vite-react", "vite-solid"] as const)(
    "tests and builds the %s template",
    async (template) => {
      const dir = await scaffold(template);
      run(dir, "npm", ["run", "fmt"]);
      expect(run(dir, "npm", ["run", "test"])).toContain("1 passed");
      run(dir, "npm", ["run", "build"]);
      if (template === "vite-solid") {
        const assets = path.join(dir, "dist/assets");
        const js = (await fs.readdir(assets)).find((file) =>
          file.endsWith(".js"),
        );
        expect(js).toBeDefined();
        const bundle = await fs.readFile(path.join(assets, js!), "utf8");
        expect(bundle).toContain("FunkScript + Solid");
        expect(bundle).not.toContain("React.createElement");
      } else {
        await fs.appendFile(
          path.join(dir, "src/main.tsx"),
          '\nconst invalid: number = "not a number";\n',
        );
        const badBuild = execute(dir, "npm", ["run", "build"]);
        expect(badBuild.status).not.toBe(0);
        expect(`${badBuild.stdout}\n${badBuild.stderr}`).toContain("TS2322");
      }
    },
    120_000,
  );

  it.skipIf(!hasBun)(
    "checks, tests, and starts the Bun server template",
    async () => {
      const dir = await scaffold("bun-server");
      run(dir, "npm", ["run", "check"]);
      run(dir, "npm", ["run", "fmt"]);
      run(dir, "npm", ["run", "test"]);
      run(dir, "npm", ["run", "build"]);
      const script = `Bun.serve = (options) => { if (options.port !== 3000 || typeof options.fetch !== "function") throw new Error("bad server config"); console.log("server configured") }; const { main } = await import("./src/index.fun"); main();`;
      expect(run(dir, "bun", ["-e", script])).toContain("server configured");
    },
    120_000,
  );
});
