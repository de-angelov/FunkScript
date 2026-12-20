// Bundle as a self-contained classic worker. Only the sandbox creates this worker.
import ts from "typescript";
import * as effect from "effect";
import * as pattern from "ts-pattern";
import * as mutative from "mutative";
import * as runtime from "../src/interop/runtime.ts";
import * as js from "../src/interop/js.ts";
import * as record from "../src/interop/record.ts";
import * as callback from "../src/interop/callback.ts";
import * as react from "react";
import * as jsxRuntime from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server.browser";

const modules = new Map(
  Object.entries({
    effect,
    "ts-pattern": pattern,
    mutative,
    "funkscript/runtime": runtime,
    "funkscript/js": js,
    "funkscript/record": record,
    "funkscript/callback": callback,
    react,
    "react/jsx-runtime": jsxRuntime,
  }),
);
for (const [name, value] of Object.entries(effect)) {
  modules.set("effect/" + name, value);
}

function load(name) {
  if (modules.has(name)) return modules.get(name);
  throw new Error(
    `Cannot load "${name}" in the browser playground. Use the CLI for local files and other packages.`,
  );
}

function display(value) {
  if (typeof value === "string") return value;
  if (value instanceof Error) return value.message;
  if (react.isValidElement(value)) return renderToStaticMarkup(value);
  try {
    return (
      JSON.stringify(
        value,
        (_, v) => (typeof v === "bigint" ? String(v) + "n" : v),
        2,
      ) ?? String(value)
    );
  } catch {
    return String(value);
  }
}

async function execute(source, jsx) {
  const { outputText, diagnostics } = ts.transpileModule(source, {
    fileName: jsx ? "playground.tsx" : "playground.ts",
    reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  });
  const failure = diagnostics?.find(
    (d) => d.category === ts.DiagnosticCategory.Error,
  );
  if (failure)
    throw new Error(ts.flattenDiagnosticMessageText(failure.messageText, "\n"));
  const exports = {};
  const add = (a, b) => {
    if ((typeof a === "string") !== (typeof b === "string")) {
      throw new TypeError(
        "Cannot mix a string and a non-string with '+'. Use string interpolation for text or parse the number first.",
      );
    }
    return a + b;
  };
  new Function("exports", "require", "__funkscriptAdd", outputText)(
    exports,
    load,
    add,
  );
  if (!Object.hasOwn(exports, "main")) {
    throw new Error("Add an entry point, for example: export main = 42");
  }
  const main = exports.main;
  const result = await (typeof main === "function" ? main() : main);
  return effect.Effect.isEffect(result)
    ? effect.Effect.runPromise(result)
    : result;
}

self.onmessage = async ({ data }) => {
  const send = self.postMessage.bind(self);
  let lines = 0;
  for (const kind of ["log", "info", "warn", "error", "debug"]) {
    console[kind] = (...args) => {
      if (++lines > 200) return;
      send({ kind, text: args.map(display).join(" ").slice(0, 8192) });
    };
  }
  try {
    const value = await execute(data.source, data.jsx);
    if (value !== undefined) console.log(value);
    send({ kind: "done" });
  } catch (error) {
    send({ kind: "failed", text: display(error).slice(0, 8192) });
  }
};
