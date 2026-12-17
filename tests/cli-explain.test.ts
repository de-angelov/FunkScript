import { describe, it, expect } from "vitest";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import * as path from "node:path";

const execFileAsync = promisify(execFile);
const binPath = path.resolve(__dirname, "../dist/cli/index.js");

describe("funkscript explain CLI", () => {
  it("shows an overview catalogue when invoked without arguments", async () => {
    const { stdout } = await execFileAsync("node", [binPath, "explain"]);
    expect(stdout).toContain("FunkScript Language Reference");
    expect(stdout).toContain("Keywords & Control Flow:");
    expect(stdout).toContain("service");
    expect(stdout).toContain("effect");
    expect(stdout).toContain("schema");
    expect(stdout).toContain("Run 'funkscript explain <topic>'");
  });

  it("lists all items when --list is passed", async () => {
    const { stdout } = await execFileAsync("node", [
      binPath,
      "explain",
      "--list",
    ]);
    expect(stdout).toContain("FunkScript Language Reference");
    expect(stdout).toContain("Effect Ecosystem:");
    expect(stdout).toContain("Effect");
    expect(stdout).toContain("Layer");
    expect(stdout).toContain("Context");
    expect(stdout).toContain("Diagnostics:");
    expect(stdout).toContain("FS_UNHANDLED_ERROR");
  });

  it("explains a specific keyword with signature and snippet", async () => {
    const { stdout } = await execFileAsync("node", [
      binPath,
      "explain",
      "effect",
    ]);
    expect(stdout).toContain("effect (keyword)");
    expect(stdout).toContain("Signature:");
    expect(stdout).toContain("Description:");
    expect(stdout).toContain("Example:");
    expect(stdout).toContain("See also:");
  });

  it("includes linked language comparisons in human-readable and JSON output", async () => {
    const { stdout } = await execFileAsync("node", [
      binPath,
      "explain",
      "match",
    ]);
    expect(stdout).toContain("Similar constructs in other languages:");
    expect(stdout).toContain("Rust: match shape");
    expect(stdout).toContain(
      "https://doc.rust-lang.org/book/ch06-02-match.html",
    );

    const { stdout: json } = await execFileAsync("node", [
      binPath,
      "explain",
      "match",
      "--json",
    ]);
    expect(JSON.parse(json).comparisons).toContainEqual(
      expect.objectContaining({
        language: "Rust",
        url: expect.stringContaining("rust-lang.org"),
      }),
    );
  });

  it("explains schema variant constructor", async () => {
    const { stdout } = await execFileAsync("node", [
      binPath,
      "explain",
      "variant",
    ]);
    expect(stdout).toContain("variant (keyword)");
    expect(stdout).toContain("schema TypeName =");
  });

  it("outputs JSON when --json is provided for a topic", async () => {
    const { stdout } = await execFileAsync("node", [
      binPath,
      "explain",
      "match",
      "--json",
    ]);
    const parsed = JSON.parse(stdout);
    expect(parsed.name).toBe("match");
    expect(parsed.category).toBe("keyword");
    expect(parsed.signature).toBeDefined();
    expect(parsed.snippet).toBeDefined();
  });

  it("outputs JSON catalogue when --list --json is provided", async () => {
    const { stdout } = await execFileAsync("node", [
      binPath,
      "explain",
      "--list",
      "--json",
    ]);
    const parsed = JSON.parse(stdout);
    expect(parsed.effect).toBeDefined();
    expect(parsed.schema).toBeDefined();
    expect(parsed.service).toBeDefined();
    expect(parsed.diagnostics).toContainEqual(
      expect.objectContaining({ code: "FS_UNHANDLED_ERROR" }),
    );
  });

  it("explains stable and legacy diagnostic codes", async () => {
    const { stdout } = await execFileAsync("node", [
      binPath,
      "explain",
      "FS_UNHANDLED_ERROR",
    ]);
    expect(stdout).toContain("FS_UNHANDLED_ERROR");
    expect(stdout).toContain("Explanation:");
    expect(stdout).toContain("Suggested action:");

    const { stdout: json } = await execFileAsync("node", [
      binPath,
      "explain",
      "FS_LEXER",
      "--json",
    ]);
    expect(JSON.parse(json)).toMatchObject({
      code: "FS_LEXER",
      stableCode: "FS_SYNTAX",
      funCode: "FUN_PARSE_ERROR",
    });
  });

  it("reports unknown topics and suggests similar names", async () => {
    let error: any;
    try {
      await execFileAsync("node", [binPath, "explain", "effct"]);
    } catch (err) {
      error = err;
    }
    expect(error).toBeDefined();
    expect(error.code).toBe(1);
    expect(error.stderr).toContain("Unknown topic 'effct'");
    expect(error.stderr).toContain("Did you mean: effect");
  });
});
