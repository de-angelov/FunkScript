import * as Effect from "effect/Effect";
import { describe, expect, it } from "vitest";
import { analyze, compileString, emit, parse } from "../src/compiler.js";

describe("CheckedProgram contract", () => {
  it("establishes an immutable semantic model before emission", async () => {
    const source = `
schema User = {
  name: String
}

export formatNames = (users: Array<User>): Array<String> =>
  users
  |> map((u) => u.name |> trim)
  |> filter((n) => n #! "")
`;

    const parsed = await Effect.runPromise(parse(source, "users.fun"));
    const checked = await Effect.runPromise(analyze(parsed));

    expect(Object.isFrozen(checked)).toBe(true);
    expect(Object.isFrozen(checked.bindings)).toBe(true);
    expect(Object.isFrozen(checked.facts)).toBe(true);
    expect(Object.isFrozen(checked.pipelines)).toBe(true);
    expect(Object.isFrozen(checked.calls)).toBe(true);
    expect(Object.isFrozen(checked.schemas)).toBe(true);

    expect(checked.facts.runtimeSchemaNames.has("User")).toBe(true);
    expect(checked.facts.bindings.has("formatNames")).toBe(true);
    expect(checked.pipelines.stageResolutions.size).toBeGreaterThan(0);

    const generated = emit(checked);
    expect(generated.targetExtension).toBe(".ts");
    expect(generated.typescript).toContain("Schema.Struct");
    expect(generated.typescript).toContain("Array.map");
    expect(generated.typescript).toContain("String.trim");
    expect(generated.typescript).toContain("Array.filter");

    const compiled = await Effect.runPromise(
      compileString(source, "users.fun", { sourcemap: false }),
    );
    expect(compiled.typescript).toBe(generated.typescript);
  });

  it("supports .funx target extension from CheckedProgram", async () => {
    const source = `
export Badge = ({ label }: { label: String }) =>
  <span>{label}</span>
`;
    const parsed = await Effect.runPromise(parse(source, "badge.funx"));
    const checked = await Effect.runPromise(analyze(parsed));
    const generated = emit(checked);

    expect(generated.targetExtension).toBe(".tsx");
    expect(generated.typescript).toContain("<span>{label}</span>");
  });

  it("populates jsInteropNullability in CheckedProgram.calls during analyze()", async () => {
    const source = `
import { Option } from "effect"

ts {
  const maybe = (b: boolean): string | null => (b ? "x" : null);
  const sure = (): string => "y";
}

export run = (b: Boolean) => effect {
  a <- js maybe(b)
  c <- js sure()
  => "{a |> Option.getOrElse(() => "none")}:{c}"
}
`;
    const parsed = await Effect.runPromise(parse(source, "js-checked.fun"));
    const checked = await Effect.runPromise(analyze(parsed));

    expect(checked.calls.jsInteropNullability?.size).toBe(2);
    const flags = Array.from(checked.calls.jsInteropNullability!.values());
    expect(flags).toContain("true");
    expect(flags).toContain("false");

    const generated = emit(checked);
    expect(generated.typescript).toContain("true)");
    expect(generated.typescript).toContain("false)");
  });
});
