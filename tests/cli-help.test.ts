import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const CLI_PATH = new URL("../dist/cli/index.js", import.meta.url).pathname;
const CLI_DOCS = new URL("../docs/reference/cli.md", import.meta.url);

const runCli = (...args: string[]) =>
  execFileSync(process.execPath, [CLI_PATH, ...args], { encoding: "utf8" });

describe("CLI help contract", () => {
  it("lists the commands implemented by dispatch", () => {
    const help = runCli("--help");
    const docs = readFileSync(CLI_DOCS, "utf8");

    for (const command of [
      "build",
      "emit",
      "check",
      "run",
      "repl",
      "lsp",
      "fmt",
      "help",
      "version",
    ]) {
      expect(help).toContain(`funkscript ${command}`);
      expect(docs).toContain(`\`funkscript ${command}`);
    }
  });

  it("shows per-command help through the help command", () => {
    const output = runCli("help", "check");
    expect(output).toContain("funkscript check");
    expect(output).toContain("Statically type-check files");
  });

  it("clearly marks planned wrappers as unavailable", () => {
    const help = runCli("--help");

    expect(help).toContain("not currently available");
    for (const command of ["new", "dev", "preview", "add"]) {
      expect(help).not.toMatch(
        new RegExp(`^\\s*funkscript ${command}(?:\\s|$)`, "m"),
      );
    }
  });

  it("prints help for an unknown command instead of dispatching it", () => {
    expect(runCli("unknown-command")).toContain("Usage:");
  });

  it("reports the version declared in package.json", () => {
    const { version } = JSON.parse(
      readFileSync(new URL("../package.json", import.meta.url), "utf8"),
    );
    expect(runCli("--version").trim()).toBe(`funkscript ${version}`);
    expect(runCli("--help")).toContain(`FunkScript ${version}`);
  });
});
