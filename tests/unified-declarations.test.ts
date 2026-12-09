import { describe, expect, it } from "vitest";
import { Effect } from "effect";
import { compileString } from "../src/compiler.js";
import { format } from "../src/formatter/index.js";

const compile = (source: string) =>
  Effect.runPromise(compileString(source, "unified.fun"));

describe("unified declaration shape", () => {
  it("compiles `error Name = { ... }` to the same tagged error as the legacy form", async () => {
    const newForm = await compile(`error UserNotFound = {\n  id: Number\n}`);
    const legacy = await compile(`error UserNotFound(id: Number)`);
    expect(newForm.typescript).toBe(legacy.typescript);
  });

  it("compiles `service Name [tag] = { ... }` to a Context.Service", async () => {
    const result = await compile(
      `service Greeter "custom/greeter" = {\n  greet: (name: String) => Effect<String>\n}`,
    );
    expect(result.typescript).toContain(
      `class Greeter extends Context.Service<Greeter, {`,
    );
    expect(result.typescript).toContain(`("custom/greeter") {}`);
  });

  it("keeps legacy forms formatting as before", () => {
    const source = `export error NotFound(id: String)\n\nexport service Greeter "greeter-v1"\n  greet: (name: String) => Effect<String>\n`;
    expect(format(source)).toBe(source);
  });

  it("formats the new forms with braces and is idempotent", () => {
    const formatted = format(
      `error NotFound = {\n  id: String\n}\nservice Greeter = {\n  greet: (name: String) => Effect<String>\n}\n`,
    );
    expect(formatted).toBe(
      `error NotFound = {\n  id: String\n}\n\nservice Greeter = {\n  greet: (name: String) => Effect<String>\n}\n`,
    );
    expect(format(formatted)).toBe(formatted);
  });

  it("reports actionable diagnostics for generic error/service declarations", async () => {
    await expect(compile(`error Box<T> = {\n  value: T\n}`)).rejects.toThrow(
      /Generic error declarations are not supported yet/,
    );
    await expect(
      compile(`service Repo<T> = {\n  get: () => Effect<T>\n}`),
    ).rejects.toThrow(/Generic service declarations are not supported yet/);
  });
});
