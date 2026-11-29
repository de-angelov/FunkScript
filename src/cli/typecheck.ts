import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { typeCheckFiles } from "../compiler/check.js";
import { FunScriptError } from "../errors.js";
import { Lexer } from "../lexer/lexer.js";
import { Parser } from "../parser/parser.js";
import {
  resolveFunModule,
  sourceFileExists,
} from "../compiler/modules/resolution.js";

/** Include local FunkScript modules in the checker's virtual TypeScript program. */
export const collectCliFiles = (
  entryFiles: string[],
  options?: { cwd?: string },
) =>
  Effect.gen(function* () {
    const files = new Set(
      entryFiles.map((file) =>
        path.resolve(options?.cwd ?? process.cwd(), file),
      ),
    );
    for (const file of files) {
      const source = yield* Effect.tryPromise(() => fs.readFile(file, "utf8"));
      let declarations;
      try {
        declarations = new Parser(
          new Lexer(source, file).tokenize(),
          file,
          source,
        ).parse().body;
      } catch (error) {
        if (!(error instanceof FunScriptError)) throw error;
        continue;
      } // The type checker reports the source's syntax diagnostics.
      for (const declaration of declarations) {
        if (
          declaration.kind !== "ImportDeclaration" &&
          declaration.kind !== "ExportFromDeclaration"
        )
          continue;
        const specifier = declaration.source.parts
          .map((part) => (part.kind === "StringRawPart" ? part.value : ""))
          .join("");
        const target = resolveFunModule(file, specifier, sourceFileExists, {
          directories: true,
        });
        if (target) files.add(target);
      }
    }
    return [...files];
  });

export const checkCliFiles = (
  entryFiles: string[],
  options?: {
    cwd?: string;
    noTs?: boolean;
    noGlobalThis?: boolean;
    barePipelines?: boolean;
    noDeepDestructure?: boolean;
    maxDestructureDepth?: number;
    effectOnly?: string[];
    noTsPaths?: string[];
    noGlobalThisPaths?: string[];
    barePipelinesPaths?: string[];
    noDeepDestructurePaths?: string[];
    allowHoles?: boolean;
    allowHolesPaths?: string[];
    allowEarlyReturns?: boolean;
    allowEarlyReturnsPaths?: string[];
  },
) =>
  Effect.gen(function* () {
    const files = yield* collectCliFiles(entryFiles, options);
    const result = yield* typeCheckFiles(files, {
      cwd: options?.cwd,
      noTs: options?.noTs,
      noGlobalThis: options?.noGlobalThis,
      barePipelines: options?.barePipelines,
      noDeepDestructure: options?.noDeepDestructure,
      maxDestructureDepth: options?.maxDestructureDepth,
      effectOnly: options?.effectOnly,
      allowHoles: options?.allowHoles,
      allowHolesPaths: options?.allowHolesPaths,
      allowEarlyReturns: options?.allowEarlyReturns,
      allowEarlyReturnsPaths: options?.allowEarlyReturnsPaths,
      noTsPaths: options?.noTsPaths,
      noGlobalThisPaths: options?.noGlobalThisPaths,
      barePipelinesPaths: options?.barePipelinesPaths,
      noDeepDestructurePaths: options?.noDeepDestructurePaths,
    });
    if (!result.success) {
      process.exitCode = 1;
      yield* Console.error(result.formattedOutput);
    }
    return result.success;
  });
