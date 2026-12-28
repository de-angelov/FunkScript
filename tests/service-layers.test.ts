import { Effect, Layer, Ref } from "effect";
import { describe, expect, it } from "vitest";
import { typeCheckVirtualFiles } from "../src/compiler/check.js";
import { format } from "../src/formatter/index.js";
import { execute, expectCompileError, typeCheck } from "./helpers/index.js";

const greeter = `export service Greeter = {
  greet: (name: String) => Effect<String>
}
`;

describe("service layer expressions", () => {
  it("infers a ready implementation and builds a usable layer", async () => {
    const source = `import { Effect } from "effect"
${greeter}
export live = Greeter {
  greet: (name) => Effect.succeed("Hello, {name}!")
}
export main = effect {
  message <- Greeter.greet("Ada")
  => message
} |> provide(live)`;
    const checked = await typeCheck(source, "service-layer.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const { main } = await execute(source, {
      scope: { $funkscriptServiceLayer: Layer },
    });
    await expect(Effect.runPromise(main)).resolves.toBe("Hello, Ada!");
  });

  it("matches raw optional fields in a direct service implementation", async () => {
    const source = `import { Effect } from "effect"
schema Patch = { title: JSNullish<String> }
service Articles = {
  update: (patch: Patch) => Effect<String>
}
live = Articles {
  update: (fields) =>
    effect {
      title <- match fields.title
        | Some(text) => Effect.succeed(text)
        | None(Null) => Effect.succeed("clear")
        | None(Undefined) => Effect.succeed("keep")
      => title
    }
}
export update = (patch: Patch) =>
  effect {
    => result <- Articles.update(patch)
  } |> provide(live)`;
    const { update } = await execute(source, {
      scope: { $funkscriptServiceLayer: Layer },
    });
    for (const [patch, expected] of [
      [{ title: "new" }, "new"],
      [{ title: "" }, ""],
      [{ title: null }, "clear"],
      [{ title: undefined }, "keep"],
      [{}, "keep"],
    ] as const) {
      await expect(Effect.runPromise(update(patch))).resolves.toBe(expected);
    }
  });

  it("respects explicit callback types and shadowing inside service methods", async () => {
    const source = `schema Patch = { title: JSNullish<String> }
service Articles = { update: (patch: Patch) => Effect<String> }
live = Articles {
  update: (fields) =>
    match fields.title
      | Some(text) => Effect.succeed(text)
      | None(Null) => Effect.succeed("clear")
      | None(Undefined) => Effect.succeed("keep")
}`;
    for (const params of [
      "(fields: Unknown)",
      "(fields) => (fields: Unknown)",
    ]) {
      await expectCompileError(
        source.replace("(fields)", params),
        /statically known JSNullish/,
        "service-shadowing.fun",
        { banShadowing: false },
      );
    }
  });

  it("resolves imported aliases and rejects a shadowing non-service binding", async () => {
    const files = {
      "service-contract.fun": greeter,
      "service-implementation.fun": `import { Effect } from "effect"
import { Greeter as greeting } from "./service-contract.js"
export live = greeting { greet: (name) => Effect.succeed(name) }`,
    };
    const check = (sources: Record<string, string>) =>
      Effect.runPromise(
        typeCheckVirtualFiles(sources, {
          banShadowing: false,
          compilerOptions: { rootDir: process.cwd() },
        }),
      );
    const valid = await check(files);
    expect(valid.success, valid.formattedOutput).toBe(true);
    const invalid = await check({
      ...files,
      "service-implementation.fun": `${files["service-implementation.fun"]}
export shadow = (greeting: Number) => greeting {}`,
    });
    expect(invalid.diagnostics).toContainEqual(
      expect.objectContaining({
        file: "service-implementation.fun",
        code: 2345,
      }),
    );
  });

  it("checks the layer implementation against the service contract", async () => {
    const result = await typeCheck(
      `${greeter}\nexport live = Greeter {}`,
      "missing-service-member.fun",
    );
    expect(result.success).toBe(false);
    expect(result.diagnostics[0]).toMatchObject({
      file: "missing-service-member.fun",
      line: 5,
    });
    expect(result.diagnostics[0]?.message).toContain("greet");
  });

  it("keeps acquired resources alive for the lifetime of the layer", async () => {
    const source = `import { Effect, Ref } from "effect"
export service Session = {
  isOpen: (label: String) => Effect<Boolean>
}
export main = effect {
  state <- Ref.make(false)
  live = Session {
    effect {
      _ <- Effect.acquireRelease(Ref.set(state, true), (_) => Ref.set(state, false))
      => { isOpen: (_label) => Ref.get(state) }
    }
  }
  during <- effect {
    open <- Session.isOpen("test")
    => open
  } |> provide(live)
  after <- Ref.get(state)
  => { during: during, after: after }
}`;
    const checked = await typeCheck(source, "scoped-service-layer.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const { main } = await execute(source, {
      scope: { $funkscriptServiceLayer: Layer, Ref },
    });
    await expect(Effect.runPromise(main)).resolves.toEqual({
      during: true,
      after: false,
    });
  });

  it("formats record and effect bodies without confusing an effect field with a block", () => {
    const source = `ready = Greeter {effect: build}
configured = Greeter {
  // Acquire the implementation.
  effect { => { greet: greet } }
}`;
    const formatted = format(source);
    expect(formatted).toContain('ready = Greeter { "effect": build }');
    expect(formatted).toContain(
      "configured = Greeter {\n  // Acquire the implementation.\n  effect {\n    => { greet: greet }\n  }\n}",
    );
    expect(format(formatted)).toBe(formatted);
  });
});
