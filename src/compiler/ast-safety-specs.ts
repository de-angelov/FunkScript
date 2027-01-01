export const PURE_DATA_CONSTRUCTORS = new Map<string, ReadonlySet<string>>([
  ["Option", new Set(["some", "none"])],
  ["Result", new Set(["succeed", "fail"])],
  ["Exit", new Set(["succeed", "fail"])],
  ["Chunk", new Set(["empty", "make"])],
  ["HashMap", new Set(["empty", "make"])],
  ["HashSet", new Set(["empty", "make"])],
]);

export const NATIVE_TIMERS = new Set([
  "setTimeout",
  "setInterval",
  "clearTimeout",
  "clearInterval",
]);

export const CONSOLE_METHODS = new Set(["log", "error", "warn", "info"]);

export type DiagnosticSpec = {
  code: string;
  message: string;
  severity: "error" | "warning";
  rationale: string;
  suggestion: string;
};

export const EXACT_MEMBER_CALL_SPECS = new Map<string, DiagnosticSpec>([
  [
    "Date.now",
    {
      code: "HIDDEN_INPUT",
      message:
        "`Date.now()` is a hidden input. Time is an Effect service; use 'Clock.currentTimeMillis' or 'DateTime.now' to make code testable.",
      severity: "error",
      rationale:
        "Time and randomness are Effect services; reading global non-deterministic APIs creates flaky tests.",
      suggestion:
        "Replace `Date.now()` with `now <- Clock.currentTimeMillis` or `DateTime.now`.",
    },
  ],
  [
    "Math.random",
    {
      code: "HIDDEN_INPUT",
      message:
        "`Math.random()` is a hidden input. Randomness is an Effect service; use 'Random.nextInt', 'Random.next', or 'Random.nextIntBetween' to make code testable.",
      severity: "error",
      rationale:
        "Randomness is an Effect service; reading global non-deterministic Math.random creates non-reproducible bugs.",
      suggestion:
        "Replace `Math.random()` with `Random.nextInt` or `Random.next` from the Effect Random service.",
    },
  ],
  [
    "performance.now",
    {
      code: "HIDDEN_INPUT",
      message:
        "`performance.now()` is a hidden input. Time is an Effect service; use 'Clock.currentTimeNanos' or 'Clock.currentTimeMillis' to make code testable.",
      severity: "error",
      rationale:
        "Time is an Effect service; use Clock to measure duration deterministically.",
      suggestion: "Replace `performance.now()` with `Clock.currentTimeNanos`.",
    },
  ],
  [
    "crypto.randomUUID",
    {
      code: "HIDDEN_INPUT",
      message:
        "`crypto.randomUUID()` is a hidden input. Randomness is an Effect service; use 'Random' or 'UUID' schemas to make code testable.",
      severity: "error",
      rationale:
        "Randomness is an Effect service; reading crypto directly creates non-reproducible states in tests.",
      suggestion: "Use Effect's Random service or validated UUID schemas.",
    },
  ],
  [
    "crypto.getRandomValues",
    {
      code: "HIDDEN_INPUT",
      message:
        "`crypto.getRandomValues()` is a hidden input. Randomness is an Effect service; use 'Random' to make code testable.",
      severity: "error",
      rationale:
        "Randomness is an Effect service; reading crypto directly creates non-reproducible states in tests.",
      suggestion: "Use Effect's Random service.",
    },
  ],
  [
    "JSON.parse",
    {
      code: "THROW",
      message:
        "`JSON.parse` is an unmanaged API that throws SyntaxError on invalid input. Use decodeJson to parse and validate JSON in an Effect.",
      severity: "error",
      rationale: "JSON.parse throws raw exceptions on malformed input.",
      suggestion: "Use `text |> decodeJson(MySchema)`.",
    },
  ],
]);

export const MEMBER_REFERENCE_HIDDEN_INPUTS = new Map<string, string>([
  [
    "Date.now",
    "`Date.now` is a hidden input. Time is an Effect service; use 'Clock.currentTimeMillis' or 'DateTime.now' to make code testable.",
  ],
  [
    "Math.random",
    "`Math.random` is a hidden input. Randomness is an Effect service; use 'Random.nextInt', 'Random.next', or 'Random.nextIntBetween' to make code testable.",
  ],
  [
    "performance.now",
    "`performance.now` is a hidden input. Time is an Effect service; use 'Clock.currentTimeNanos' or 'Clock.currentTimeMillis' to make code testable.",
  ],
]);

export function processPropertySuggestion(prop: string): string {
  switch (prop) {
    case "argv":
      return "Accept `args: Array<String>` explicitly in library functions and pass CLI args from the entrypoint (or use `@effect/cli`).";
    case "cwd":
      return "Use the Effect `Path` / `FileSystem` service or pass the working directory explicitly as a parameter.";
    case "stdin":
    case "stdout":
    case "stderr":
      return "Use Effect `Console` or `Terminal` from `@effect/platform-*`.";
    case "nextTick":
      return "Use `Effect.yieldNow` or `Effect.forkScoped`.";
    default:
      return "Use Effect services (`Config`, `Path`, `Terminal`, `Clock`) or isolate runtime-specific access inside an entry module or `ts { ... }` block.";
  }
}
