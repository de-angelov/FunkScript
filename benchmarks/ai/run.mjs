import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  existsSync,
  readFileSync,
  mkdtempSync,
  writeFileSync,
  rmSync,
  renameSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { createHash } from "node:crypto";
import { tasks } from "./tasks.mjs";

const root = resolve(import.meta.dirname, "../..");
const [, , dir, ...only] = process.argv;
const name = ([id, , , kind]) => id + (kind === "jsx" ? ".funx" : ".fun");
function prompt(task) {
  return {
    file: name(task),
    prompt:
      "Write one self-contained FunkScript module exporting solve(input). Use the installed Effect library when needed. " +
      task[1],
  };
}
if (!dir || dir === "--list") {
  for (const task of tasks) console.log(JSON.stringify(prompt(task)));
  process.exit(0);
}
const next = only.includes("--next");
const ids = only.filter((id) => id !== "--next");
const selected = tasks.filter((t) => !ids.length || ids.includes(t[0]));
if (selected.length !== new Set(ids.length ? ids : tasks.map((t) => t[0])).size)
  throw Error("Unknown task ID");
const folder = resolve(dir);
if (!next) mkdirSync(folder, { recursive: true });
const version = JSON.parse(readFileSync(join(root, "package.json"))).version;
const report = join(folder, "results.json");
const metadata = join(folder, "run.json");
const runInfo = existsSync(metadata) ? JSON.parse(readFileSync(metadata)) : {};
const hash = (data) => createHash("sha256").update(data).digest("hex");
const suite = hash(JSON.stringify(tasks));
const previous = existsSync(report) ? JSON.parse(readFileSync(report)) : null;
if (previous && (previous.version !== version || previous.suite !== suite))
  throw Error(
    "Compiler version or tasks changed. Use a fresh submission directory.",
  );
const rows = new Map(previous?.results.map((r) => [r.id, r]) ?? []);
function run(script, args, timeout) {
  const p = spawnSync(
    process.execPath,
    [join(import.meta.dirname, script), ...args],
    {
      cwd: root,
      env: { ...process.env, GOMAXPROCS: "1" },
      encoding: "utf8",
      timeout,
      killSignal: "SIGKILL",
    },
  );
  if (p.error || p.status !== 0)
    throw Error(
      (p.error?.message || p.stderr || p.signal || "abnormal exit").slice(
        0,
        1200,
      ),
    );
  return p.stdout;
}
function save() {
  const results = tasks.map(([id]) => rows.get(id)).filter(Boolean);
  const first = results.map((r) => r.attempts[0]);
  const summary = {
    tasks: tasks.length,
    submitted: first.length,
    compiled: first.filter((a) => a.compiled).length,
    checked: first.filter((a) => a.checked).length,
    firstPass: first.filter((a) => a.passed).length,
    finalPass: results.filter((r) => r.attempts.at(-1)?.passed).length,
    repairs: results.reduce((n, r) => n + r.attempts.length - 1, 0),
    rawTs: first.filter((a) => a.escapes?.rawTs).length,
    runnerErrors: results.filter((r) => r.attempts.some((a) => a.runnerError))
      .length,
  };
  const tokens = results.flatMap((r) =>
    r.attempts.map((a) => runInfo.tokens?.[r.id]?.[a.attempt - 1]),
  );
  summary.tokens =
    tokens.length && tokens.every((n) => Number.isSafeInteger(n) && n >= 0)
      ? tokens.reduce((a, b) => a + b, 0)
      : null;
  writeFileSync(
    report + ".tmp",
    JSON.stringify(
      {
        version,
        suite,
        model: runInfo.model ?? null,
        condition: runInfo.condition ?? null,
        summary,
        results,
      },
      null,
      2,
    ) + "\n",
  );
  renameSync(report + ".tmp", report);
  return summary;
}
const work = mkdtempSync(join(import.meta.dirname, ".run-"));
try {
  for (const task of selected) {
    const id = task[0];
    const attempts = rows.get(id)?.attempts ?? [];
    for (let i = 1; i <= 3; i++) {
      const input = join(folder, String(i), name(task));
      const old = attempts[i - 1];
      if (
        old &&
        (!existsSync(input) || old.sha256 !== hash(readFileSync(input)))
      )
        throw Error("Keep scored attempts unchanged: " + input);
      if (old && !old.runnerError) {
        if (old.passed) break;
        continue;
      }
      if (next) {
        const last = attempts[i - 2];
        console.log(
          JSON.stringify(
            {
              ...prompt(task),
              attempt: i,
              input,
              action: existsSync(input) ? "score" : "write",
              feedback: last?.runtimeError ?? last?.errors,
            },
            null,
            2,
          ),
        );
        break;
      }
      if (!existsSync(input)) break;
      const output = join(work, id + ".mjs");
      const start = Date.now();
      const attempt = {
        attempt: i,
        sha256: hash(readFileSync(input)),
        passed: false,
      };
      try {
        Object.assign(
          attempt,
          JSON.parse(run("check.mjs", [input, output], 90000)),
        );
        if (attempt.checked) {
          if (
            !run("judge.mjs", [output, id], 12000)
              .trimEnd()
              .endsWith("BENCHMARK_OK")
          )
            throw Error("Judge exited before finishing");
          attempt.passed = true;
        }
      } catch (e) {
        if (attempt.checked) attempt.runtimeError = e.message;
        else attempt.runnerError = e.message;
      }
      attempt.ms = Date.now() - start;
      attempts[i - 1] = attempt;
      rows.set(id, { id, attempts });
      save();
      console.log(
        id,
        i,
        attempt.passed ? "PASS" : JSON.stringify(attempt).slice(0, 440),
      );
      if (attempt.passed || attempt.runnerError) break;
    }
    if (
      next &&
      !attempts.at(-1)?.passed &&
      (attempts.length < 3 || attempts.at(-1)?.runnerError)
    )
      break;
  }
  if (!next) {
    console.log(save());
    if (selected.some(([id]) => !rows.get(id)?.attempts.at(-1)?.passed))
      process.exitCode = 1;
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
