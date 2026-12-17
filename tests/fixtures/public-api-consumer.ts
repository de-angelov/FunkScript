import * as root from "funkscript";
import * as prettier from "funkscript/prettier";
import * as record from "funkscript/record";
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
