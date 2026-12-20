import { describe, expect, it } from "vitest";
import { Effect } from "effect";
import { compileString } from "../src/compiler.js";
import { typeCheckSource } from "../src/compiler/check.js";
import { validateFunkScript } from "../src/lsp/server.js";

const filename = `${process.cwd()}/pipeline-resolution-regressions.fun`;

async function checkCompiles(source: string, file = filename) {
  const compiled = await Effect.runPromise(
    compileString(source, file, { sourcemap: false }),
  );
  const checked = await Effect.runPromise(typeCheckSource(source, file));
  expect(checked.success, checked.formattedOutput).toBe(true);
  return compiled;
}

describe("pipeline companion resolution regressions", () => {
  it("resolves branded primitive intersections to their companion", async () => {
    const source = `import { Schema } from "effect"
schema Password = String |> Schema.brand("Password")
schema Count = Number |> Schema.brand("Count")
export splitPassword = (p: Password) => p |> split(":")
export nextCount = (n: Count) => n |> increment`;
    const compiled = await checkCompiles(source);
    expect(compiled.typescript).toContain('String.split(":")');
    expect(compiled.typescript).toContain("Number.increment");
  });

  it("resolves Effect-subtype receivers such as SQL Statement to Effect", async () => {
    const source = `import { SqlClient } from "effect/sql"
export mapSql = (sql: SqlClient.SqlClient) => sql\`SELECT 1\` |> mapError(() => "x")`;
    const compiled = await Effect.runPromise(
      compileString(source, filename, { sourcemap: false }),
    );
    expect(compiled.typescript).toContain("Effect.mapError");
  });

  it("resolves bare pipeline stages before numeric comparison validation", async () => {
    const source = `export small = (text: String) => match
  | (text |> length) < 8 => true
  | _ => false`;
    const compiled = await checkCompiles(source);
    expect(compiled.typescript).toContain("String.length");
    expect(validateFunkScript(source, `file://${filename}`)).toEqual([]);
  });

  it("resolves bare pipeline stages before string and boolean validation", async () => {
    const stringSource = `export display = (text: String) => "{text |> trim}"`;
    const stringCompiled = await checkCompiles(stringSource);
    expect(stringCompiled.typescript).toContain("String.trim");
    expect(validateFunkScript(stringSource, `file://${filename}`)).toEqual([]);

    const booleanSource = `export populated = (text: String) => (text |> isEmpty) and (text |> isNonEmpty)`;
    // isEmpty/isNonEmpty are boolean predicates, so this source is well-typed.
    const booleanCompiled = await Effect.runPromise(
      compileString(booleanSource, filename, { sourcemap: false }),
    );
    expect(booleanCompiled.typescript).toContain("String.isEmpty");
    expect(booleanCompiled.typescript).toContain("String.isNonEmpty");
    expect(validateFunkScript(booleanSource, `file://${filename}`)).toEqual([]);
  });
});
