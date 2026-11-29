import { spawnSync } from "node:child_process";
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

function run(cwd: string, command: string, args: string[]): string {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^(npm_|VITEST)/i.test(key)),
  );
  const result = spawnSync(command, args, {
    cwd,
    env,
    encoding: "utf8",
    timeout: 90_000,
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error) throw result.error;
  if (!result.stdout && command === process.execPath)
    console.log("[DEBUG-init-audit]", {
      NODE_ENV: process.env.NODE_ENV,
      NODE_OPTIONS: process.env.NODE_OPTIONS,
      NODE_CHANNEL_FD: process.env.NODE_CHANNEL_FD,
      npm_lifecycle_event: process.env.npm_lifecycle_event,
    });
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
    run(dir, "npm", ["run", "run"]);
    expect(
      run(dir, process.execPath, [
        path.join(root, "dist/cli/index.js"),
        "run",
        "src/main.fun",
      ]),
    ).toContain("Hello, World!");
    run(dir, "npm", ["run", "check"]);
    run(dir, "npm", ["run", "fmt"]);
    run(dir, "npm", ["run", "test"]);
    run(dir, "npm", ["run", "build"]);
  }, 120_000);

  it.each(["vite-react", "vite-solid"] as const)(
    "tests and builds the %s template",
    async (template) => {
      const dir = await scaffold(template);
      run(dir, "npm", ["run", "fmt"]);
      run(dir, "npm", ["run", "test"]);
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
        const badBuild = spawnSync("npm", ["run", "build"], {
          cwd: dir,
          encoding: "utf8",
          timeout: 90_000,
        });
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
