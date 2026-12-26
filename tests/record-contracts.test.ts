import { describe, expect, it } from "vitest";
import { Effect, Option, Schema } from "effect";
import {
  checkedSync,
  checkedSyncVoid,
  checkedEffect,
  checkedPromise,
  decodeCheckedRecord,
} from "../src/interop/callback.js";
import {
  compile,
  execute,
  expectCompileError,
  typeCheck,
} from "./helpers/index.js";
import { typeCheckVirtualFiles } from "../src/compiler/check.js";
import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import ts from "typescript";

describe("named compile-time record contracts", () => {
  const declaration =
    "schema Props = { label: Option<String>, onChange: Option<(value: String) => Void> }";

  it("keeps Option props inside record contracts", async () => {
    const source =
      'import { Option } from "effect"\n' +
      declaration +
      "\nexport read = (props: Props) => props.label\nexport callback = (props: Props) => props.onChange";
    const checked = await typeCheck(
      source +
        '\nexport missing = read({ label: Option.none(), onChange: Option.none() })\nexport present = read({ label: Option.some("Ada"), onChange: Option.none() })',
      "contract.fun",
    );
    expect(checked.success, checked.formattedOutput).toBe(true);
    const { read, callback } = await execute(source);
    expect(read({ label: Option.none(), onChange: Option.none() })).toEqual(
      Option.none(),
    );
    expect(
      read({ label: Option.some("Ada"), onChange: Option.none() }),
    ).toEqual(Option.some("Ada"));
    const fn = () => {};
    expect(
      callback({ label: Option.none(), onChange: Option.some(fn) }),
    ).toEqual(Option.some(fn));
    expect(
      (
        await typeCheck(
          source +
            "\nexport wrong = read({ label: 1, onChange: Option.none() })",
          "contract.fun",
        )
      ).success,
    ).toBe(false);
    expect(
      (
        await typeCheck(
          declaration +
            "\nexport read = (props: Props) => props.label.toUpperCase()",
          "contract.fun",
        )
      ).success,
    ).toBe(false);
  });

  it("forwards named contracts through verified JSX components", async () => {
    const source =
      declaration +
      "\nexport Target = (props: Props) => <div />\nexport Wrapper = (props: Props) => <Target {...props} />";
    const result = await compile(source, "contract.funx");
    expect(result.typescript).toContain("type Props =");
    expect(result.typescript).toContain("<Target {...props} />");
    expect(result.typescript).not.toContain("PropsFromUnknown");
  });

  it("generates an explicit checked decoder for supported synchronous callbacks", async () => {
    const source =
      "export schema Action = { label: String, run: (value: String) => String }\nexport decode = (input: Unknown) => ActionDecodeChecked(input)";
    const checked = await typeCheck(source, "action.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const { decode } = await execute(source, {
      filename: "action.fun",
      scope: {
        $funkscriptCheckedSync: checkedSync,
        $funkscriptDecodeCheckedRecord: decodeCheckedRecord,
      },
    });
    const fn = (value: string) => value.toUpperCase();
    const action = decode({ label: "save", run: fn });
    expect(action.label).toBe("save");
    expect(action.run("ok")).toBe("OK");
    expect(action.run).not.toBe(fn);
    expect(() => decode({ label: 1, run: fn })).toThrow();
    expect(() => decode({ label: "save", run: 12 })).toThrow();
    expect(() => decode({ label: "save", run: () => 1 }).run("ok")).toThrow();
  }, 60000);

  it("decodes optional React-style callbacks without changing omission or requiring a void return", async () => {
    const source =
      "export schema Props = { label: Option<String>, onClick: () => Void, onVote: (country: String) => Void }\nexport decode = (input: Unknown) => PropsDecodeChecked(input)";
    const checked = await typeCheck(source, "props.funx");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const { decode } = await execute(source, {
      filename: "props.funx",
      scope: {
        $funkscriptCheckedSync: checkedSync,
        $funkscriptCheckedSyncVoid: checkedSyncVoid,
        $funkscriptCheckedEffect: checkedEffect,
        $funkscriptDecodeCheckedRecord: decodeCheckedRecord,
      },
    });
    const missing = decode({ onClick: () => {}, onVote: () => {} });
    expect(missing.label).toEqual(Option.none());
    const explicit = decode({
      label: undefined,
      onClick: () => {},
      onVote: () => {},
    });
    expect(explicit.label).toEqual(Option.none());
    expect(() => decode({ onVote: null })).toThrow();
    expect(() =>
      decode({ label: 1, onClick: () => {}, onVote: () => {} }),
    ).toThrow();
    let count = 0;
    const props = decode({
      onClick: () => {
        count++;
        return 123;
      },
      onVote: (value: string) => {
        expect(value).toBe("BG");
        return 9;
      },
    });
    expect(props.onVote("BG")).toBeUndefined();
    expect(() => props.onVote(42)).toThrow();
    const target = new EventTarget();
    const listener = props.onClick;
    target.addEventListener("vote", listener);
    target.dispatchEvent(new Event("vote"));
    target.removeEventListener("vote", listener);
    target.dispatchEvent(new Event("vote"));
    expect(count).toBe(1);
  }, 60000);

  it("checks nullary tagged unions in optional data and callbacks without replacing values", async () => {
    const source = `export schema RankingOrder =
  | HighestFirst
  | LowestFirst
export schema RankingOrderControlsProps = {
  order: Option<RankingOrder>
  currentOrder: Option<RankingOrder>
  onOrderChange: (order: RankingOrder) => Void
}
export decode = (input: Unknown) => RankingOrderControlsPropsDecodeChecked(input)`;
    const checked = await typeCheck(source, "ranking.funx");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const compiled = await compile(source, "ranking.funx");
    expect(compiled.typescript).toContain(
      "checkedSyncVoid as $funkscriptCheckedSyncVoid",
    );
    expect(compiled.typescript).not.toContain(
      "checkedSync as $funkscriptCheckedSync",
    );
    expect(compiled.typescript).not.toContain(
      "checkedEffect as $funkscriptCheckedEffect",
    );
    const { decode, LowestFirst } = await execute(source, {
      filename: "ranking.funx",
      scope: {
        $funkscriptCheckedSync: checkedSync,
        $funkscriptCheckedSyncVoid: checkedSyncVoid,
        $funkscriptCheckedEffect: checkedEffect,
        $funkscriptDecodeCheckedRecord: decodeCheckedRecord,
      },
    });
    let seen: unknown;
    const props = decode({
      order: LowestFirst,
      onOrderChange: (value: unknown) => {
        seen = value;
      },
    });
    expect(props.order).toEqual(Option.some(LowestFirst));
    props.onOrderChange(LowestFirst);
    expect(seen).toBe(LowestFirst);
    expect(() => decode({ order: { _tag: "Invalid" } })).toThrow();
    expect(() => props.onOrderChange({ _tag: "Invalid" })).toThrow();
    expect(() => decode({ onOrderChange: 42 })).toThrow();
  }, 60000);

  it("validates primitive tagged-union payloads while retaining Data values", async () => {
    const source = `export schema VoteEvent =
  | Select(code: String)
  | Resize(size: Number, active: Boolean)
  | Clear
export schema Props = { event: Option<VoteEvent>, onEvent: (event: VoteEvent) => Void }
export decode = (input: Unknown) => PropsDecodeChecked(input)`;
    const checked = await typeCheck(source, "payload.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const { decode, Select, Resize, Clear } = await execute(source, {
      filename: "payload.fun",
      scope: {
        $funkscriptCheckedSyncVoid: checkedSyncVoid,
        $funkscriptDecodeCheckedRecord: decodeCheckedRecord,
      },
    });
    const event = Select("BG");
    let received: unknown;
    const props = decode({
      event,
      onEvent: (value: unknown) => {
        received = value;
      },
    });
    expect(props.event).toEqual(Option.some(event));
    props.onEvent(event);
    expect(received).toBe(event);
    expect(decode({ event: Clear, onEvent: () => {} }).event).toEqual(
      Option.some(Clear),
    );
    const sized = Resize(2, true);
    expect(decode({ event: sized, onEvent: () => {} }).event).toEqual(
      Option.some(sized),
    );
    expect(() => decode({ event: { _tag: "Select", code: 42 } })).toThrow();
    expect(() => decode({ event: { _tag: "Resize", size: 2 } })).toThrow();
    expect(() =>
      props.onEvent({ _tag: "Resize", size: 2, active: "yes" }),
    ).toThrow();
    expect(() => props.onEvent({ _tag: "Unknown" })).toThrow();
    const unsupported = await compile(
      "schema Payload = { handle: (value: String) => String }\nschema Event = | Selected(value: Payload)\nschema Props = { onEvent: (value: Event) => Void }",
      "unsupported.fun",
    );
    expect(unsupported.typescript).not.toContain("PropsDecodeChecked");
  }, 60000);

  it("validates local record payloads without reconstructing nested Data", async () => {
    const source = `export schema VoteEvent =
  | Selected(country: Country)
  | Cleared
export schema Country = { code: String, likes: Number }
export schema Props = { event: Option<VoteEvent>, onEvent: (event: VoteEvent) => Void }
export decode = (input: Unknown) => PropsDecodeChecked(input)`;
    const checked = await typeCheck(source, "nested.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const { decode, Selected } = await execute(source, {
      filename: "nested.fun",
      scope: {
        $funkscriptCheckedSyncVoid: checkedSyncVoid,
        $funkscriptDecodeCheckedRecord: decodeCheckedRecord,
      },
    });
    const country = { code: "BG", likes: 2 };
    const event = Selected(country);
    let seen: unknown;
    const props = decode({
      event,
      onEvent: (value: unknown) => {
        seen = value;
      },
    });
    expect(props.event).toEqual(Option.some(event));
    expect(Option.getOrThrow(props.event).country).toBe(country);
    props.onEvent(event);
    expect(seen).toBe(event);
    expect(() =>
      decode({
        event: { _tag: "Selected", country: { code: "BG", likes: "bad" } },
      }),
    ).toThrow();
    expect(() =>
      props.onEvent({ _tag: "Selected", country: { code: 1, likes: 1 } }),
    ).toThrow();
  }, 60000);

  it("checks record payloads returned from Effect callbacks", async () => {
    const source = `import { Effect } from "effect"
export schema Country = { code: String }
export schema VoteEvent =
  | Selected(country: Country)
  | Cleared
export schema Handler = { run: (event: VoteEvent) => Effect<VoteEvent, String> }
export decode = (input: Handler) => HandlerDecodeChecked(input)`;
    const checked = await typeCheck(source, "nested-effect.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const { decode, Selected } = await execute(source, {
      filename: "nested-effect.fun",
      scope: {
        $funkscriptCheckedEffect: checkedEffect,
        $funkscriptDecodeCheckedRecord: decodeCheckedRecord,
      },
    });
    const country = { code: "BG" };
    const event = Selected(country);
    const handler = decode({ run: () => Effect.succeed(event) });
    expect(await Effect.runPromise(handler.run(event))).toBe(event);
    const invalid = decode({
      run: () => Effect.succeed({ _tag: "Selected", country: { code: 1 } }),
    });
    const outcome = await Effect.runPromise(Effect.result(invalid.run(event)));
    expect(outcome).toMatchObject({
      _tag: "Failure",
      failure: { _tag: "CallbackBoundaryError", stage: "result" },
    });
  }, 60000);

  it("preserves decoded Option fields across both sides of checked Effect callbacks", async () => {
    const source = `export schema Input = { value: Option<String> }
export schema Handler = { run: (input: Input) => Effect<Input> }
export decode = (handler: Handler) => HandlerDecodeChecked(handler)`;
    const checked = await typeCheck(source, "decoded-callback.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const { decode } = await execute(source, {
      filename: "decoded-callback.fun",
      scope: {
        $funkscriptCheckedEffect: checkedEffect,
        $funkscriptDecodeCheckedRecord: decodeCheckedRecord,
      },
    });
    const input = { value: Option.some("Ada") };
    const handler = decode({
      run: (received: typeof input) => Effect.succeed(received),
    });
    expect(await Effect.runPromise(handler.run(input))).toEqual(input);
  }, 60000);

  it("rejects explicit undefined for a typed optional key", async () => {
    const result = await typeCheck(
      `import { Option } from "effect"
export schema Wire = { name: String |> optionalKey }
export accepted: Wire = { name: Option.getOrUndefined(Option.none()) }`,
      "optional-wire.fun",
    );
    expect(result.success).toBe(false);
    expect(result.formattedOutput).toContain("exactOptionalPropertyTypes");
  });

  it("validates tagged payloads on both sides of an Effect callback", async () => {
    const source = `import { Effect } from "effect"
export schema Event =
  | Selected(code: String)
  | Reset
export schema Handler = { run: (event: Event) => Effect<Event, String> }
export decode = (input: Handler) => HandlerDecodeChecked(input)`;
    const checked = await typeCheck(source, "event-effect.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const { decode, Selected } = await execute(source, {
      filename: "event-effect.fun",
      scope: {
        $funkscriptCheckedEffect: checkedEffect,
        $funkscriptDecodeCheckedRecord: decodeCheckedRecord,
      },
    });
    const event = Selected("BG");
    const handler = decode({ run: (value: unknown) => Effect.succeed(value) });
    expect(await Effect.runPromise(handler.run(event))).toBe(event);
    const invalid = decode({
      run: () => Effect.succeed({ _tag: "Selected", code: 1 }),
    });
    const outcome = await Effect.runPromise(Effect.result(invalid.run(event)));
    expect(outcome).toMatchObject({
      _tag: "Failure",
      failure: { _tag: "CallbackBoundaryError", stage: "result" },
    });
  }, 60000);

  it("uses a directly imported value schema only when its encoding is verified", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "fun-import-codec-"));
    try {
      await mkdir(path.join(root, "node_modules"), { recursive: true });
      await symlink(
        path.resolve("node_modules/effect"),
        path.join(root, "node_modules/effect"),
        "dir",
      );
      await symlink(
        process.cwd(),
        path.join(root, "node_modules/funkscript"),
        "dir",
      );
      await writeFile(
        path.join(root, "country.fun"),
        "export schema Country = { code: String, likes: Number }",
      );
      const source =
        'import { Country as Nation } from "./country.js"\nexport schema Props = { onVote: (country: Nation) => Void }\nexport decode = (input: Unknown) => PropsDecodeChecked(input)';
      const files = {
        "country.fun":
          "export schema Country = { code: String, likes: Number }",
        "props.fun": source,
      };
      const checked = await Effect.runPromise(
        typeCheckVirtualFiles(files, {
          cwd: root,
          compilerOptions: { rootDir: root },
        }),
      );
      expect(checked.success, checked.formattedOutput).toBe(true);
      const compiled = await compile(source, path.join(root, "props.fun"));
      expect(compiled.typescript).toContain("PropsDecodeChecked");
      expect(compiled.typescript).toContain("Schema.Tuple([Nation])");
      const { decode } = await execute(source, {
        filename: path.join(root, "props.fun"),
        scope: {
          Nation: Schema.Struct({ code: Schema.String, likes: Schema.Number }),
          $funkscriptCheckedSync: checkedSync,
          $funkscriptCheckedSyncVoid: checkedSyncVoid,
          $funkscriptCheckedEffect: checkedEffect,
          $funkscriptDecodeCheckedRecord: decodeCheckedRecord,
        },
      });
      let seen: unknown;
      const props = decode({
        onVote: (value: unknown) => {
          seen = value;
        },
      });
      props.onVote({ code: "BG", likes: 2 });
      expect(seen).toEqual({ code: "BG", likes: 2 });
      expect(() => props.onVote({ code: "BG", likes: "bad" })).toThrow();
      const typeOnly = await compile(
        'import type { Country } from "./country.js"\nexport schema Props = { onVote: (country: Country) => Void }',
        path.join(root, "props.fun"),
      );
      expect(typeOnly.typescript).not.toContain("PropsDecodeChecked");
      await writeFile(
        path.join(root, "country.ts"),
        "export type Country = { code: string }",
      );
      const ambiguous = await compile(source, path.join(root, "props.fun"));
      expect(ambiguous.typescript).not.toContain(
        "export const PropsDecodeChecked",
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 60000);

  it("checks directly imported record payloads in tagged callbacks", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "fun-import-payload-"));
    try {
      await mkdir(path.join(root, "node_modules"), { recursive: true });
      await symlink(
        path.resolve("node_modules/effect"),
        path.join(root, "node_modules/effect"),
        "dir",
      );
      await symlink(
        process.cwd(),
        path.join(root, "node_modules/funkscript"),
        "dir",
      );
      const country = "export schema Country = { code: String, likes: Number }";
      await writeFile(path.join(root, "country.fun"), country);
      const source = `import { Country as Nation } from "./country.js"
export schema VoteEvent =
  | Selected(country: Nation)
  | Cleared
export schema Props = { event: Option<VoteEvent>, onEvent: (event: VoteEvent) => Void }
export decode = (input: Unknown) => PropsDecodeChecked(input)`;
      const checked = await Effect.runPromise(
        typeCheckVirtualFiles(
          { "country.fun": country, "events.fun": source },
          { cwd: root, compilerOptions: { rootDir: root } },
        ),
      );
      expect(checked.success, checked.formattedOutput).toBe(true);
      const { decode, Selected } = await execute(source, {
        filename: path.join(root, "events.fun"),
        scope: {
          Nation: Schema.Struct({ code: Schema.String, likes: Schema.Number }),
          $funkscriptCheckedSyncVoid: checkedSyncVoid,
          $funkscriptDecodeCheckedRecord: decodeCheckedRecord,
        },
      });
      const data = { code: "BG", likes: 2 };
      const event = Selected(data);
      let seen: unknown;
      const props = decode({
        event,
        onEvent: (value: unknown) => {
          seen = value;
        },
      });
      props.onEvent(event);
      expect(props.event).toEqual(Option.some(event));
      expect(Option.getOrThrow(props.event).country).toBe(data);
      expect(seen).toBe(event);
      expect(() =>
        props.onEvent({
          _tag: "Selected",
          country: { code: "BG", likes: "bad" },
        }),
      ).toThrow();
      expect(() =>
        decode({ event: { _tag: "Selected", country: { code: 2, likes: 1 } } }),
      ).toThrow();
      const typeOnly = source.replace(
        "import { Country as Nation }",
        "import type { Country as Nation }",
      );
      expect(
        (await compile(typeOnly, path.join(root, "events.fun"))).typescript,
      ).not.toContain("export const PropsDecodeChecked");
      await writeFile(
        path.join(root, "country.ts"),
        "export type Country = { code: string }",
      );
      expect(
        (await compile(source, path.join(root, "events.fun"))).typescript,
      ).not.toContain("export const PropsDecodeChecked");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 60000);

  it("does not replace user decoders or generate unsupported signatures", async () => {
    const owned = await compile(
      "schema Action = { run: (value: String) => String }\nexport ActionDecodeChecked = (value: String) => value",
      "action.fun",
    );
    expect(owned.typescript).not.toContain("$funkscriptDecodeCheckedRecord");
    const unsupported = await compile(
      "schema Service = { run: (values: Map<String, Number>) => Effect<String, String> }",
      "service.fun",
    );
    expect(unsupported.typescript).not.toContain("ServiceDecodeChecked");
    const failure = await typeCheck(
      "schema Service = { run: (values: Map<String, Number>) => Effect<String, String> }\nexport decode = (input: Unknown) => ServiceDecodeChecked(input)",
      "service.fun",
    );
    expect(failure.formattedOutput).toContain(
      "has no generated checked decoder for this signature",
    );
  });

  it("generates a typed Effect boundary with a widened failure channel", async () => {
    const source = `import { Effect } from "effect"
export schema Request = { code: String }
export schema Reply = { count: Number }
export schema Failure = { code: String }
export schema Handler = { submit: (request: Request) => Effect<Reply, Failure> }
export decode = (input: Handler) => HandlerDecodeChecked(input)`;
    const checked = await typeCheck(source, "handler.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const unsafe = await typeCheck(
      source +
        "\nexport unsafe = (input: Handler): Handler => HandlerDecodeChecked(input)",
      "handler.fun",
    );
    expect(unsafe.success).toBe(false);
    const untrusted = await typeCheck(
      source +
        "\nexport decodeUnknown = (input: Unknown) => HandlerDecodeChecked(input)",
      "handler.fun",
    );
    expect(untrusted.success).toBe(false);
    const { decode } = await execute(source, {
      filename: "handler.fun",
      scope: {
        $funkscriptCheckedSync: checkedSync,
        $funkscriptCheckedEffect: checkedEffect,
        $funkscriptDecodeCheckedRecord: decodeCheckedRecord,
      },
    });
    let calls = 0;
    const handler = decode({
      submit: () => {
        calls++;
        return Effect.succeed({ count: 4 });
      },
    });
    const pending = handler.submit({ code: "BG" });
    expect(calls).toBe(0);
    expect(await Effect.runPromise(pending)).toEqual({ count: 4 });
    expect(calls).toBe(1);
    const invalid = decode({ submit: () => Effect.succeed({ count: "bad" }) });
    const invalidResult = await Effect.runPromise(
      Effect.result(invalid.submit({ code: "BG" })),
    );
    expect(invalidResult).toMatchObject({
      _tag: "Failure",
      failure: { _tag: "CallbackBoundaryError", stage: "result" },
    });
    const domain = { code: "storage_failed" };
    const fails = decode({ submit: () => Effect.fail(domain) });
    expect(
      await Effect.runPromise(Effect.result(fails.submit({ code: "BG" }))),
    ).toMatchObject({ _tag: "Failure", failure: domain });
  }, 60000);

  it("preserves declared Effect service requirements in the checked type", async () => {
    const output = await compile(
      "export schema Worker = { run: (value: String) => Effect<String, String, Boolean> }",
      "worker.fun",
    );
    expect(output.typescript).toContain(
      "string | $funkscriptCallbackBoundaryError, boolean",
    );
  });

  it("exports the checked decoder across FunkScript modules", async () => {
    const files = {
      "action.fun":
        "export schema Action = { label: String, run: (value: String) => String }",
      "caller.fun":
        'import { ActionDecodeChecked } from "./action.js"\nexport decode = (input: Unknown) => ActionDecodeChecked(input)',
    };
    const checked = await Effect.runPromise(
      typeCheckVirtualFiles(files, {
        compilerOptions: { rootDir: process.cwd() },
      }),
    );
    expect(checked.success, checked.formattedOutput).toBe(true);
  }, 60000);

  it("checks callback signatures for TypeScript callers", async () => {
    const good = await typeCheck(
      'import { Option } from "effect"\n' +
        declaration +
        "\nts { const props: Props = { label: Option.none(), onChange: Option.some((value: string) => {}) }; }",
      "contract.fun",
    );
    expect(good.success, good.formattedOutput).toBe(true);
    const bad = await typeCheck(
      'import { Option } from "effect"\n' +
        declaration +
        "\nts { const props: Props = { label: Option.none(), onChange: Option.some((value: number) => {}) }; }",
      "contract.fun",
    );
    expect(bad.success).toBe(false);
  });

  it("resolves type-only imports and forwards contracts across modules", async () => {
    const files = {
      "props.fun": "export " + declaration,
      "target.funx":
        'import type { Props } from "./props.js"\nexport Target = (props: Props) => <div />',
      "wrapper.funx":
        'import type { Props } from "./props.js"\nimport { Target } from "./target.js"\nexport Wrapper = (props: Props) => <Target {...props} />',
    };
    const result = await Effect.runPromise(
      typeCheckVirtualFiles(files, {
        compilerOptions: { rootDir: process.cwd() },
      }),
    );
    expect(result.success, result.formattedOutput).toBe(true);
  });

  it("recovers optional field semantics from an emitted TypeScript package", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "fun-contract-package-"));
    try {
      const modules = path.join(root, "node_modules");
      await mkdir(path.join(modules, "props-pkg"), { recursive: true });
      await symlink(
        path.resolve("node_modules/effect"),
        path.join(modules, "effect"),
        "dir",
      );
      const compiled = await compile("export " + declaration, "props.fun");
      const emitted = ts.transpileDeclaration(compiled.typescript, {
        compilerOptions: { declaration: true, emitDeclarationOnly: true },
      });
      expect(emitted.outputText).toContain("$funkscriptRecordContract");
      await writeFile(
        path.join(modules, "props-pkg/package.json"),
        '{"name":"props-pkg","types":"index.d.ts"}',
      );
      await writeFile(
        path.join(modules, "props-pkg/index.d.ts"),
        emitted.outputText,
      );
      const source =
        'import type { Props } from "props-pkg"\nexport read = (props: Props) => props.label';
      const { read } = await execute(source, {
        filename: path.join(root, "caller.fun"),
      });
      expect(read({ label: Option.none(), onChange: Option.none() })).toEqual(
        Option.none(),
      );
      expect(
        read({ label: Option.some("Ada"), onChange: Option.none() }),
      ).toEqual(Option.some("Ada"));
      const checked = await Effect.runPromise(
        typeCheckVirtualFiles(
          { "caller.fun": source },
          { cwd: root, compilerOptions: { rootDir: root, types: [] } },
        ),
      );
      expect(checked.success, checked.formattedOutput).toBe(true);
      const unsafe = await Effect.runPromise(
        typeCheckVirtualFiles(
          { "caller.fun": source + ".toUpperCase()" },
          { cwd: root, compilerOptions: { rootDir: root, types: [] } },
        ),
      );
      expect(unsafe.success).toBe(false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("supports contracts with optional records inside containers, unions, and callbacks", async () => {
    // 1. Inline parameter record with array of optional records and optional callback
    const inlineSource = `
export renderTable = (props: { columns: Array<{ width: Option<Number> }>, title: Option<String>, onSelect: (row: Option<{ id: Option<String> }>) => Void }) => props.title
`;
    const inlineCompiled = await compile(inlineSource, "table.fun");
    expect(inlineCompiled.typescript).toContain("props.title");

    // 2. Package contract with array of Option records and union with Option records
    const root = await mkdtemp(path.join(tmpdir(), "fun-complex-contract-"));
    try {
      const modules = path.join(root, "node_modules");
      await mkdir(path.join(modules, "complex-pkg"), { recursive: true });
      await symlink(
        path.resolve("node_modules/effect"),
        path.join(modules, "effect"),
        "dir",
      );

      const contractSource =
        'export schema ComplexProps = { title: Option<String>, columns: Array<{ width: Option<Number> }>, branch: { kind: "a", opt: Option<String> } | { kind: "b" }, onSelect: (row: Option<{ id: Option<String> }>) => Void }';
      const compiled = await compile(contractSource, "complex.fun");
      const emitted = ts.transpileDeclaration(compiled.typescript, {
        compilerOptions: { declaration: true, emitDeclarationOnly: true },
      });
      expect(emitted.outputText).toContain("$funkscriptRecordContract");

      await writeFile(
        path.join(modules, "complex-pkg/package.json"),
        '{"name":"complex-pkg","types":"index.d.ts"}',
      );
      await writeFile(
        path.join(modules, "complex-pkg/index.d.ts"),
        emitted.outputText,
      );

      const source =
        'import type { ComplexProps } from "complex-pkg"\nexport readTitle = (props: ComplexProps) => props.title\nexport readColumns = (props: ComplexProps) => props.columns';
      const { readTitle, readColumns } = await execute(source, {
        filename: path.join(root, "caller.fun"),
      });
      expect(
        readTitle({
          title: Option.none(),
          columns: [],
          branch: { kind: "b" },
          onSelect: () => {},
        }),
      ).toEqual(Option.none());
      expect(
        readTitle({
          title: Option.some("My Table"),
          columns: [{ width: Option.some(100) }],
          branch: { kind: "b" },
          onSelect: () => {},
        }),
      ).toEqual(Option.some("My Table"));
      expect(
        readColumns({ columns: [{ width: 100 }], branch: { kind: "b" } }),
      ).toEqual([{ width: 100 }]);

      const checked = await Effect.runPromise(
        typeCheckVirtualFiles(
          { "caller.fun": source },
          { cwd: root, compilerOptions: { rootDir: root, types: [] } },
        ),
      );
      expect(checked.success, checked.formattedOutput).toBe(true);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("rejects runtime decoding and unsafe uses of static contracts", async () => {
    const missingDecoder = await typeCheck(
      declaration +
        "\nexport decode = (value: Unknown) => PropsFromUnknown(value)",
      "contract.fun",
    );
    expect(missingDecoder.success).toBe(false);
    expect(missingDecoder.formattedOutput).toContain(
      "compile-time record contract and has no generated FromUnknown decoder",
    );
    await expectCompileError(
      declaration + "\nexport read = (value: SchemaInput<Props>) => value",
      /no encoded schema input type/,
    );
    const shadowed = await typeCheck(
      declaration +
        '\nexport read = (PropsFromUnknown: (value: String) => String) => PropsFromUnknown("ok")',
      "contract.fun",
    );
    expect(shadowed.success, shadowed.formattedOutput).toBe(true);
    await expectCompileError(
      declaration + "\nexport value = Props",
      /compile-time record contract/,
    );
    const entryCompiled = await compile(
      declaration + "\nexport js entry = (props: Props) => props.label",
      "entry.fun",
    );
    expect(entryCompiled.typescript).toContain("PropsDecodeChecked");
  });

  it("automatically derives runtime schema fields from compile-time record contracts", async () => {
    const source = `
schema Address = { street: String, suite: Option<String> }
export ts schema User = { name: String, address: Address }
export readStreet = (user: User) => user.address.street
`;
    const checked = await typeCheck(source, "contract-in-schema.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const compiled = await compile(source, "contract-in-schema.fun");
    expect(compiled.typescript).toContain("address: Address");
    expect(compiled.typescript).toContain("const Address = Schema.Struct({");
    const { UserFromUnknown, readStreet } = await execute(source);
    const user = UserFromUnknown({
      name: "Alice",
      address: { street: "123 Main St", suite: "Apt 4" },
    });
    expect(readStreet(user)).toBe("123 Main St");
  });

  it("supports record contracts and structural types as generic schema arguments", async () => {
    const source = `
schema Address = { street: String, suite: Option<String> }
export schema Box<T> = { value: T }
export schema AddressEnvelope = { box: Box<Address> }
export schema PointEnvelope = { box: Box<{ x: Number, y: Number }> }
export schema MixedEnvelope = { box: Box<String | Number> }
export readAddressStreet = (env: AddressEnvelope) => env.box.value.street
export readPointX = (env: PointEnvelope) => env.box.value.x
`;
    const checked = await typeCheck(source, "contract-generic-schema.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const {
      AddressEnvelopeFromUnknown,
      readAddressStreet,
      PointEnvelopeFromUnknown,
      readPointX,
    } = await execute(source);
    const addrEnv = AddressEnvelopeFromUnknown({
      box: { value: { street: "456 Elm St" } },
    });
    expect(readAddressStreet(addrEnv)).toBe("456 Elm St");
    const ptEnv = PointEnvelopeFromUnknown({
      box: { value: { x: 42, y: 100 } },
    });
    expect(readPointX(ptEnv)).toBe(42);
  });

  it("derives runtime schema when aliasing record contracts via export ts schema", async () => {
    const source = `
schema Address = { street: String, zip: Option<String> }
export ts schema AddressSchema = Address
export readZip = (addr: AddressSchema) => addr.zip
`;
    const checked = await typeCheck(source, "contract-alias-schema.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const compiled = await compile(source, "contract-alias-schema.fun");
    expect(compiled.typescript).toContain("const Address = Schema.Struct({");
    expect(compiled.typescript).toContain(
      "export const AddressSchema = Address;",
    );
    const { AddressSchemaFromUnknown, readZip } = await execute(source);
    const decoded = AddressSchemaFromUnknown({
      street: "789 Pine Rd",
      zip: "90210",
    });
    expect(readZip(decoded)).toEqual(Option.some("90210"));
    const decodedNoZip = AddressSchemaFromUnknown({ street: "789 Pine Rd" });
    expect(readZip(decodedNoZip)).toEqual(Option.none());
    expect(() => AddressSchemaFromUnknown({ zip: "90210" })).toThrow();
  });
  it("decodes Option callback fields, defaults, literal fields, and Promise callbacks", async () => {
    const source = `export schema Props = {
  label: String = "untitled"
  kind: "save" | "delete"
  onClick: Option<(value: String) => Void>
  run: (value: Number) => String
  loadNumber: (value: String) => Promise<Number>
}
export decode = (input: Unknown) => PropsDecodeChecked(input)`;
    const checked = await typeCheck(source, "mixed.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const { decode } = await execute(source, {
      filename: "mixed.fun",
      scope: {
        $funkscriptCheckedSync: checkedSync,
        $funkscriptCheckedSyncVoid: checkedSyncVoid,
        $funkscriptCheckedPromise: checkedPromise,
        $funkscriptDecodeCheckedRecord: decodeCheckedRecord,
      },
    });
    const rawRun = (n: number) => String(n + 1);
    const rawFetch = async (s: string) => Number(s) + 1;
    const sharedListener = () => {};
    const omitted = decode({ kind: "save", run: rawRun, loadNumber: rawFetch });
    expect(omitted.label).toBe("untitled");
    expect(omitted.kind).toBe("save");
    expect(omitted.onClick).toEqual(Option.none());
    expect(omitted.run(2)).toBe("3");
    expect(await omitted.loadNumber("2")).toBe(3);
    const explicitNull = decode({
      label: "x",
      kind: "delete",
      onClick: null,
      run: rawRun,
      loadNumber: rawFetch,
    });
    expect(explicitNull.onClick).toEqual(Option.none());
    let seen: string | undefined;
    const present = decode({
      kind: "save",
      onClick: (value: unknown) => {
        seen = value as string;
        return 99;
      },
      run: rawRun,
      loadNumber: rawFetch,
    });
    expect(present.onClick).toEqual(Option.some(expect.any(Function)));
    Option.getOrThrow(present.onClick)("BG");
    expect(seen).toBe("BG");
    expect(() =>
      decode({ kind: "other", run: rawRun, loadNumber: rawFetch }),
    ).toThrow();
    expect(() =>
      decode({
        kind: "save",
        onClick: 12,
        run: rawRun,
        loadNumber: rawFetch,
      }),
    ).toThrow();
    expect(() =>
      decode({ kind: "save", run: () => 1, loadNumber: rawFetch }).run(1),
    ).toThrow();
    const badPromise = decode({
      kind: "save",
      run: rawRun,
      loadNumber: () => Promise.resolve("bad"),
    });
    await expect(badPromise.loadNumber("2")).rejects.toMatchObject({
      _tag: "CallbackBoundaryError",
      stage: "result",
    });
    // Repeated decodes of the same callback retain wrapper identity for listeners.
    const shared = Option.getOrThrow(
      decode({
        kind: "save",
        onClick: sharedListener,
        run: rawRun,
        loadNumber: rawFetch,
      }).onClick,
    );
    const sharedAgain = Option.getOrThrow(
      decode({
        kind: "save",
        onClick: sharedListener,
        run: rawRun,
        loadNumber: rawFetch,
      }).onClick,
    );
    expect(shared).toBe(sharedAgain);
  }, 60000);

  it("supports rest callback parameters and mixed sync/Effect/Promise contracts", async () => {
    const source = `import { Effect } from "effect"
export schema Handler = {
  log: (prefix: String, ...values: Array<Number>) => String
  notify: (...values: Array<String>) => Void
  save: (value: String) => Promise<Number>
  load: (id: String) => Effect<Number, String>
  onClick: Option<(value: String) => Effect<String, String>>
}
export decode = (input: Handler) => HandlerDecodeChecked(input)`;
    const checked = await typeCheck(source, "mixed-effect.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const compiled = await compile(source, "mixed-effect.fun");
    expect(compiled.typescript).toContain("HandlerChecked");
    expect(compiled.typescript).toContain(
      "checkedPromise as $funkscriptCheckedPromise",
    );
    expect(compiled.typescript).toContain(
      "Option.Option<(value: string) => Effect.Effect<string, string | $funkscriptCallbackBoundaryError, never>>",
    );
    const { decode } = await execute(source, {
      filename: "mixed-effect.fun",
      scope: {
        $funkscriptCheckedSync: checkedSync,
        $funkscriptCheckedSyncVoid: checkedSyncVoid,
        $funkscriptCheckedPromise: checkedPromise,
        $funkscriptCheckedEffect: checkedEffect,
        $funkscriptDecodeCheckedRecord: decodeCheckedRecord,
      },
    });
    let logged: unknown;
    const handler = decode({
      log: (...values: unknown[]) => {
        logged = values;
        return String(values.length);
      },
      notify: () => 42,
      save: async (value: string) => Number(value) + 1,
      load: (id: string) => Effect.succeed(id.length),
    });
    expect(handler.log("p", 1, 2)).toBe("3");
    expect(logged).toEqual(["p", 1, 2]);
    expect(() => handler.log("p", 1, "bad" as unknown as number)).toThrow();
    expect(handler.notify("a", "b")).toBeUndefined();
    expect(await handler.save("4")).toBe(5);
    expect(await Effect.runPromise(handler.load("ab"))).toBe(2);
    expect(handler.onClick).toEqual(Option.none());
    const withOptional = decode({
      log: () => "ok",
      notify: () => {},
      save: async () => 1,
      load: () => Effect.succeed(1),
      onClick: (value: unknown) => Effect.succeed(String(value).toUpperCase()),
    });
    const checkedOnClick = Option.getOrThrow(withOptional.onClick);
    expect(await Effect.runPromise(checkedOnClick("hi"))).toBe("HI");
    const bad = Option.getOrThrow(
      decode({
        log: () => "ok",
        notify: () => {},
        save: async () => 1,
        load: () => Effect.succeed(1),
        onClick: () => Effect.succeed(42),
      }).onClick,
    );
    const badResult = await Effect.runPromise(Effect.result(bad("hi")));
    expect(badResult).toMatchObject({
      _tag: "Failure",
      failure: { _tag: "CallbackBoundaryError", stage: "result" },
    });
  }, 60000);

  it("uses local refined data schemas in generated callbacks and data fields", async () => {
    const source = `export schema Positive = Number |> Schema.check(Schema.isGreaterThan(0))
export schema Action = {
  label: String |> Schema.check(Schema.isMinLength(1))
  amount: Positive
  run: (value: Positive) => Positive
}
export decode = (input: Unknown) => ActionDecodeChecked(input)`;
    const checked = await typeCheck(source, "refined.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const { decode } = await execute(source, {
      filename: "refined.fun",
      scope: {
        $funkscriptCheckedSync: checkedSync,
        $funkscriptDecodeCheckedRecord: decodeCheckedRecord,
      },
    });
    let seen: unknown;
    const action = decode({
      label: "ok",
      amount: 2,
      run: (value: unknown) => {
        seen = value;
        return Number(value) * 2;
      },
    });
    expect(action.amount).toBe(2);
    expect(action.run(3)).toBe(6);
    expect(seen).toBe(3);
    expect(() => decode({ label: "", amount: 2, run: () => 1 })).toThrow();
    expect(() => decode({ label: "ok", amount: -1, run: () => 1 })).toThrow();
    expect(() =>
      decode({ label: "ok", amount: 2, run: () => 0 }).run(1),
    ).toThrow();
    expect(() => action.run(-1)).toThrow();
  }, 60000);

  it("uses imported refined data schemas in generated checked decoders", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "fun-import-refined-"));
    try {
      await mkdir(path.join(root, "node_modules"), { recursive: true });
      await symlink(
        path.resolve("node_modules/effect"),
        path.join(root, "node_modules/effect"),
        "dir",
      );
      await symlink(
        process.cwd(),
        path.join(root, "node_modules/funkscript"),
        "dir",
      );
      const positive = `export schema Positive = Number |> Schema.check(Schema.isGreaterThan(0))
export schema Action = { amount: Positive, run: (value: Positive) => Positive }`;
      const source = `import { Positive } from "./positive.js"
export schema Props = { amount: Positive, run: (value: Positive) => Positive }
export decode = (input: Unknown) => PropsDecodeChecked(input)`;
      const files = { "positive.fun": positive, "props.fun": source };
      await writeFile(path.join(root, "positive.fun"), positive);
      await writeFile(path.join(root, "props.fun"), source);
      const checked = await Effect.runPromise(
        typeCheckVirtualFiles(files, {
          cwd: root,
          compilerOptions: { rootDir: root },
        }),
      );
      expect(checked.success, checked.formattedOutput).toBe(true);
      const compiled = await compile(source, path.join(root, "props.fun"));
      expect(compiled.typescript).toContain("export const PropsDecodeChecked");
      const compiledPositive = await compile(
        positive,
        path.join(root, "positive.fun"),
      );
      expect(compiledPositive.typescript).toContain("Positive");
      const PositiveSchema = Schema.Number.pipe(
        Schema.check(Schema.isGreaterThan(0)),
      );
      const { decode } = await execute(source, {
        filename: path.join(root, "props.fun"),
        scope: {
          Positive: PositiveSchema,
          $funkscriptCheckedSync: checkedSync,
          $funkscriptDecodeCheckedRecord: decodeCheckedRecord,
        },
      });
      const decoded = decode({
        amount: 2,
        run: (value: unknown) => Number(value) + 1,
      });
      expect(decoded.amount).toBe(2);
      expect(decoded.run(3)).toBe(4);
      expect(() => decoded.run(-1)).toThrow();
      expect(() => decode({ amount: 0, run: () => 1 })).toThrow();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 60000);
  it("supports array and Record containers in generated data and callback schemas", async () => {
    const source = `export schema Props = {
  items: Array<String>
  counts: Record<String, Number>
  onItems: (items: Array<String>) => Array<String>
  onCounts: (counts: Record<String, Number>) => Record<String, Number>
  onSubmit: (items: Array<String>) => Void
}
export decode = (input: Unknown) => PropsDecodeChecked(input)`;
    const checked = await typeCheck(source, "containers.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const compiled = await compile(source, "containers.fun");
    expect(compiled.typescript).toContain("export const PropsDecodeChecked");
    expect(compiled.typescript).toContain("Schema.Array(Schema.String)");
    expect(compiled.typescript).toContain(
      "Schema.Record(Schema.String, Schema.Number)",
    );
    const { decode } = await execute(source, {
      filename: "containers.fun",
      scope: {
        $funkscriptCheckedSync: checkedSync,
        $funkscriptCheckedSyncVoid: checkedSyncVoid,
        $funkscriptDecodeCheckedRecord: decodeCheckedRecord,
      },
    });
    let submitted: unknown;
    const props = decode({
      items: ["a", "b"],
      counts: { x: 1, y: 2 },
      onItems: (items: unknown) =>
        (items as string[]).map((item) => item.toUpperCase()),
      onCounts: (counts: unknown) => {
        const record = counts as Record<string, number>;
        return Object.fromEntries(
          Object.entries(record).map(([key, value]) => [key, value + 1]),
        );
      },
      onSubmit: (items: unknown) => {
        submitted = items;
        return 99;
      },
    });
    expect(props.items).toEqual(["a", "b"]);
    expect(props.counts).toEqual({ x: 1, y: 2 });
    expect(props.onItems(["a", "b"])).toEqual(["A", "B"]);
    expect(props.onCounts({ x: 1, y: 2 })).toEqual({ x: 2, y: 3 });
    expect(props.onSubmit(["a", "b"])).toBeUndefined();
    expect(submitted).toEqual(["a", "b"]);
    expect(() => props.onItems(["a", 2 as unknown as string])).toThrow();
    expect(() => props.onCounts({ x: "bad" as unknown as number })).toThrow();
    expect(() =>
      decode({
        items: [1],
        counts: {},
        onItems: () => [],
        onCounts: () => ({}),
        onSubmit: () => {},
      }),
    ).toThrow();
  }, 60000);

  it("validates richer tagged-union payloads through their runtime schema", async () => {
    const source = `export schema Payload = { tags: Option<String>, values: Array<Number> }
export schema Event =
  | Updated(payload: Payload)
  | Reset
export schema Props = {
  event: Option<Event>
  onEvent: (event: Event) => Void
}
export decode = (input: Unknown) => PropsDecodeChecked(input)`;
    const checked = await typeCheck(source, "rich-tagged.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const compiled = await compile(source, "rich-tagged.fun");
    expect(compiled.typescript).toContain("export const PropsDecodeChecked");
    expect(compiled.typescript).toContain("Schema.Tuple([Event])");
    const { decode, Reset } = await execute(source, {
      filename: "rich-tagged.fun",
      scope: {
        $funkscriptCheckedSyncVoid: checkedSyncVoid,
        $funkscriptDecodeCheckedRecord: decodeCheckedRecord,
      },
    });
    let seen: unknown;
    const props = decode({
      event: { _tag: "Updated", payload: { tags: "hot", values: [1, 2] } },
      onEvent: (event: unknown) => {
        seen = event;
      },
    });
    const decodedEvent = Option.getOrThrow(props.event);
    expect(decodedEvent).toMatchObject({ _tag: "Updated" });
    expect(
      (decodedEvent as { payload: { tags: unknown; values: unknown } }).payload
        .tags,
    ).toEqual(Option.some("hot"));
    expect(
      (decodedEvent as { payload: { tags: unknown; values: unknown } }).payload
        .values,
    ).toEqual([1, 2]);
    props.onEvent(decodedEvent);
    expect(seen).toMatchObject({ _tag: "Updated" });
    expect(decode({ event: Reset, onEvent: () => {} }).event).toEqual(
      Option.some(Reset),
    );
    expect(() =>
      decode({
        event: { _tag: "Updated", payload: { tags: 1, values: [1] } },
        onEvent: () => {},
      }),
    ).toThrow();
    expect(() =>
      decode({
        event: { _tag: "Updated", payload: { tags: "hot", values: ["bad"] } },
        onEvent: () => {},
      }),
    ).toThrow();
  }, 60000);
});
