import { expect, it } from "vitest";
import { checkTypeScript7 } from "../src/compiler/typescript7-check.js";

it.each([
  ["=> { handle: resource }", true],
  ["=> [resource]", true],
  ["alias = resource\n  => { handle: alias }", true],
  ["=> () => resource.fd", true],
  ["=> resource.connection", true],
  ["=> resource.fd", false],
  ["=> { fd: resource.fd }", false],
  ["=> match resource | _ => 42", false],
  [
    "=> match resource | { fd: 1, connection } | { fd: _, connection } => connection",
    true,
  ],
])("checks scoped-resource escape for %s", async (body, escapes) => {
  const file = "src/__ts7_resource__/main.fun";
  const source = `import { Effect } from "effect"
export work = effect {
  resource <- Effect.acquireRelease(Effect.succeed({ fd: 1, connection: { alive: true } }), (_) => Effect.void)
  ${body}
}`;
  const diagnostics = await checkTypeScript7({ [file]: source });
  const errors = diagnostics.filter(
    ({ code }) => code === "PREMATURE_FINALIZER_CLOSE",
  );
  if (escapes) {
    expect(errors).toEqual([
      expect.objectContaining({ file, line: 3, column: 15, category: "error" }),
    ]);
  } else {
    expect(errors).toEqual([]);
  }
});

it("follows resource acquisition across virtual imports", async () => {
  const files = {
    "src/__ts7_resource__/provider.fun": `import { Effect as Fx } from "effect"
export open = () => effect (unscoped) {
  resource <- Fx.acquireRelease(Fx.succeed({ fd: 1 }), (_) => Fx.void)
  => resource
}`,
    "src/__ts7_resource__/consumer.fun": `import { open as getResource } from "./provider.fun"
export work = effect {
  resource <- getResource()
  => { handle: resource }
}`,
  };
  const diagnostics = await checkTypeScript7(files);
  expect(
    diagnostics.filter(({ code }) => code === "PREMATURE_FINALIZER_CLOSE"),
  ).toEqual([
    expect.objectContaining({
      file: "src/__ts7_resource__/consumer.fun",
      line: 3,
    }),
  ]);
});
