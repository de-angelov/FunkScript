import { describe, expect, it } from "vitest";
import * as Effect from "effect/Effect";
import { join } from "node:path";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { typeCheckVirtualFiles } from "../src/compiler/check.js";

async function diagnostics(body: string): Promise<string[]> {
  const source = `import { Effect } from "effect"
export work = effect {
  resource <- Effect.acquireRelease(Effect.succeed({ fd: 1, connection: { alive: true } }), (_) => Effect.void)
  ${body}
}`;
  const result = await Effect.runPromise(
    typeCheckVirtualFiles({ "scope-test.fun": source }),
  );
  return result.diagnostics.map((d) => d.diagnosticCode ?? String(d.code));
}

describe("scoped resource escape guard", () => {
  it.each([
    "=> { handle: resource }",
    "=> [resource]",
    "holder = { handle: resource }\n  => holder",
    "alias = resource\n  => { handle: alias }",
    "=> () => resource",
    "=> () => resource.fd",
    "=> resource.connection",
    "=> { nested: [resource.connection] }",
    "=> match resource | item => item",
  ])("rejects an escaping scoped resource: %s", async (body) => {
    expect(await diagnostics(body)).toContain("FS_PREMATURE_FINALIZER_CLOSE");
  });

  it.each([
    "=> resource.fd",
    "=> { fd: resource.fd }",
    '=> { description: "fd={resource.fd}" }',
    "=> match resource | _ => 42",
    "=> match 1 | resource => resource",
    "=> (resource: Number) => resource + 1",
  ])("accepts independent values and shadowed parameters: %s", async (body) => {
    expect(await diagnostics(body)).not.toContain(
      "FS_PREMATURE_FINALIZER_CLOSE",
    );
  });

  it.each(["42", '{ count: 42, status: "done" }', "[1, 2]"])(
    "allows an independent literal result %s when a finalizer is registered",
    async (resultValue) => {
      const source = `import { Effect } from "effect"
export work = effect {
  _ <- Effect.addFinalizer(() => Effect.void)
  => ${resultValue}
}`;
      const result = await Effect.runPromise(
        typeCheckVirtualFiles({ "scope-test.fun": source }),
      );
      expect(result.diagnostics.map((d) => d.diagnosticCode)).not.toContain(
        "FS_PREMATURE_FINALIZER_CLOSE",
      );
    },
  );

  it("detects resources returned by an imported unscoped provider", async () => {
    const files = {
      "provider.fun": `import { Effect as Fx } from "effect"
acquire = Fx.acquireRelease(Fx.succeed({ fd: 1 }), (_) => Fx.void)
export open = () => effect (unscoped) {
  resource <- acquire
  => resource
}`,
      "consumer.fun": `import { open as getResource } from "./provider.fun"
export work = effect {
  resource <- getResource()
  => { handle: resource }
}`,
    };
    const result = await Effect.runPromise(typeCheckVirtualFiles(files));
    expect(
      result.diagnostics.some(
        (d) =>
          d.file.endsWith("consumer.fun") &&
          d.diagnosticCode === "FS_PREMATURE_FINALIZER_CLOSE",
      ),
    ).toBe(true);
    const otherRoot = await Effect.runPromise(
      typeCheckVirtualFiles(files, {
        cwd: join(process.cwd(), "virtual-project"),
      }),
    );
    expect(
      otherRoot.diagnostics.some(
        (d) =>
          d.file.endsWith("consumer.fun") &&
          d.diagnosticCode === "FS_PREMATURE_FINALIZER_CLOSE",
      ),
    ).toBe(true);
  });

  it("recognizes an aliased Effect namespace", async () => {
    const source = `import { Effect as Fx } from "effect"
export work = effect {
  resource <- Fx.acquireRelease(Fx.succeed({ fd: 1 }), (_) => Fx.void)
  => { handle: resource }
}`;
    const result = await Effect.runPromise(
      typeCheckVirtualFiles({ "scope-test.fun": source }),
    );
    expect(result.diagnostics.map((d) => d.diagnosticCode)).toContain(
      "FS_PREMATURE_FINALIZER_CLOSE",
    );
  });

  it("does not treat an imported unscoped pure provider as an acquisition", async () => {
    const files = {
      "provider.fun": `import { Effect } from "effect"
export open = () => effect (unscoped) {
  resource <- Effect.succeed({ fd: 1 })
  => resource
}`,
      "consumer.fun": `import { open } from "./provider.fun"
export work = effect {
  resource <- open()
  => { handle: resource }
}`,
    };
    const result = await Effect.runPromise(typeCheckVirtualFiles(files));
    expect(result.diagnostics.map((d) => d.diagnosticCode)).not.toContain(
      "FS_PREMATURE_FINALIZER_CLOSE",
    );
  });

  it.each([
    ["match resource | _ => 42", false],
    ["match resource | item => { handle: item }", true],
  ])(
    "tracks an imported provider's match result: %s",
    async (value, escapes) => {
      const files = {
        "provider.fun": `import { Effect } from "effect"
export open = () => effect (unscoped) {
  resource <- Effect.acquireRelease(Effect.succeed({ fd: 1 }), (_) => Effect.void)
  => ${value}
}`,
        "consumer.fun": `import { open } from "./provider.fun"
export work = effect {
  value <- open()
  => value
}`,
      };
      const result = await Effect.runPromise(typeCheckVirtualFiles(files));
      expect(
        result.diagnostics.some(
          (d) =>
            d.file.endsWith("consumer.fun") &&
            d.diagnosticCode === "FS_PREMATURE_FINALIZER_CLOSE",
        ),
      ).toBe(escapes);
    },
  );

  it("recognizes an aliased acquireRelease import", async () => {
    const source = `import { Effect } from "effect"
import { acquireRelease as managed } from "effect/Effect"
export work = effect {
  resource <- managed(Effect.succeed({ fd: 1 }), (_) => Effect.void)
  => [resource]
}`;
    const result = await Effect.runPromise(
      typeCheckVirtualFiles({ "scope-test.fun": source }),
    );
    expect(result.diagnostics.map((d) => d.diagnosticCode)).toContain(
      "FS_PREMATURE_FINALIZER_CLOSE",
    );
  });

  it("does not mistake a local function named acquireRelease for Effect's API", async () => {
    const source = `import { Effect } from "effect"
acquireRelease = () => Effect.succeed({ fd: 1 })
export work = effect {
  value <- acquireRelease()
  => value
}`;
    const result = await Effect.runPromise(
      typeCheckVirtualFiles({ "src/scope-test.fun": source }),
    );
    expect(result.success, result.formattedOutput).toBe(true);
  });

  it("respects a parameter shadowing an imported Effect alias", async () => {
    const source = `import { Effect as effectApi } from "effect"
ts { interface Fake { acquireRelease: (value: number) => import("effect/Effect").Effect<number> } }
export work = (effectApi: Fake) => effect {
  value <- effectApi.acquireRelease(1)
  => value
}`;
    const result = await Effect.runPromise(
      typeCheckVirtualFiles({ "scope-test.fun": source }),
    );
    expect(result.diagnostics.map((d) => d.diagnosticCode)).not.toContain(
      "FS_PREMATURE_FINALIZER_CLOSE",
    );
  });

  it.each([
    ['import { acquire as open } from "./barrel.fun"', "open()"],
    ['import * as Database from "./barrel.fun"', "Database.acquire()"],
  ])(
    "follows resource providers through re-exports and namespace imports",
    async (importLine, call) => {
      const files = {
        "src/provider.fun": `import { Effect } from "effect"
export open = () => Effect.acquireRelease(Effect.succeed({ fd: 1 }), (_) => Effect.void)`,
        "src/barrel.fun": 'export { open as acquire } from "./provider.fun"',
        "src/consumer.fun": `${importLine}\nexport work = effect {\n  value <- ${call}\n  => { handle: value }\n}`,
      };
      const result = await Effect.runPromise(typeCheckVirtualFiles(files));
      expect(
        result.diagnostics.some(
          (d) =>
            d.file.endsWith("consumer.fun") &&
            d.diagnosticCode === "FS_PREMATURE_FINALIZER_CLOSE",
        ),
      ).toBe(true);
      expect(
        result.diagnostics.filter(
          (d) => d.diagnosticCode !== "FS_PREMATURE_FINALIZER_CLOSE",
        ),
        result.formattedOutput,
      ).toEqual([]);
    },
  );

  it("follows a provider that calls an imported helper", async () => {
    const files = {
      "helper.fun": `import { Effect } from "effect"
export acquire = () => Effect.acquireRelease(Effect.succeed({ fd: 1 }), (_) => Effect.void)`,
      "provider.fun":
        'import { acquire } from "./helper.fun"\nexport open = () => acquire()',
      "consumer.fun":
        'import { open } from "./provider.fun"\nexport work = effect {\n  value <- open()\n  => value\n}',
    };
    const result = await Effect.runPromise(typeCheckVirtualFiles(files));
    expect(
      result.diagnostics.some(
        (d) =>
          d.file.endsWith("consumer.fun") &&
          d.diagnosticCode === "FS_PREMATURE_FINALIZER_CLOSE",
      ),
    ).toBe(true);
  });

  it("keeps parameter shadowing local when following an imported helper", async () => {
    const files = {
      "helper.fun": `import { Effect } from "effect"
acquire = Effect.acquireRelease(Effect.succeed({ fd: 1 }), (_) => Effect.void)
export open = () => acquire`,
      "provider.fun":
        'import { open as getResource } from "./helper.fun"\nexport open = (acquire: Number) => getResource()',
      "consumer.fun":
        'import { open } from "./provider.fun"\nexport work = effect {\n  value <- open(1)\n  => value\n}',
    };
    const result = await Effect.runPromise(typeCheckVirtualFiles(files));
    expect(
      result.diagnostics.some(
        (d) =>
          d.file.endsWith("consumer.fun") &&
          d.diagnosticCode === "FS_PREMATURE_FINALIZER_CLOSE",
      ),
    ).toBe(true);
  });

  it("follows resources wrapped by an imported unscoped provider", async () => {
    const files = {
      "provider.fun": `import { Effect } from "effect"
export open = () => effect (unscoped) {
  value <- Effect.acquireRelease(Effect.succeed({ fd: 1 }), (_) => Effect.void)
  => { handle: value }
}`,
      "consumer.fun":
        'import { open } from "./provider.fun"\nexport work = effect {\n  value <- open()\n  => value\n}',
    };
    const result = await Effect.runPromise(typeCheckVirtualFiles(files));
    expect(
      result.diagnostics.some(
        (d) =>
          d.file.endsWith("consumer.fun") &&
          d.diagnosticCode === "FS_PREMATURE_FINALIZER_CLOSE",
      ),
    ).toBe(true);
  });

  it("does not flag a pure provider through a namespace and re-export", async () => {
    const files = {
      "src/provider.fun":
        'import { Effect } from "effect"\nexport open = () => Effect.succeed({ fd: 1 })',
      "src/barrel.fun": 'export { open as acquire } from "./provider.fun"',
      "src/consumer.fun":
        'import * as Database from "./barrel.fun"\nexport work = effect {\n  value <- Database.acquire()\n  => value\n}',
    };
    const result = await Effect.runPromise(typeCheckVirtualFiles(files));
    expect(result.success, result.formattedOutput).toBe(true);
    expect(
      result.diagnostics.some(
        (d) => d.diagnosticCode === "FS_PREMATURE_FINALIZER_CLOSE",
      ),
    ).toBe(false);
  });

  it("terminates when imported namespace providers refer to each other", async () => {
    const files = {
      "a.fun": 'import * as B from "./b.fun"\nexport open = () => B.open()',
      "b.fun": 'import * as A from "./a.fun"\nexport open = () => A.open()',
      "consumer.fun":
        'import * as A from "./a.fun"\nexport work = effect {\n  value <- A.open()\n  => value\n}',
    };
    const result = await Effect.runPromise(typeCheckVirtualFiles(files));
    expect(
      result.diagnostics.some(
        (d) => d.diagnosticCode === "FS_PREMATURE_FINALIZER_CLOSE",
      ),
    ).toBe(false);
  });

  it("resolves a provider from disk when only the consumer is open", async () => {
    const directory = mkdtempSync(join(tmpdir(), "funk-resource-provider-"));
    try {
      writeFileSync(
        join(directory, "provider.fun"),
        `import { Effect } from "effect"
export open = () => Effect.acquireRelease(Effect.succeed({ fd: 1 }), (_) => Effect.void)`,
      );
      const source =
        'import { open } from "./provider.fun"\nexport work = effect {\n  value <- open()\n  => value\n}';
      const result = await Effect.runPromise(
        typeCheckVirtualFiles({ "consumer.fun": source }, { cwd: directory }),
      );
      expect(result.diagnostics.map((d) => d.diagnosticCode)).toContain(
        "FS_PREMATURE_FINALIZER_CLOSE",
      );
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it.each(['Effect.makeSpanScoped("task")', "Effect.forkScoped(Effect.never)"])(
    "recognizes scope-bound Effect APIs: %s",
    async (acquisition) => {
      const source = `import { Effect } from "effect"
export work = effect {
  value <- ${acquisition}
  => value
}`;
      const result = await Effect.runPromise(
        typeCheckVirtualFiles({ "scope-test.fun": source }),
      );
      expect(result.diagnostics.map((d) => d.diagnosticCode)).toContain(
        "FS_PREMATURE_FINALIZER_CLOSE",
      );
    },
  );

  it("does not classify an ordinary span as scope-bound", async () => {
    const source = `import { Effect } from "effect"
export work = effect {
  value <- Effect.makeSpan("task")
  => value
}`;
    const result = await Effect.runPromise(
      typeCheckVirtualFiles({ "scope-test.fun": source }),
    );
    expect(result.diagnostics.map((d) => d.diagnosticCode)).not.toContain(
      "FS_PREMATURE_FINALIZER_CLOSE",
    );
  });

  it("does not infer resource ownership from an unknown scoped TypeScript effect", async () => {
    const source = `ts { declare function count(): import("effect/Effect").Effect<number, never, import("effect/Scope").Scope>; }
export work = effect {
  value <- count()
  => value
}`;
    const result = await Effect.runPromise(
      typeCheckVirtualFiles({ "scope-test.fun": source }),
    );
    expect(result.diagnostics.map((d) => d.diagnosticCode)).not.toContain(
      "FS_PREMATURE_FINALIZER_CLOSE",
    );
  });

  it("allows a primitive value read from a scoped span", async () => {
    const source = `import { Effect } from "effect"
export work = effect {
  span <- Effect.makeSpanScoped("task")
  => span.name
}`;
    const result = await Effect.runPromise(
      typeCheckVirtualFiles({ "scope-test.fun": source }),
    );
    expect(result.diagnostics.map((d) => d.diagnosticCode)).not.toContain(
      "FS_PREMATURE_FINALIZER_CLOSE",
    );
  });

  it("recognizes an aliased imported scoped span provider", async () => {
    const source = `import { makeSpanScoped as scopedSpan } from "effect/Effect"
export work = effect {
  span <- scopedSpan("task")
  => { span }
}`;
    const result = await Effect.runPromise(
      typeCheckVirtualFiles({ "scope-test.fun": source }),
    );
    expect(result.diagnostics.map((d) => d.diagnosticCode)).toContain(
      "FS_PREMATURE_FINALIZER_CLOSE",
    );
  });
});
