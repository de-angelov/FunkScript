import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { promisify } from "node:util";
import vm from "node:vm";
import { evaluateReplLine, setupReplContext } from "../src/cli/repl.js";

const exec = promisify(execFile);
const cli = path.resolve("dist/cli/index.js");
let directory: string;
let invalid: string;
let valid: string;

beforeAll(async () => {
  // Keep fixtures under the project so emitted imports resolve installed packages.
  directory = await fs.mkdtemp(path.resolve(".cli-typecheck-"));
  invalid = path.join(directory, "invalid.fun");
  valid = path.join(directory, "valid.fun");
  await fs.writeFile(
    invalid,
    'greet = (name: String) => name\nresult = greet(42)\nexport main = () => console.log("EXECUTED")\n',
  );
  await fs.writeFile(
    valid,
    'export main = () => console.log("VALID EXECUTION")\n',
  );
});
afterAll(async () => {
  await fs.rm(directory, { recursive: true, force: true });
  await Promise.all(
    ["invalid", "valid"].map((name) =>
      fs.rm(path.resolve(`.funkscript-cache/${name}.mjs`), { force: true }),
    ),
  );
});

describe("CLI static type-checking gates", () => {
  it("resolves explicit FunkScript and TypeScript imports to their named files", async () => {
    const project = await fs.mkdtemp(path.join(directory, "explicit-imports-"));
    await fs.writeFile(path.join(project, "tsconfig.json"), "{}");
    await fs.writeFile(
      path.join(project, "value.ts"),
      'export const value: string = "text";\n',
    );
    await fs.writeFile(path.join(project, "value.fun"), "export value = 42\n");
    const entry = path.join(project, "main.fun");
    await fs.writeFile(
      entry,
      'import { value as funValue } from "./value.fun"\nimport { value as tsValue } from "./value.ts"\nexport count: Number = funValue\nexport text: String = tsValue\n',
    );
    await exec(process.execPath, [cli, "check", entry], { cwd: project });
    const collision = await exec(
      process.execPath,
      [cli, "build", entry, "--outDir", "gen", "--no-check"],
      { cwd: project },
    ).catch((error) => error);
    expect(collision.code).toBe(1);
    expect(collision.stderr).toContain(
      "both compile to the same JavaScript module",
    );
    await expect(fs.stat(path.join(project, "gen"))).rejects.toThrow();
    await fs.unlink(path.join(project, "value.fun"));
    const error = await exec(process.execPath, [cli, "check", entry], {
      cwd: project,
    }).catch((error) => error);
    expect(error.code).toBe(1);
    expect(error.stderr).toContain(
      "could not be resolved to a FunkScript source",
    );
  }, 30_000);

  it("checks, builds, and runs direct FunkScript imports and re-exports", async () => {
    const project = await fs.mkdtemp(path.join(directory, "direct-imports-"));
    await fs.writeFile(path.join(project, "package.json"), '{"type":"module"}');
    await fs.writeFile(
      path.join(project, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          module: "NodeNext",
          moduleResolution: "NodeNext",
          target: "ES2022",
          jsx: "react-jsx",
          outDir: "dist",
          skipLibCheck: true,
        },
        include: ["gen/**/*"],
      }),
    );
    await fs.writeFile(path.join(project, "value.fun"), "export value = 42\n");
    await fs.writeFile(
      path.join(project, "helper.ts"),
      "export const increment = 1;\n",
    );
    await fs.writeFile(
      path.join(project, "barrel.funx"),
      'export { value } from "./value.fun"\n',
    );
    await fs.writeFile(
      path.join(project, "main.fun"),
      'import { value } from "./barrel.funx"\nimport { increment } from "./helper.ts"\nexport result = value + increment\n',
    );
    const entry = path.join(project, "main.fun");
    await exec(process.execPath, [cli, "check", entry], { cwd: project });
    await exec(process.execPath, [cli, "build", entry, "--outDir", "gen"], {
      cwd: project,
    });
    expect(
      await fs.readFile(path.join(project, "gen/main.ts"), "utf8"),
    ).toContain('"./barrel.js"');
    expect(
      await fs.readFile(path.join(project, "gen/barrel.tsx"), "utf8"),
    ).toContain('"./value.js"');
    expect(
      await fs.readFile(path.join(project, "gen/main.ts"), "utf8"),
    ).toContain('"./helper.js"');
    await fs.copyFile(
      path.join(project, "helper.ts"),
      path.join(project, "gen/helper.ts"),
    );
    await exec(process.execPath, [
      path.resolve("node_modules/typescript/bin/tsc"),
      "-p",
      project,
    ]);
    const result = await exec(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        'import { result } from "./dist/main.js"; console.log(result)',
      ],
      { cwd: project },
    );
    expect(result.stdout.trim()).toBe("43");
  }, 30_000);

  it("rejects invalid run input with a TS2345 code frame before execution", async () => {
    const error = await exec(process.execPath, [cli, "run", invalid]).catch(
      (error) => error,
    );
    expect(error.code).toBe(1);
    expect(error.stderr).toContain("TS2345");
    expect(error.stderr).toContain("result = greet(42)");
    expect(error.stderr).toContain("^^");
    expect(error.stdout).not.toContain("EXECUTED");
  }, 20_000);

  it.each([
    ["--no-check", "FILE"],
    ["FILE", "--no-check"],
  ])("allows explicit run bypass with %j", async (...args) => {
    const result = await exec(process.execPath, [
      cli,
      "run",
      ...args.map((arg) => (arg === "FILE" ? invalid : arg)),
    ]);
    expect(result.stdout).toContain("EXECUTED");
  });

  it("executes valid code after checking", async () => {
    const result = await exec(process.execPath, [cli, "run", valid]);
    expect(result.stdout).toContain("VALID EXECUTION");
  }, 20_000);

  it("checks every build input before writing output, and supports bypass", async () => {
    const output = path.join(directory, "output");
    const error = await exec(process.execPath, [
      cli,
      "build",
      valid,
      invalid,
      "--outDir",
      output,
      "--sourcemap",
    ]).catch((error) => error);
    expect(error.code).toBe(1);
    expect(error.stderr).toContain("TS2345");
    await expect(fs.stat(output)).rejects.toThrow();
    await exec(process.execPath, [
      cli,
      "build",
      invalid,
      "--outDir",
      output,
      "--no-check",
    ]);
    expect(
      await fs.readFile(path.join(output, "invalid.ts"), "utf8"),
    ).toContain("greet(42)");
  }, 20_000);

  it("checks local dependencies before running an entrypoint", async () => {
    const dependency = path.join(directory, "dependency.fun");
    const entry = path.join(directory, "entry.fun");
    await fs.writeFile(dependency, 'export count: Number = "wrong"\n');
    await fs.writeFile(
      entry,
      'import { count } from "./dependency.js"\nmain = () => console.log(count)\n',
    );
    const error = await exec(process.execPath, [cli, "run", entry]).catch(
      (error) => error,
    );
    expect(error.code).toBe(1);
    expect(error.stderr).toContain("dependency.fun");
    expect(error.stderr).toContain("TS2322");
    expect(error.stdout).toBe("");
  }, 20_000);

  it("compiles executables with --bin, preserving/adding shebang and 0755 permissions", async () => {
    const binFun = path.join(directory, "cli-tool.fun");
    const binOut = path.join(directory, "cli-tool.ts");
    await fs.writeFile(
      binFun,
      'export run = () => console.log("CLI TOOL")\nresult = run()\n',
    );

    await exec(process.execPath, [
      cli,
      "build",
      binFun,
      "--out",
      binOut,
      "--bin",
      "--no-check",
    ]);
    const content = await fs.readFile(binOut, "utf8");
    expect(content.startsWith("#!/usr/bin/env bun\n")).toBe(true);

    const stat = await fs.stat(binOut);
    // Verify executable permissions (0o755)
    expect((stat.mode & 0o111) !== 0).toBe(true);
  }, 20_000);

  it("automatically preserves line 1 shebang and marks executable on build", async () => {
    const shebangFun = path.join(directory, "script-tool.fun");
    const shebangOut = path.join(directory, "script-tool.ts");
    await fs.writeFile(
      shebangFun,
      '#!/usr/bin/env bun\nexport main = () => console.log("SHEBANG TOOL")\nresult = main()\n',
    );

    await exec(process.execPath, [
      cli,
      "build",
      shebangFun,
      "--out",
      shebangOut,
      "--no-check",
    ]);
    const content = await fs.readFile(shebangOut, "utf8");
    expect(content.startsWith("#!/usr/bin/env bun\n")).toBe(true);

    const stat = await fs.stat(shebangOut);
    expect((stat.mode & 0o111) !== 0).toBe(true);
  }, 20_000);

  it("preserves/adds shebang and executable permissions with emit --bin", async () => {
    const emitFun = path.join(directory, "emit-tool.fun");
    const emitOut = path.join(directory, "emit-tool.ts");
    await fs.writeFile(
      emitFun,
      'export greet = () => console.log("EMIT TOOL")\nresult = greet()\n',
    );

    await exec(process.execPath, [
      cli,
      "emit",
      emitFun,
      "--out",
      emitOut,
      "--bin",
    ]);
    const content = await fs.readFile(emitOut, "utf8");
    expect(content.startsWith("#!/usr/bin/env bun\n")).toBe(true);

    const stat = await fs.stat(emitOut);
    expect((stat.mode & 0o111) !== 0).toBe(true);
  }, 20_000);
});

describe("REPL static checking", () => {
  it("retains function types, rejects invalid input, and accepts subsequent valid input", async () => {
    const context = vm.createContext({});
    setupReplContext(context);
    await evaluateReplLine("greet = (name: String) => name", context);
    await expect(evaluateReplLine("greet(42)", context)).rejects.toThrow(
      "TS2345",
    );
    expect(await evaluateReplLine('greet("Ada")', context)).toBe("Ada");
    await expect(
      evaluateReplLine('count: Number = "wrong"', context),
    ).rejects.toThrow("TS2322");
    await evaluateReplLine("count = 10", context);
    await evaluateReplLine("count = 20", context);
    expect(await evaluateReplLine("count", context)).toBe(20);
    expect(await evaluateReplLine("Effect.succeed(42)", context)).toBe(42);
  }, 30_000);
});
