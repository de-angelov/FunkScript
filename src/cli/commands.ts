import {
  resolveCommandParseOptions,
  splitPassthroughArgs,
  tryParseCommandArgs,
} from "./args.js";

export type CliCommand = {
  name: string;
  aliases?: readonly string[];
  usage: string;
  description: string;
  examples: readonly string[];
};

export function validateCliArgs(
  command: string,
  args: string[],
): string | undefined {
  if (command === "tsc") return undefined;
  const targetArgs = command === "run" ? splitPassthroughArgs(args).args : args;
  const parsed = tryParseCommandArgs(
    command,
    targetArgs,
    resolveCommandParseOptions(command),
  );
  if (!parsed.ok) return parsed.error;
  if (command === "config") {
    const [action] = parsed.positionals;
    if (
      parsed.positionals.length !== 1 ||
      (action !== "show" && action !== "rules") ||
      (action === "rules" && !parsed.values.file)
    ) {
      return "Usage: funkscript config show [--file <path>] [--json] or funkscript config rules --file <path> [--json]";
    }
  }
  return undefined;
}

/** Canonical public CLI contract: both help output and reference docs use this data. */
export const CLI_COMMANDS: readonly CliCommand[] = [
  {
    name: "build",
    usage:
      "build <file.fun|file.funx...> [--target bun] [--out <file>] [--outDir <dir>] [--sourcemap] [--no-check] [--no-ts] [--no-global-this] [--bare-pipelines] [--max-destructure-depth <n>] [--bin] [--watch] [--engine <auto|bun|esbuild>] [--fast]",
    description:
      "Build FunkScript files to TypeScript or TSX in dist/ by default, or bundle one entry and its local modules as a Bun executable.",
    examples: [
      "funkscript build src/Button.funx --sourcemap",
      "funkscript build src/cli/bin.fun --target bun --out dist/cli/bin.js",
    ],
  },
  {
    name: "emit",
    usage:
      "emit <file.fun|file.funx> [--out <file.ts|file.tsx>] [--sourcemap] [--no-ts] [--no-global-this] [--bare-pipelines] [--max-destructure-depth <n>] [--bin]",
    description: "Compile one FunkScript file to TypeScript or TSX.",
    examples: ["funkscript emit src/main.fun --out src/main.ts --sourcemap"],
  },
  {
    name: "check",
    usage:
      "check [file.fun|file.funx...] [--fix] [--watch] [--idiomatic] [--json|--sarif] [--warnings-as-errors] [--against <git-ref>] [--accept-change <id>] [--no-ts] [--no-global-this] [--bare-pipelines] [--max-destructure-depth <n>]",
    description:
      "Statically type-check files with the TypeScript API, optionally fix formatting and pipeline styles, watch for changes with a warm checker session, and emit machine-readable diagnostics.",
    examples: [
      "funkscript check examples/shapes.fun",
      "funkscript check src/ --fix",
      "funkscript check src --watch",
      "funkscript check src --sarif --warnings-as-errors",
      "funkscript check src --against origin/main --json",
    ],
  },
  {
    name: "tsc",
    usage: "tsc [TypeScript options]",
    description:
      "Run the project's TypeScript compiler and map type-view diagnostics to FunkScript sources.",
    examples: ["funkscript tsc --noEmit"],
  },
  {
    name: "typegen",
    usage: "typegen [files or directories...] [--outDir <dir>]",
    description:
      "Generate TypeScript views of FunkScript files for TypeScript and framework tooling outside Vite; defaults to app/ and .funkscript/types/.",
    examples: [
      "funkscript typegen",
      "funkscript typegen app",
      "funkscript typegen app tests --outDir .cache/fun-types",
    ],
  },
  {
    name: "run",
    usage:
      "run <file.fun|file.funx> [--no-check] [--no-ts] [--no-global-this] [--bare-pipelines] [--max-destructure-depth <n>] [--engine <auto|bun|esbuild>] [--fast] [-- arg... ]",
    description:
      "Bundle and run a FunkScript program and its local imports with Node.js.",
    examples: [
      "funkscript run examples/hello.fun",
      "funkscript run src/main.fun -- --verbose",
    ],
  },
  {
    name: "test",
    usage:
      "test [filters...] [--doctest] [--watch] [--run] [--engine <vitest|bun>] [--coverage] [--ui] [--reporter <name>] [--no-check] [--fast]",
    description:
      "Run unit and integration tests across FunkScript (.fun/.funx) and TypeScript modules; --doctest instead checks documented FunkScript expressions and exits without starting Vitest or Bun.",
    examples: [
      "funkscript test",
      "funkscript test tests/native-funkscript.test.fun",
      "funkscript test --doctest",
      "funkscript test --doctest src/math.fun",
      "funkscript test --watch",
      "funkscript test --engine bun",
    ],
  },
  {
    name: "init",
    aliases: ["new"],
    usage: "init [directory] [--template <template>] [--force]",
    description:
      "Scaffold a new FunkScript project with configured scripts, dependencies, and examples.",
    examples: [
      "funkscript init my-app",
      "funkscript init my-server --template bun-server",
      "funkscript init my-ui --template vite-react",
      "funkscript init --template vite-solid",
    ],
  },
  {
    name: "repl",
    usage: "repl",
    description: "Start the interactive REPL.",
    examples: ["funkscript repl"],
  },
  {
    name: "lsp",
    usage: "lsp [--stdio]",
    description: "Start the Language Server Protocol server.",
    examples: ["funkscript lsp --stdio"],
  },
  {
    name: "fmt",
    usage:
      "fmt <file|directory|glob...> [--check|--diff] [--explain-pipelines] | fmt --stdin [--check|--diff] [--stdin-filepath <path>] [--explain-pipelines]",
    description:
      "Format FunkScript files, directories or globs; check formatting, show a unified diff, or format source from standard input.",
    examples: [
      "funkscript fmt 'src/**/*.fun' --diff",
      "funkscript fmt --stdin --stdin-filepath src/main.fun",
    ],
  },
  {
    name: "config",
    usage:
      "config show [--file <path>] [--json] | config rules --file <path> [--json]",
    description:
      "Show effective configuration or file-specific authoring rules and fixes.",
    examples: [
      "funkscript config show",
      "funkscript config show --json",
      "funkscript config rules --file src/main.fun --json",
    ],
  },
  {
    name: "doctor",
    usage: "doctor [--json]",
    description: "Check project prerequisites and FunkScript configuration.",
    examples: ["funkscript doctor --json"],
  },
  {
    name: "explain",
    usage: "explain [topic] [--list] [--json]",
    description:
      "Display reference documentation, syntax, and examples for a language keyword, construct, effect, or operator.",
    examples: [
      "funkscript explain",
      "funkscript explain effect",
      "funkscript explain match",
      "funkscript explain schema",
      "funkscript explain --list",
    ],
  },
  {
    name: "doc",
    usage:
      "doc [files or directories...] [--outDir <dir>] [--format <html|markdown|json>] [--open] [--json]",
    description:
      "Generate documentation and interactive API reference from FunkScript source files and doc comments.",
    examples: [
      "funkscript doc",
      "funkscript doc src/ --outDir docs/html",
      "funkscript doc --format markdown --outDir docs",
      "funkscript doc --open",
    ],
  },
  {
    name: "query",
    usage:
      "query [files or directories...] [--symbol <name>] [--escapes] [--json]",
    description:
      "Inspect resolved types, Effect<A, E, R> channels, typed holes, or AST escape hatches.",
    examples: [
      "funkscript query examples/greeter-service.fun --json",
      "funkscript query examples/shapes.fun --escapes",
    ],
  },
  {
    name: "pipeline-style",
    usage: "pipeline-style <bare|qualified> <file or directory...>",
    description: "Convert pipeline stages while preserving compiler output.",
    examples: ["funkscript pipeline-style bare src/"],
  },
  {
    name: "clean",
    usage: "clean [--outDir <dir>] [--dry-run] [--json]",
    description:
      "Remove generated build output, type-view and cache directories (dist/, .funkscript/ and .funkscript-cache/).",
    examples: [
      "funkscript clean",
      "funkscript clean --outDir build --dry-run",
      "funkscript clean --json",
    ],
  },
  {
    name: "help",
    usage: "help [command]",
    description: "Show the command overview or per-command usage and examples.",
    examples: ["funkscript help", "funkscript help check"],
  },
  {
    name: "version",
    aliases: ["-v", "--version"],
    usage: "version",
    description: "Display the FunkScript version.",
    examples: ["funkscript version"],
  },
];

const commandLines = () =>
  CLI_COMMANDS.map(
    (command) =>
      `  funkscript ${command.usage}`.padEnd(104) + command.description,
  ).join("\n");

export const renderCliHelp = (version: string, commandName?: string) => {
  if (commandName) {
    const command = CLI_COMMANDS.find(
      (item) =>
        item.name === commandName || item.aliases?.includes(commandName),
    );
    if (!command)
      return `Unknown command '${commandName}'. Run 'funkscript --help' to see available commands.`;
    return `FunkScript ${version}\n\nUsage:\n  funkscript ${command.usage}\n\n${command.description}\n\nExamples:\n${command.examples.map((example) => `  ${example}`).join("\n")}\n`;
  }
  return `
FunkScript ${version} — A functional notation for TypeScript and Effect

Usage:
${commandLines()}

Examples:
${CLI_COMMANDS.flatMap((command) => command.examples)
  .map((example) => `  ${example}`)
  .join("\n")}

Development server, preview, and package add wrappers (dev/preview/add) are not currently available.
Use standard project tools such as Vite, Vitest, and npm/pnpm/Bun directly.
`;
};

const FLAG_DESCRIPTIONS: Record<string, string> = {
  target: "Choose the build target (for example `bun`).",
  out: "Write generated output to a file.",
  outDir: "Write output to a directory.",
  engine: "Select the runner or bundler engine.",
  sourcemap: "Emit source maps for generated files.",
  "no-check": "Skip static checking before running or building.",
  bin: "Emit an executable entry with a shebang.",
  watch: "Keep running and react to file changes.",
  fast: "Use the fast compilation path.",
  against: "Compare exported types, error channels and escapes with a Git ref.",
  "accept-change": "Acknowledge a `--against` change ID.",
  idiomatic: "Run idiomatic FunkScript checks.",
  json: "Emit machine-readable JSON output.",
  sarif: "Emit SARIF diagnostics.",
  "warnings-as-errors": "Treat warnings as errors.",
  fix: "Apply formatting and safe pipeline fixes.",
  doctest: "Check documented `///` examples instead of test files.",
  run: "Run tests once instead of staying in watch mode.",
  coverage: "Enable test coverage reporting.",
  ui: "Open the test runner UI.",
  reporter: "Choose the test reporter.",
  check: "Check formatting without writing files.",
  diff: "Show a unified formatting diff.",
  "explain-pipelines": "Explain pipeline resolution changes.",
  stdin: "Read source from standard input.",
  "stdin-filepath": "Set the filename for `--stdin` input.",
  file: "Resolve configuration for one file.",
  list: "List available topics.",
  symbol: "Inspect one symbol.",
  escapes: "List raw TypeScript and `js` escapes.",
  format: "Choose `html`, `markdown` or `json` output.",
  open: "Open generated documentation in a browser.",
  "dry-run": "List files that would be removed.",
  stdio: "Use standard input/output transport.",
  template: "Choose the starter template.",
  force: "Overwrite a non-empty directory.",
  "no-ts": "Reject TypeScript and AssemblyScript escapes.",
  "no-global-this": "Reject `globalThis` access.",
  "bare-pipelines": "Require bare pipeline stages where companions are proven.",
  "max-destructure-depth": "Limit destructuring depth to 1 through 10 levels.",
};

const renderFlagTable = (commandName: string): string => {
  const options = resolveCommandParseOptions(commandName);
  const rows = Object.entries(options).map(([name, option]) => {
    const description = FLAG_DESCRIPTIONS[name];
    if (!description) {
      throw new Error(`Missing CLI reference flag description for --${name}`);
    }
    const value = option.type === "string" ? " <value>" : "";
    return `| \`--${name}${value}\` | ${description} |`;
  });
  if (rows.length === 0) return "";
  return `\n\n| Flag | Purpose |\n| --- | --- |\n${rows.join("\n")}`;
};

export const renderCliReference = (
  version: string,
) => `<!-- Generated by scripts/generate-reference-docs.mjs. Do not edit directly. -->

# CLI reference

FunkScript ${version}. This page is generated from [the CLI command catalogue](../../src/cli/commands.ts).

## Command index

${CLI_COMMANDS.map((command) => `- [\`funkscript ${command.name}\`](#funkscript-${command.name}) — ${command.description}`).join("\n")}

## Commands

${CLI_COMMANDS.map((command) => {
  const aliases = command.aliases?.length
    ? `\n\nAliases: ${command.aliases.map((alias) => `\`${alias}\``).join(", ")}.`
    : "";
  const flags = renderFlagTable(command.name);
  const examples = command.examples
    .map((example) => `\n\n\`\`\`sh\n${example}\n\`\`\``)
    .join("");
  return `### \`funkscript ${command.name}\`\n\n\`\`\`text\nfunkscript ${command.usage}\n\`\`\`\n\n${command.description}${flags}${aliases}${examples}`;
}).join("\n\n")}
`;
