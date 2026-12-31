import { describe, expect, it } from "vitest";
import { Effect, Schema } from "effect";
import { compileString } from "../src/compiler.js";
import { typeCheckVirtualFiles } from "../src/compiler/check.js";
import { format } from "../src/formatter/index.js";
import { execute } from "./helpers/index.js";

describe("expression-backed runtime schemas", () => {
  it("emits a runtime binding and derived Type for call expressions", async () => {
    const source = `import { Schema } from "effect"

export schema Status = Schema.Literals(["open", "closed"])
export schema Annotated =
  Schema.Literals(["a", "b"]) |> Schema.annotate({ identifier: "Annotated" })
`;
    const { typescript } = await Effect.runPromise(
      compileString(source, "tests/expression-schema-emit.fun"),
    );
    expect(typescript).toContain(
      'export const Status = Schema.Literals(["open", "closed"]) satisfies Schema.Top;',
    );
    expect(typescript).toContain("export type Status = typeof Status.Type;");
    expect(typescript).toContain("export const Annotated =");
    expect(typescript).toContain(
      "export type Annotated = typeof Annotated.Type;",
    );
  });

  it("propagates runtime schema status across modules without FS_TYPE_ONLY_SCHEMA", async () => {
    const routes = `import { Schema } from "effect"

export schema AppRoute = Schema.TaggedUnion({
  Home: {}
  Article: { slug: Schema.String }
})
`;
    const model = `import { AppRoute } from "./routes.fun"

export schema Box<A> = {
  value: A
}

export schema AppProps = {
  route: AppRoute
}

export schema AppMessage =
  | ChangedRoute(route: AppRoute)
  | Ignored

export schema RouteBox = Box<AppRoute>
`;
    const app = `import { Schema } from "effect"
import { AppRoute } from "./routes.fun"
import { AppMessage, AppProps, ChangedRoute, RouteBox } from "./model.fun"

export decodeProps = (raw: Unknown) => Schema.decodeUnknownSync(AppProps)(raw)
export decodeMessage = (raw: Unknown) => Schema.decodeUnknownSync(AppMessage)(raw)
export decodeBox = (raw: Unknown) => Schema.decodeUnknownSync(RouteBox)(raw)
export homeSchema = AppRoute.cases.Home
export makeChange = (route: AppRoute): AppMessage => ChangedRoute(route)
`;

    const result = await Effect.runPromise(
      typeCheckVirtualFiles(
        {
          "tests/virtual-expr-schema/routes.fun": routes,
          "tests/virtual-expr-schema/model.fun": model,
          "tests/virtual-expr-schema/app.fun": app,
        },
        { compilerOptions: { rootDir: "." } },
      ),
    );
    expect(result.diagnostics).toEqual([]);
  });

  it("rejects non-schema expressions via Schema.Top check even when a Type property exists", async () => {
    const source = `makeNumber = () => 42
export schema NotASchema = makeNumber()
makeFake = () => ({ Type: 123 })
export schema FakeSchema = makeFake()
`;
    const result = await Effect.runPromise(
      typeCheckVirtualFiles(
        { "tests/virtual-expr-schema/bad.fun": source },
        { compilerOptions: { rootDir: "." } },
      ),
    );
    expect(result.diagnostics.length).toBeGreaterThanOrEqual(2);
  });

  it("rejects type parameters on expression-backed schemas", async () => {
    const source = `import { Schema } from "effect"
export schema Bad<T> = Schema.Literals(["a"])
`;
    await expect(
      Effect.runPromise(compileString(source, "tests/bad-generic-expr.fun")),
    ).rejects.toThrow("Generic runtime schemas are not supported yet");
  });

  it("keeps type aliases, refinements, and legacy fromTs errors working", async () => {
    const source = `import { Schema } from "effect"

export schema PositiveId = Int |> Schema.check(Schema.isGreaterThan(0))
export schema Wrapper = Array<String>
`;
    const { typescript } = await Effect.runPromise(
      compileString(source, "tests/non-expr-schemas.fun"),
    );
    expect(typescript).toContain("export const PositiveId = Schema.Int");
    expect(typescript).toContain(
      "export const Wrapper = Schema.Array(Schema.String);",
    );

    await expect(
      Effect.runPromise(
        compileString(
          `export schema Legacy = fromTs(String)\n`,
          "tests/legacy-fromts.fun",
        ),
      ),
    ).rejects.toThrow("Legacy `schema Name = fromTs<Type>` syntax was removed");
  });

  it("formats inline and multiline expression schemas idempotently", () => {
    const source = `import { Schema } from "effect"

export schema Status = Schema.Literals(["open", "closed"])

export schema AppRoute = Schema.TaggedUnion({
  // Home route
  Home: {}
  Article: { slug: Schema.String }
})
`;
    const once = format(source);
    expect(once).toContain("export schema Status = Schema.Literals(");
    expect(once).toContain("// Home route");
    expect(format(once)).toBe(once);
  });

  it("classifies dual value+type exports consistently across modules", async () => {
    const routes = `import { Schema } from "effect"

export AppRoute = Schema.TaggedUnion({
  Home: {}
  Article: { slug: Schema.String }
})

export schema AppRoute = typeof AppRoute["Type"]
`;
    const model = `import { AppRoute } from "./routes.fun"

export schema AppProps = {
  route: AppRoute
}

export schema AppMessage =
  | ChangedRoute(route: AppRoute)
  | Ignored
`;
    const app = `import { Schema } from "effect"
import { AppMessage, AppProps } from "./model.fun"

export decodeProps = (raw: Unknown) => Schema.decodeUnknownSync(AppProps)(raw)
export decodeMessage = (raw: Unknown) => Schema.decodeUnknownSync(AppMessage)(raw)
`;
    const result = await Effect.runPromise(
      typeCheckVirtualFiles(
        {
          "tests/virtual-dual-schema/routes.fun": routes,
          "tests/virtual-dual-schema/model.fun": model,
          "tests/virtual-dual-schema/app.fun": app,
        },
        { compilerOptions: { rootDir: "." } },
      ),
    );
    expect(result.diagnostics).toEqual([]);
  });

  it("allows local expression-backed schemas as the base of a refinement schema pipeline", async () => {
    const source = `import { Schema } from "effect"

schema BaseCodec = Schema.Literals(["a", "b"])
export schema Derived = BaseCodec |> Schema.annotate({ identifier: "Derived" })
export decodeDerived = (raw: Unknown): Derived => Schema.decodeUnknownSync(Derived)(raw)
`;
    const result = await Effect.runPromise(
      typeCheckVirtualFiles(
        { "tests/virtual-local-base/local.fun": source },
        { compilerOptions: { rootDir: "." } },
      ),
    );
    expect(result.diagnostics).toEqual([]);
  });

  it("supports member-access schemas rooted in a runtime schema", async () => {
    const routes = `import { Schema } from "effect"

export schema AppRoute = Schema.TaggedUnion({
  Home: {}
  Article: { slug: Schema.String }
})

export schema HomeRoute = AppRoute.cases.Home
export schema LocalBox = {
  home: AppRoute.cases.Home
}
`;
    const consumer = `import { Schema } from "effect"
import { AppRoute, HomeRoute, LocalBox } from "./routes.fun"

export schema ImportedBox = {
  home: AppRoute.cases.Home
}

export decodeHome = (raw: Unknown): HomeRoute => Schema.decodeUnknownSync(HomeRoute)(raw)
export decodeLocalBox = (raw: Unknown): LocalBox => Schema.decodeUnknownSync(LocalBox)(raw)
export decodeImportedBox = (raw: Unknown): ImportedBox => Schema.decodeUnknownSync(ImportedBox)(raw)
`;
    const result = await Effect.runPromise(
      typeCheckVirtualFiles(
        {
          "tests/virtual-member-schema/routes.fun": routes,
          "tests/virtual-member-schema/consumer.fun": consumer,
        },
        { compilerOptions: { rootDir: "." } },
      ),
    );
    expect(result.diagnostics).toEqual([]);
  });

  it("emits partial runtime codecs with Effect.isEffect for Effect-bearing records and tagged unions", async () => {
    const source = `import { Effect } from "effect"

export schema Task = {
  id: String
  run: Effect<Number>
}

export schema JobEvent =
  | Started(task: Effect<Number>)
  | Finished
`;
    const checked = await Effect.runPromise(
      typeCheckVirtualFiles(
        { "tests/virtual-effect-schema/tasks.fun": source },
        { compilerOptions: { rootDir: "." } },
      ),
    );
    expect(checked.diagnostics).toEqual([]);

    const mod = await execute(source);
    const decodeTask = Schema.decodeUnknownSync(mod.Task);
    const okEffect = Effect.succeed(42);
    expect(decodeTask({ id: "t1", run: okEffect })).toEqual({
      id: "t1",
      run: okEffect,
    });
    expect(() => decodeTask({ id: "t1", run: 42 })).toThrow();
    expect(() => decodeTask({ id: 123, run: okEffect })).toThrow();

    const decodeEvent = Schema.decodeUnknownSync(mod.JobEvent);
    expect(decodeEvent({ _tag: "Started", task: okEffect })).toEqual({
      _tag: "Started",
      task: okEffect,
    });
    expect(() => decodeEvent({ _tag: "Started", task: "nope" })).toThrow();
  });

  it("supports inline anonymous schema { ... } and schema Type expressions", async () => {
    const source = `import { Schema } from "effect"

export schema PositiveId = Int |> Schema.check(Schema.isGreaterThan(0))

export decodePayload = (raw: Unknown) =>
  Schema.decodeUnknownSync(schema {
    id: PositiveId
    name: String = "anon"
    note: Option<String>
  })(raw)

export decodeUnion = (raw: Unknown) =>
  Schema.decodeUnknownSync(schema String | Number)(raw)

export decodeIds = (raw: Unknown) =>
  Schema.decodeUnknownSync(schema Array<PositiveId>)(raw)

export decodeEmpty = (raw: Unknown) =>
  Schema.decodeUnknownSync(schema {})(raw)

export decodeAnnotated = (raw: Unknown) =>
  Schema.decodeUnknownSync(
    schema { tag: String } |> Schema.annotate({ identifier: "Tagged" })
  )(raw)
`;
    const checked = await Effect.runPromise(
      typeCheckVirtualFiles(
        { "tests/virtual-inline-schema/inline.fun": source },
        { compilerOptions: { rootDir: "." } },
      ),
    );
    expect(checked.diagnostics).toEqual([]);

    const mod = await execute(source);
    expect(mod.decodePayload({ id: 7 })).toMatchObject({
      id: 7,
      name: "anon",
    });
    expect(() => mod.decodePayload({ id: 0 })).toThrow();
    expect(mod.decodeUnion("hi")).toBe("hi");
    expect(mod.decodeUnion(42)).toBe(42);
    expect(() => mod.decodeUnion(true)).toThrow();
    expect(mod.decodeIds([1, 2])).toEqual([1, 2]);
    expect(() => mod.decodeIds([1, -1])).toThrow();
    expect(mod.decodeEmpty({})).toEqual({});
    expect(mod.decodeAnnotated({ tag: "news" })).toEqual({ tag: "news" });
  });

  it("rejects function fields inside inline anonymous schema expressions", async () => {
    const source = `export bad = schema { onClick: () => Void }\n`;
    await expect(
      Effect.runPromise(compileString(source, "tests/bad-inline-schema.fun")),
    ).rejects.toThrow("Runtime schema fields cannot validate function types");
  });

  it("formats inline anonymous schema expressions idempotently", () => {
    const source = `import { Schema } from "effect"

export decodePayload = (raw: Unknown) =>
  Schema.decodeUnknownSync(schema {
    // User name
    name: String = ""
    tags: Array<String>
  })(raw)

export decodeUnion = (raw: Unknown) => Schema.decodeUnknownSync(schema String | Number)(raw)
`;
    const once = format(source);
    expect(once).toContain("schema {");
    expect(once).toContain("// User name");
    expect(once).toContain("schema String | Number");
    expect(format(once)).toBe(once);
  });
});
