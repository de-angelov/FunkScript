import { describe, expect, it } from "vitest";
import {
  COMMAND_PARSE_OPTIONS,
  hasHelpFlag,
  hasWatchFlag,
  parseCommandArgs,
  parseTestArgs,
  splitPassthroughArgs,
  tryParseCommandArgs,
} from "../src/cli/args.js";
import { CLI_COMMANDS, validateCliArgs } from "../src/cli/commands.js";
import { applyProjectPolicyFlags } from "../src/cli/policy.js";

describe("CLI parseArgs helpers", () => {
  it("splits passthrough arguments at the first `--`", () => {
    expect(splitPassthroughArgs(["src/main.fun", "--no-check"])).toEqual({
      args: ["src/main.fun", "--no-check"],
      passthrough: [],
      hasSeparator: false,
    });
    expect(
      splitPassthroughArgs([
        "--no-check",
        "src/main.fun",
        "--",
        "--help",
        "--foo",
        "bar",
      ]),
    ).toEqual({
      args: ["--no-check", "src/main.fun"],
      passthrough: ["--help", "--foo", "bar"],
      hasSeparator: true,
    });
  });

  it("validates command flags and preserves standard error messages", () => {
    expect(validateCliArgs("build", ["src/main.fun", "--outDir", "dist"])).toBe(
      undefined,
    );
    expect(validateCliArgs("build", ["src/main.fun", "--outDir=dist"])).toBe(
      undefined,
    );
    expect(
      validateCliArgs("run", ["src/main.fun", "--", "--unknown", "--flag"]),
    ).toBe(undefined);
    expect(validateCliArgs("tsc", ["--noEmit", "--strict"])).toBe(undefined);
    expect(validateCliArgs("new", ["my-app", "--template", "bun-server"])).toBe(
      undefined,
    );

    expect(validateCliArgs("check", ["--bogus"])).toBe(
      "Unknown option '--bogus' for 'check'. Run 'funkscript check --help' for usage.",
    );
    expect(validateCliArgs("build", ["--out"])).toBe(
      "Option '--out' requires a value.",
    );
    expect(validateCliArgs("build", ["--out", "--fast"])).toBe(
      "Option '--out' requires a value.",
    );
    expect(validateCliArgs("query", ["--symbol="])).toBe(
      "Option '--symbol' requires a value.",
    );
  });

  it("rejects unknown options consistently across parsed commands", () => {
    for (const { name } of CLI_COMMANDS) {
      if (name === "help" || name === "tsc") continue;
      expect(validateCliArgs(name, ["--funkscript-contract-invalid"])).toBe(
        `Unknown option '--funkscript-contract-invalid' for '${name}'. Run 'funkscript ${name} --help' for usage.`,
      );
    }
  });

  it("parses test arguments while preserving forwarded flags and positionals", () => {
    expect(
      parseTestArgs([
        "tests/a.test.fun",
        "--watch",
        "--engine",
        "vitest",
        "--reporter=dot",
        "--coverage",
        "--fast",
        "--no-check",
        "--",
        "-t",
        "adds",
      ]),
    ).toEqual({
      isDoctest: false,
      doctestFiles: ["tests/a.test.fun"],
      isWatch: true,
      engine: "vitest",
      isFast: true,
      forwardArgs: [
        "tests/a.test.fun",
        "--reporter=dot",
        "--coverage",
        "--",
        "-t",
        "adds",
      ],
    });
  });

  it("consumes --doctest instead of forwarding it to the test runner", () => {
    expect(
      parseTestArgs(["--doctest", "--run", "tests/example.test.fun"]),
    ).toEqual({
      isDoctest: true,
      doctestFiles: ["tests/example.test.fun"],
      isWatch: false,
      engine: undefined,
      isFast: false,
      forwardArgs: ["--run", "tests/example.test.fun"],
    });
  });

  it("uses only positional FunkScript files as doctest filters", () => {
    expect(
      parseTestArgs([
        "--doctest",
        "--reporter",
        "dot",
        "--coverage",
        "src/example.funx",
        "--config",
        "runner-config.fun",
        "--",
        "passthrough.fun",
      ]).doctestFiles,
    ).toEqual(["src/example.funx"]);
  });

  it("detects help and watch flags cleanly without intercepting passthrough args", () => {
    expect(hasHelpFlag(["--help"])).toBe(true);
    expect(hasHelpFlag(["-h"])).toBe(true);
    expect(hasHelpFlag(["src/main.fun", "--", "--help"])).toBe(false);

    expect(hasWatchFlag(["--noEmit", "-w"], true)).toBe(true);
    expect(hasWatchFlag(["--watch"])).toBe(true);
    expect(hasWatchFlag(["--noEmit"])).toBe(false);
  });

  it("injects project policy flags before `--` passthrough", () => {
    expect(
      applyProjectPolicyFlags(["src/main.fun", "--", "--verbose"], {
        noTs: true,
        noGlobalThis: true,
      }),
    ).toEqual([
      "src/main.fun",
      "--no-ts",
      "--no-global-this",
      "--",
      "--verbose",
    ]);

    expect(
      applyProjectPolicyFlags(["src/main.fun", "--no-ts"], {
        noTs: true,
        barePipelines: true,
      }),
    ).toEqual(["src/main.fun", "--no-ts", "--bare-pipelines"]);
  });

  it("returns typed command values from parseCommandArgs and tryParseCommandArgs", () => {
    const build = parseCommandArgs(
      ["src/main.fun", "--outDir=out", "--sourcemap", "--no-ts"],
      COMMAND_PARSE_OPTIONS.build,
    );
    expect(build.positionals).toEqual(["src/main.fun"]);
    expect(build.values.outDir).toBe("out");
    expect(build.values.sourcemap).toBe(true);
    expect(build.values["no-ts"]).toBe(true);

    const bad = tryParseCommandArgs(
      "clean",
      ["--outDir", ""],
      COMMAND_PARSE_OPTIONS.clean,
    );
    expect(bad).toEqual({
      ok: false,
      error: "Option '--outDir' requires a value.",
    });
  });
});
