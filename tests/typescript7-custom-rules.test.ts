import * as Effect from "effect/Effect";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import * as path from "node:path";
import { expect, it } from "vitest";
import { typeCheckVirtualFiles } from "../src/compiler/check.js";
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
        "export service Repo\n  find: (id: String) => Effect<String>",
      "src/__ts7_rules__/b.fun":
        'export service UserRepo "app/Repo"\n  load: (id: String) => Effect<String>',
    },
  ],
])("preserves %s diagnostics from FunkScript rules", async (code, files) => {
  const previous = await Effect.runPromise(
    typeCheckVirtualFiles(files, { compilerOptions: {} }),
  );
  const next = await checkTypeScript7(files);
  const expected = previous.diagnostics.filter((item) => item.code === code);
  const actual = next.filter((item) => item.code === code);
  expect(expected.length).toBeGreaterThan(0);
  expect(actual).toHaveLength(expected.length);
  for (let i = 0; i < actual.length; i++) {
    expect(actual[i]).toMatchObject({
      file: expected[i].file,
      line: expected[i].line,
      column: expected[i].column,
      message: expected[i].message,
      category: expected[i].category,
      ...(expected[i].related ? { related: expected[i].related } : {}),
      presentation: {
        diagnosticCode: expected[i].diagnosticCode,
        explanation: expected[i].explanation,
        suggestedAction: expected[i].suggestedAction,
      },
    });
  }
});

it("preserves nullish binding diagnostics for foreign destructuring", async () => {
  const file = "src/__ts7_rules__/nullable.fun";
  const source = `ts { declare const foreign: { field: string | null }; }
export run = () =>
  { field } = foreign
  => field`;
  const previous = await Effect.runPromise(
    typeCheckVirtualFiles({ [file]: source }, { compilerOptions: {} }),
  );
  const next = await checkTypeScript7({ [file]: source });
  const expected = previous.diagnostics.find(
    (diagnostic) =>
      diagnostic.code === "UNHANDLED_NULLISH" &&
      diagnostic.message.startsWith("Binding"),
  );
  const actual = next.find(
    (diagnostic) =>
      diagnostic.code === "UNHANDLED_NULLISH" &&
      diagnostic.message.startsWith("Binding"),
  );
  expect(expected).toBeDefined();
  expect(actual).toMatchObject({
    file,
    line: expected!.line,
    column: expected!.column,
    category: expected!.category,
    message: expected!.message,
  });
});

it("preserves nullable return diagnostics and skips explicit annotations", async () => {
  const file = "src/__ts7_rules__/nullable-return.fun";
  const source = `ts { declare function maybe(): string | undefined; }
export bad = () => maybe()
export annotated = (): JSOptional<String> => maybe()`;
  const previous = await Effect.runPromise(
    typeCheckVirtualFiles({ [file]: source }, { compilerOptions: {} }),
  );
  const next = await checkTypeScript7({ [file]: source });
  const expected = previous.diagnostics.filter(
    (diagnostic) => diagnostic.code === "UNHANDLED_NULLISH",
  );
  const actual = next.filter(
    (diagnostic) => diagnostic.code === "UNHANDLED_NULLISH",
  );
  expect(expected).toHaveLength(1);
  expect(actual).toHaveLength(1);
  expect(actual[0]).toMatchObject({
    file,
    line: expected[0].line,
    column: expected[0].column,
    category: expected[0].category,
    message: expected[0].message,
  });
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
  const previous = await Effect.runPromise(
    typeCheckVirtualFiles({ [file]: source }, { compilerOptions: {} }),
  );
  const next = await checkTypeScript7({ [file]: source });
  for (const code of ["UNHANDLED_NULLISH", "REDUNDANT_OPTION_WRAP"]) {
    const expected = previous.diagnostics.filter(
      (diagnostic) => diagnostic.code === code,
    );
    const actual = next.filter((diagnostic) => diagnostic.code === code);
    expect(expected.length).toBeGreaterThan(0);
    expect(actual).toHaveLength(expected.length);
    for (let i = 0; i < actual.length; i++)
      expect(actual[i]).toMatchObject({
        file,
        line: expected[i].line,
        column: expected[i].column,
        category: expected[i].category,
        message: expected[i].message,
      });
  }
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
  const previous = await Effect.runPromise(
    typeCheckVirtualFiles({ [file]: source }, { compilerOptions: {} }),
  );
  const next = await checkTypeScript7({ [file]: source });
  const expected = previous.diagnostics.filter(
    (diagnostic) => diagnostic.code === code,
  );
  const actual = next.filter((diagnostic) => diagnostic.code === code);
  expect(expected.length).toBeGreaterThan(0);
  expect(actual).toHaveLength(expected.length);
  for (let i = 0; i < actual.length; i++)
    expect(actual[i]).toMatchObject({
      file,
      line: expected[i].line,
      column: expected[i].column,
      category: expected[i].category,
      message: expected[i].message,
    });
});

it("reports nested matches and unreachable arms at the same source locations", async () => {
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
  const previous = await Effect.runPromise(
    typeCheckVirtualFiles({ [file]: source }, { compilerOptions: {} }),
  );
  const next = await checkTypeScript7({ [file]: source });
  for (const code of ["NESTED_MATCH", "UNREACHABLE_MATCH_ARM"]) {
    const expected = previous.diagnostics.find(
      (diagnostic) => diagnostic.code === code,
    );
    const actual = next.find((diagnostic) => diagnostic.code === code);
    expect(expected).toBeDefined();
    expect(actual).toMatchObject({
      file,
      line: expected!.line,
      column: expected!.column,
      category: expected!.category,
      message: expected!.message,
    });
  }
});

it("applies path-scoped no-ts policy to the native checker", async () => {
  const restricted = "src/__ts7_rules__/domain/model.fun";
  const other = "src/__ts7_rules__/other/model.fun";
  const source = "ts { const external = 1; }\nexport value = external";
  const files = { [restricted]: source, [other]: source };
  const options = { noTsPaths: ["src/__ts7_rules__/domain"] };
  const previous = await Effect.runPromise(
    typeCheckVirtualFiles(files, { ...options, compilerOptions: {} }),
  );
  const next = await checkTypeScript7(files, options);
  const expected = previous.diagnostics.find(
    (diagnostic) => diagnostic.diagnosticCode === "FS_POLICY",
  );
  const actual = next.find(
    (diagnostic) => diagnostic.presentation.diagnosticCode === "FS_POLICY",
  );
  expect(expected).toBeDefined();
  expect(actual).toMatchObject({
    file: restricted,
    line: expected!.line,
    column: expected!.column,
    message: expected!.message,
  });
  expect(
    next.some(
      (diagnostic) =>
        diagnostic.file === other &&
        diagnostic.presentation.diagnosticCode === "FS_POLICY",
    ),
  ).toBe(false);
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
  const previous = await Effect.runPromise(
    typeCheckVirtualFiles(files, { cwd, compilerOptions: {} }),
  );
  const next = await checkTypeScript7(files, { cwd });
  expect(previous.success).toBe(true);
  expect(next.filter((diagnostic) => diagnostic.category === "error")).toEqual(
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
  const previous = await Effect.runPromise(
    typeCheckVirtualFiles({ [file]: source }, { compilerOptions: {} }),
  );
  const next = await checkTypeScript7({ [file]: source });
  const selected = (code: number | string | undefined) =>
    code === 2322 || code === "REF_RACE";
  const expected = previous.diagnostics
    .map((diagnostic) => diagnostic.code)
    .filter(selected);
  const actual = next
    .map((diagnostic) => diagnostic.presentation.code)
    .filter(selected);
  expect(expected).toEqual([2322, "REF_RACE"]);
  expect(actual).toEqual(expected);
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
])(
  "shares AST safety rule %s across checker backends",
  async (code, source) => {
    const file = "src/__ts7_rules__/safety.fun";
    const previous = await Effect.runPromise(
      typeCheckVirtualFiles({ [file]: source }, { compilerOptions: {} }),
    );
    const next = await checkTypeScript7({ [file]: source });
    const expected = previous.diagnostics.filter((item) => item.code === code);
    const actual = next.filter((item) => item.code === code);
    expect(expected.length).toBeGreaterThan(0);
    expect(actual).toHaveLength(expected.length);
    for (let i = 0; i < actual.length; i++)
      expect(actual[i]).toMatchObject({
        file,
        line: expected[i].line,
        column: expected[i].column,
        category: expected[i].category,
        message: expected[i].message,
        presentation: {
          explanation: expected[i].explanation,
          suggestedAction: expected[i].suggestedAction,
        },
      });
  },
);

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
  const previous = await Effect.runPromise(
    typeCheckVirtualFiles({ [file]: source }, { compilerOptions: {} }),
  );
  const next = await checkTypeScript7({ [file]: source });
  const expected = previous.diagnostics.find(
    (diagnostic) => diagnostic.code === code,
  );
  const actual = next.find((diagnostic) => diagnostic.code === code);
  expect(expected).toBeDefined();
  expect(actual).toMatchObject({
    file,
    line: expected!.line,
    column: expected!.column,
    category: expected!.category,
    message: expected!.message,
  });
});
