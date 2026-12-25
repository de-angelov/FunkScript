import { Effect, Option, Schema } from "effect";
import {
  type InferInput,
  parse,
  parseAsync,
  pipe,
  pipeAsync,
  string,
  transform,
  transformAsync,
} from "valibot";
import * as root from "funkscript";
import * as prettier from "funkscript/prettier";
import * as record from "funkscript/record";
import * as adapters from "funkscript/schema";
import * as zod from "funkscript/zod";
import * as valibot from "funkscript/valibot";
import * as vite from "funkscript/vite";
import * as bun from "funkscript/bun";
import * as bunPreload from "funkscript/bun/preload";
import * as esbuild from "funkscript/esbuild";
import * as testing from "funkscript/test";
import * as callback from "funkscript/callback";
import * as js from "funkscript/js";
import * as runtime from "funkscript/runtime";
import * as guards from "funkscript/effect";

const values = [
  root.compileString,
  root.checkString,
  root.typeCheckSource,
  root.typeCheckFiles,
  root.format,
  root.checkFormat,
  root.Parser,
  root.Lexer,
  root.Emitter,
  root.IncrementalBuildSession,
  root.queryFiles,
  root.auditEscapeHatches,
  prettier.default,
  record.optionalProperty,
  record.omit,
  adapters.fromZod,
  adapters.toZod,
  adapters.fromValibot,
  adapters.toValibot,
  zod.fromZod,
  zod.toZod,
  valibot.fromValibotSchema,
  valibot.toValibotSchema,
  vite.funkscriptPlugin,
  bun.funkscriptBunPlugin,
  bun.TypeView,
  bunPreload.default,
  esbuild.funkscriptEsbuildPlugin,
  esbuild.TypeView,
  testing.describe,
  testing.expect,
  callback.checkedSync,
  callback.checkedEffect,
  js.jsInterop,
  runtime.withDefault,
];

function verifyEffectGuardTypes(input: Option.Option<string>, value: unknown) {
  const missing = { _tag: "Missing" } as const;
  const guarded: Effect.Effect<string, typeof missing> =
    input.pipe(guards.requireSomeOr(missing));
  const isNumber = (value: unknown) => typeof value === "number";
  const narrowed: Effect.Effect<number, typeof missing> = guards.requireOr(
    isNumber,
    missing,
  )(value);
  // @ts-expect-error A number refinement cannot yield a string.
  const wrong: Effect.Effect<string, typeof missing> = narrowed;
  return [guarded, narrowed, wrong];
}
void verifyEffectGuardTypes;

type PublicTypes =
  | root.CompileOptions
  | root.CompileResult
  | root.TypeCheckResult
  | root.TypeCheckDiagnostic
  | vite.FunkScriptPluginOptions
  | bun.BunPluginOptions
  | esbuild.EsbuildPluginOptions;

void values;
export type { PublicTypes };

function verifyTestingTypes() {
  testing.describe("suite", () => {
    testing.it("passes", () => {
      testing.expect("value").toBe("value");
      testing.expect({ count: 1 }).toEqual({ count: 1 });
      testing.expect([1, 2]).toHaveLength(2);
      testing.expect("value").not.toBe("other");
      testing.expect(Promise.resolve(1)).resolves.toBe(1);
    });
    testing.test.skip("skipped", () => {});
    testing.beforeEach(() => {});
    testing.afterEach(() => {});
    const mock = testing.vi.fn((value: number) => value * 2);
    mock.mockReturnValue(4);
    testing.expect(mock).toHaveBeenCalledTimes(0);
    testing.assert(true);
  });
}
void verifyTestingTypes;

function verifyValibotTypes() {
  const amount = valibot.toValibot(Schema.NumberFromString);
  const encoded: InferInput<typeof amount> = "42";
  const decoded: number = parse(amount, encoded);
  // @ts-expect-error The input is the encoded string, before decoding.
  const invalid: InferInput<typeof amount> = 42;
  const asyncAmount = valibot.toValibot(Schema.NumberFromString, {
    async: true,
  });
  const pending: Promise<number> = parseAsync(asyncAmount, encoded);
  const syncWrapped = valibot.fromValibot(
    pipe(string(), transform(Number)),
  );
  const syncValue: number = syncWrapped("42");
  const asyncWrapped = valibot.fromValibot(
    pipeAsync(
      string(),
      transformAsync(async (s) => Number(s)),
    ),
  );
  const asyncCodec: Schema.Codec<number, string> = asyncWrapped;
  // @ts-expect-error Async validation requires an Effect or Promise decoder.
  asyncWrapped("42");
  return [decoded, invalid, pending, syncValue, asyncCodec];
}
void verifyValibotTypes;
