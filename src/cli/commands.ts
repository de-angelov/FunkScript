export type CliCommand = {
  name: string;
  aliases?: readonly string[];
  usage: string;
  description: string;
  examples: readonly string[];
};

const commandOptions: Record<string, ReadonlySet<string>> = {
  build: new Set([
    "--target",
    "--out",
    "--outDir",
    "--sourcemap",
    "--no-check",
    "--no-ts",
    "--no-global-this",
    "--bare-pipelines",
    "--no-deep-destructure",
    "--bin",
    "--watch",
    "--engine",
    "--fast",
  ]),
  emit: new Set([
    "--out",
    "--sourcemap",
    "--no-ts",
    "--no-global-this",
    "--bare-pipelines",
    "--no-deep-destructure",
    "--bin",
  ]),
  check: new Set([
    "--idiomatic",
    "--json",
    "--sarif",
    "--warnings-as-errors",
    "--fix",
    "--no-ts",
    "--no-global-this",
    "--bare-pipelines",
    "--no-deep-destructure",
  ]),
  run: new Set([
    "--no-check",
    "--no-ts",
    "--no-global-this",
    "--bare-pipelines",
    "--no-deep-destructure",
    "--engine",
    "--fast",
  ]),
  test: new Set([
    "--watch",
    "--run",
    "--engine",
    "--coverage",
    "--ui",
    "--reporter",
    "--no-check",
    "--fast",
  ]),
  fmt: new Set(["--check", "--diff", "--stdin", "--stdin-filepath"]),
  doctor: new Set(["--json"]),
  explain: new Set(["--list", "--json"]),
  query: new Set(["--symbol", "--escapes", "--json"]),
  doc: new Set(["--outDir", "--format", "--open", "--json"]),
  clean: new Set(["--outDir", "--dry-run", "--json"]),
  lsp: new Set(["--stdio"]),
  init: new Set(["--template", "--force"]),
};

const valueOptions: Record<string, ReadonlySet<string>> = {
  build: new Set(["--target", "--out", "--outDir", "--engine"]),
  emit: new Set(["--out"]),
  fmt: new Set(["--stdin-filepath"]),
  test: new Set(["--engine", "--reporter"]),
  init: new Set(["--template"]),
  doc: new Set(["--outDir", "--format"]),
  clean: new Set(["--outDir"]),
  query: new Set(["--symbol"]),
};

export function validateCliArgs(
  command: string,
  args: string[],
): string | undefined {
  if (command === "tsc") return undefined;
  const allowed = commandOptions[command] ?? new Set<string>();
  const values = valueOptions[command] ?? new Set<string>();
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (command === "run" && arg === "--") return undefined;
    if (!arg.startsWith("-") || arg === "-") continue;
    if (!allowed.has(arg))
      return `Unknown option '${arg}' for '${command}'. Run 'funkscript ${command} --help' for usage.`;
    if (
      values.has(arg) &&
      (!args[index + 1] || args[index + 1].startsWith("-"))
    )
      return `Option '${arg}' requires a value.`;
    if (values.has(arg)) index++;
  }
  return undefined;
}

/** Canonical public CLI contract: both help output and reference docs use this data. */
export const CLI_COMMANDS: readonly CliCommand[] = [
  {
    name: "build",
    usage:
      "build <file.fun|file.funx...> [--target bun] [--out <file>] [--outDir <dir>] [--sourcemap] [--no-check] [--no-ts] [--no-global-this] [--bare-pipelines] [--no-deep-destructure] [--bin] [--watch] [--engine <auto|bun|esbuild>] [--fast]",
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
      "emit <file.fun|file.funx> [--out <file.ts|file.tsx>] [--sourcemap] [--no-ts] [--no-global-this] [--bare-pipelines] [--no-deep-destructure] [--bin]",
    description: "Compile one FunkScript file to TypeScript or TSX.",
    examples: ["funkscript emit src/main.fun --out src/main.ts --sourcemap"],
  },
  {
    name: "check",
    usage:
      "check [file.fun|file.funx...] [--fix] [--idiomatic] [--json|--sarif] [--warnings-as-errors] [--no-ts] [--no-global-this] [--bare-pipelines] [--no-deep-destructure]",
    description:
      "Statically type-check files with the TypeScript API, optionally fix formatting and pipeline styles, and emit machine-readable diagnostics.",
    examples: [
      "funkscript check examples/shapes.fun",
      "funkscript check src/ --fix",
      "funkscript check src --sarif --warnings-as-errors",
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
    name: "run",
    usage:
      "run <file.fun|file.funx> [--no-check] [--no-ts] [--no-global-this] [--bare-pipelines] [--no-deep-destructure] [--engine <auto|bun|esbuild>] [--fast] [-- arg... ]",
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
      "test [filters...] [--watch] [--run] [--engine <vitest|bun>] [--coverage] [--ui] [--reporter <name>] [--no-check] [--fast]",
    description:
      "Run unit and integration tests across FunkScript (.fun/.funx) and TypeScript modules.",
    examples: [
      "funkscript test",
      "funkscript test tests/native-funscript.test.fun",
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
      "fmt <file|directory|glob...> [--check|--diff] | fmt --stdin [--check|--diff] [--stdin-filepath <path>]",
    description:
      "Format FunkScript files, directories or globs; check formatting, show a unified diff, or format source from standard input.",
    examples: [
      "funkscript fmt 'src/**/*.fun' --diff",
      "funkscript fmt --stdin --stdin-filepath src/main.fun",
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
      "Remove generated build output and type-view directories (dist/ and .funscript/).",
    examples: [
      "funkscript clean",
      "funkscript clean --outDir build --dry-run",
      "funkscript clean --json",
    ],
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

export const renderCliReference = (
  version: string,
) => `<!-- Generated by scripts/generate-reference-docs.mjs. Do not edit directly. -->

# CLI reference

FunkScript ${version}. This page is generated from [the CLI command catalogue](../../src/cli/commands.ts).

## Commands

${CLI_COMMANDS.map((command) => {
  const aliases = command.aliases?.length
    ? `\n\nAliases: ${command.aliases.map((alias) => `\`${alias}\``).join(", ")}.`
    : "";
  const examples = command.examples
    .map((example) => `\n\n\`\`\`sh\n${example}\n\`\`\``)
    .join("");
  return `### \`funkscript ${command.name}\`\n\n\`\`\`text\nfunkscript ${command.usage}\n\`\`\`\n\n${command.description}${aliases}${examples}`;
}).join("\n\n")}
`;
