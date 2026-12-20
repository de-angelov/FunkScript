import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import * as path from "node:path";
import { expect, it } from "vitest";
import { checkTypeScript7 } from "../src/compiler/typescript7-check.js";

it.each([
  [
    "TOP_LEVEL_REF",
    {
      "src/__ts7_rules__/counter.fun":
        'import { Ref } from "effect"\nexport counter = Ref.unsafeMake(0)',
    },
  ],
  [
    "CAPTURED_MUT",
    {
      "src/__ts7_rules__/captured.fun":
        'import { Effect } from "effect"\nmut globalCounter = 0\nexport inc = () => effect {\n  globalCounter = globalCounter + 1\n  => globalCounter\n}',
    },
  ],
  [
    "DUPLICATE_SERVICE_TAG",
    {
      "src/__ts7_rules__/a.fun":
        "export service Repo = { find: (id: String) => Effect<String> }",
      "src/__ts7_rules__/b.fun":
        'export service UserRepo "app/Repo" = { load: (id: String) => Effect<String> }',
    },
  ],
])("preserves %s diagnostics from FunkScript rules", async (code, files) => {
  const diagnostics = (await checkTypeScript7(files)).filter(
    (item) => item.code === code,
  );
  expect(diagnostics).toHaveLength(code === "CAPTURED_MUT" ? 3 : 1);
  expect(diagnostics[0]).toMatchObject({
    file: expect.stringMatching(/^src\/__ts7_rules__\//),
    line: expect.any(Number),
    column: expect.any(Number),
    category: "error",
    presentation: {
      diagnosticCode: `FS_${code}`,
      explanation: expect.any(String),
    },
  });
  if (code === "DUPLICATE_SERVICE_TAG") {
    expect(diagnostics[0].related?.file).toBe("src/__ts7_rules__/a.fun");
  }
});

it("preserves nullish binding diagnostics for foreign destructuring", async () => {
  const file = "src/__ts7_rules__/nullable.fun";
  const source = `ts { declare const foreign: { field: string | null }; }
export run = () =>
  { field } = foreign
  => field`;
  const diagnostics = await checkTypeScript7({ [file]: source });
  expect(diagnostics).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        file,
        line: 3,
        category: "error",
        code: "UNHANDLED_NULLISH",
        message: expect.stringContaining("Binding 'field'"),
      }),
    ]),
  );
});

it("preserves nullable return diagnostics and skips explicit annotations", async () => {
  const file = "src/__ts7_rules__/nullable-return.fun";
  const source = `ts { declare function maybe(): string | undefined; }
export bad = () => maybe()
export annotated = (): JSOptional<String> => maybe()`;
  const diagnostics = (await checkTypeScript7({ [file]: source })).filter(
    ({ code }) => code === "UNHANDLED_NULLISH",
  );
  expect(diagnostics).toEqual([
    expect.objectContaining({
      file,
      category: "error",
      message: expect.stringContaining(
        "Return value has nullable/optional type",
      ),
    }),
  ]);
});

it("does not flag explicit Void match arms as unhandled nullish returns", async () => {
  const file = "src/__ts7_rules__/void-unit.fun";
  const source = `export run = (flag: Boolean) => match flag
  | true => Void
  | false => Void`;
  const diagnostics = await checkTypeScript7({ [file]: source });
  expect(
    diagnostics.filter(({ code }) => code === "UNHANDLED_NULLISH"),
  ).toEqual([]);
});

it("preserves nullable-container and redundant-Option diagnostics", async () => {
  const file = "src/__ts7_rules__/nullable-containers.fun";
  const source = `import { Effect, Option } from "effect"
ts { declare function maybe(): string | undefined; type NullableBox = { a: string | undefined }; }
export badObj = () => ({ a: maybe() })
export badArr = () => [maybe()]
export badSome = () => Option.some(maybe())
export badSucceed = () => Effect.succeed(maybe())
export redundant = (x: Option<String>) => Option.fromNullable(x)
export okEscaped = ts { ({ a: maybe() }) }
export okAnnotated: NullableBox = { a: maybe() }
export okAnnotatedArr: Array<JSOptional<String>> = [maybe()]`;
  const diagnostics = await checkTypeScript7({ [file]: source });
  const nullish = diagnostics.filter(
    ({ code }) => code === "UNHANDLED_NULLISH",
  );
  expect(
    nullish
      .map(({ message }) => message.split(" has nullable/optional type")[0])
      .sort(),
  ).toEqual([
    "Argument to 'Effect.succeed'",
    "Argument to 'Option.some'",
    "Array element",
    "Object property value",
  ]);
  expect(
    diagnostics
      .filter(({ code }) => code === "REDUNDANT_OPTION_WRAP")
      .map(({ line }) => line),
  ).toEqual([7]);
});

it.each([
  [
    "ANY_BINDING",
    `ts { declare const foreign: any; }
export value = foreign`,
  ],
  [
    "ANY_ACCESS",
    `ts { declare const foreign: any; }
export value = foreign.missing`,
  ],
  [
    "ANY_CALL",
    `ts { declare const foreign: any; }
export value = foreign()`,
  ],
  [
    "ANY_BINDING",
    `ts { declare const foreign: any; }
export run = () =>
  { field } = foreign
  => field`,
  ],
])("preserves accidental-any %s diagnostics", async (code, source) => {
  const file = `src/__ts7_rules__/any.fun`;
  const diagnostics = (await checkTypeScript7({ [file]: source })).filter(
    (item) => item.code === code,
  );
  expect(diagnostics).toEqual([
    expect.objectContaining({
      file,
      line: source.includes("{ field }") ? 3 : 2,
      category: "error",
      message: expect.stringContaining("untyped 'any'"),
    }),
  ]);
});

it("reports nested matches and unreachable arms at their source locations", async () => {
  const file = "src/__ts7_rules__/match.fun";
  const source = `export checkLock = (pid: Number) =>
  res = match
    | pid > 0 =>
      alive = true
      match alive
        | _ => 1
        | false => 2
    | _ => 0
  => res`;
  const diagnostics = await checkTypeScript7(
    { [file]: source },
    { maxMatchDepth: 1 },
  );
  expect(diagnostics).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ file, line: 5, code: "NESTED_MATCH" }),
      expect.objectContaining({ file, line: 7, code: "UNREACHABLE_MATCH_ARM" }),
    ]),
  );
});

it("applies path-scoped no-ts policy to the native checker", async () => {
  const restricted = "src/__ts7_rules__/domain/model.fun";
  const other = "src/__ts7_rules__/other/model.fun";
  const source = "ts { const external = 1; }\nexport value = external";
  const files = { [restricted]: source, [other]: source };
  const options = { noTsPaths: ["src/__ts7_rules__/domain"] };
  const diagnostics = await checkTypeScript7(files, options);
  expect(
    diagnostics.filter(
      ({ presentation }) => presentation.diagnosticCode === "FS_POLICY",
    ),
  ).toEqual([expect.objectContaining({ file: restricted, line: 1 })]);
});

it("keeps explicit .fun imports distinct from same-named TypeScript modules", async () => {
  const cwd = mkdtempSync(path.join(process.cwd(), ".tmp-ts7-import-"));
  try {
    writeFileSync(path.join(cwd, "tsconfig.json"), "{}");
    writeFileSync(
      path.join(cwd, "value.ts"),
      'export const value: string = "wrong";',
    );
    const files = {
      "main.fun":
        'import { value } from "./value.fun"\nexport result: Number = value',
      "value.fun": "export value: Number = 42",
    };
    const next = await checkTypeScript7(files, { cwd });
    expect(
      next.filter((diagnostic) => diagnostic.category === "error"),
    ).toEqual([]);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

it("checks imports under a virtual project cwd that does not exist on disk", async () => {
  const cwd = path.join(process.cwd(), "src", "__ts7_nonexistent_project__");
  const files = {
    "main.fun":
      'import { value } from "./value.fun"\nexport result: Number = value',
    "value.fun": "export value: Number = 42",
  };
  const diagnostics = await checkTypeScript7(files, { cwd });
  expect(diagnostics.filter(({ category }) => category === "error")).toEqual(
    [],
  );
});

it("reports TypeScript diagnostics before custom safety diagnostics", async () => {
  const file = "src/__ts7_rules__/ordering.fun";
  const source = `import { Effect, Ref } from "effect"
export bad: Number = "wrong"
export increment = (counter: Ref) => effect {
  current <- Ref.get(counter)
  _ <- Ref.set(counter, current + 1)
  => current
}`;
  const diagnostics = await checkTypeScript7({ [file]: source });
  expect(
    diagnostics
      .map(({ presentation }) => presentation.code)
      .filter((code) => code === 2322 || code === "REF_RACE"),
  ).toEqual([2322, "REF_RACE"]);
});

it.each([
  [
    "REF_RACE",
    `import { Effect, Ref } from "effect"
export badIncrement = (counter: Ref) => effect {
  curr <- Ref.get(counter)
  _ <- Ref.set(counter, curr + 1)
  => curr
}`,
  ],
  [
    "EAGER_SUCCEED",
    `import { Effect } from "effect"
compute = () => 42
export task = Effect.succeed(compute())
export piped = compute() |> Effect.succeed`,
  ],
  [
    "UNBOUNDED_QUEUE",
    `import { Effect, Queue } from "effect"
export run = effect {
  q1 <- Queue.unbounded()
  q2 <- Queue.make()
  => q1
}`,
  ],
  ["HIDDEN_INPUT", "export now = () => Date.now()"],
])("reports the %s AST safety rule", async (code, source) => {
  const file = "src/__ts7_rules__/safety.fun";
  const diagnostics = (await checkTypeScript7({ [file]: source })).filter(
    (item) => item.code === code,
  );
  expect(diagnostics).toHaveLength(
    code === "EAGER_SUCCEED" || code === "UNBOUNDED_QUEUE" ? 2 : 1,
  );
  for (const diagnostic of diagnostics) {
    expect(diagnostic).toMatchObject({
      file,
      presentation: {
        diagnosticCode: `FS_${code}`,
        explanation: expect.any(String),
        suggestedAction: expect.any(String),
      },
    });
  }
});

it.each([
  [
    "ANY_BIND",
    `ts { export const client: any = {}; }
run = () => effect {
  x <- client.hIncrBy("key")
  => x
}`,
  ],
  [
    "NESTED_EFFECT",
    `import { Effect } from "effect"
fetchData = () => Effect.succeed("data")
export task = effect {
  _ <- Effect.succeed(1)
  => fetchData()
}`,
  ],
])("preserves type-aware %s diagnostics", async (code, source) => {
  const file = `src/__ts7_rules__/${code.toLowerCase()}.fun`;
  const diagnostics = (await checkTypeScript7({ [file]: source })).filter(
    (item) => item.code === code,
  );
  expect(diagnostics).toEqual([
    expect.objectContaining({
      file,
      line: code === "ANY_BIND" ? 3 : 5,
      category: "error",
    }),
  ]);
});
