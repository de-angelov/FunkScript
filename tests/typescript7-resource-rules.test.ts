import * as Effect from "effect/Effect";
import { expect, it } from "vitest";
import { typeCheckVirtualFiles } from "../src/compiler/check.js";
import { checkTypeScript7 } from "../src/compiler/typescript7-check.js";

it.each([
  "=> { handle: resource }",
  "=> [resource]",
  "alias = resource\n  => { handle: alias }",
  "=> () => resource.fd",
  "=> resource.connection",
  "=> resource.fd",
  "=> { fd: resource.fd }",
  "=> match resource | _ => 42",
])("matches scoped-resource escape diagnostics for %s", async (body) => {
  const file = "src/__ts7_resource__/main.fun";
  const source = `import { Effect } from "effect"
export work = effect {
  resource <- Effect.acquireRelease(Effect.succeed({ fd: 1, connection: { alive: true } }), (_) => Effect.void)
  ${body}
}`;
  const previous = await Effect.runPromise(
    typeCheckVirtualFiles({ [file]: source }, { compilerOptions: {} }),
  );
  const next = await checkTypeScript7({ [file]: source });
  const expected = previous.diagnostics.filter(
    (item) => item.code === "PREMATURE_FINALIZER_CLOSE",
  );
  const actual = next.filter(
    (item) => item.code === "PREMATURE_FINALIZER_CLOSE",
  );
  expect(actual).toHaveLength(expected.length);
  for (let i = 0; i < actual.length; i++)
    expect(actual[i]).toMatchObject({
      file,
      line: expected[i].line,
      column: expected[i].column,
      message: expected[i].message,
      category: expected[i].category,
    });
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
  const previous = await Effect.runPromise(
    typeCheckVirtualFiles(files, { compilerOptions: {} }),
  );
  const next = await checkTypeScript7(files);
  const expected = previous.diagnostics.filter(
    (item) => item.code === "PREMATURE_FINALIZER_CLOSE",
  );
  const actual = next.filter(
    (item) => item.code === "PREMATURE_FINALIZER_CLOSE",
  );
  expect(expected).toHaveLength(1);
  expect(actual).toHaveLength(1);
  expect(actual[0]).toMatchObject({
    file: expected[0].file,
    line: expected[0].line,
    column: expected[0].column,
    message: expected[0].message,
  });
});
