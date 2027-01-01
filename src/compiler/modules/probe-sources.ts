import { dirname, resolve } from "node:path";
import { collectFunSourceGraph } from "./source-graph.js";
import { funSourceToTypeScriptFile } from "./source-files.js";
import type { Program } from "../../ast/types.js";
import { createElaboratedEmitter } from "../elaborate.js";
import { inferPipelineCompanions } from "../pipelines/companions.js";
import { resolveImportedFacts } from "../schemas/imported-facts.js";
import { TypeScriptCompilationContext } from "../typescript-context.js";
import { runWithProbeSession } from "../typescript7-probe.js";
import { FunkScriptError, isFileNotFoundError } from "../../errors.js";
import { Lexer } from "../../lexer/lexer.js";
import { Parser } from "../../parser/parser.js";

export interface ProbeImportSources {
  virtualSources: Map<string, string>;
  auxiliary: ReadonlyMap<string, string>;
}

export interface AuxiliaryModuleEntry {
  readonly file: string;
  readonly virtualFile: string;
  readonly ast: Program;
}

/**
 * Emit auxiliary TypeScript for imported `.fun`/`.funx` modules so downstream
 * TS7 probes see accurate exported types (including cross-module schema/service
 * facts and inferred pipeline return types).
 */
export function buildProbeAuxiliaries(
  entries: readonly AuxiliaryModuleEntry[],
  virtualSources: ReadonlyMap<string, string>,
  precompiled?: ReadonlyMap<string, string>,
): Map<string, string> {
  const auxiliary = new Map<string, string>();
  const needsPipelineResolution: Array<{
    readonly entry: AuxiliaryModuleEntry;
    readonly importedFacts: ReturnType<typeof resolveImportedFacts>;
  }> = [];

  for (const entry of entries) {
    const cachedTs = precompiled?.get(entry.file);
    if (cachedTs !== undefined) {
      auxiliary.set(entry.virtualFile, cachedTs);
      continue;
    }
    try {
      const importedFacts = resolveImportedFacts(
        entry.ast,
        entry.file,
        virtualSources,
      );
      let hasAmbiguousPipeline = false;
      const emitted = createElaboratedEmitter(entry.ast, undefined, {
        allowAmbiguousPipeline: true,
        onAmbiguousPipeline: () => {
          hasAmbiguousPipeline = true;
        },
        ...importedFacts,
      }).emit();
      auxiliary.set(entry.virtualFile, emitted);
      if (hasAmbiguousPipeline) {
        needsPipelineResolution.push({ entry, importedFacts });
      }
    } catch (error) {
      if (!(error instanceof FunkScriptError)) throw error;
    }
  }

  if (needsPipelineResolution.length > 0) {
    runWithProbeSession(() => {
      for (const { entry, importedFacts } of needsPipelineResolution) {
        try {
          const auxWithoutSelf = new Map<string, string>();
          for (const [k, v] of auxiliary) {
            if (k !== entry.virtualFile) auxWithoutSelf.set(k, v);
          }
          const auxContext = new TypeScriptCompilationContext(entry.file);
          auxContext.setAuxiliarySources(auxWithoutSelf);
          const inferred = inferPipelineCompanions(
            entry.ast,
            auxContext,
            importedFacts,
            true,
          );
          const resolved = createElaboratedEmitter(entry.ast, undefined, {
            allowAmbiguousPipeline: true,
            pipelineCompanions: inferred,
            stageResolutions: inferred.stageResolutions,
            directCallResolutions: inferred.directCallResolutions,
            constructorCalls: inferred.constructorCalls,
            schemaCodecMembers: inferred.schemaCodecMembers,
            ...importedFacts,
          }).emit();
          auxiliary.set(entry.virtualFile, resolved);
        } catch (error) {
          if (!(error instanceof FunkScriptError)) throw error;
        }
      }
    });
  }

  return auxiliary;
}

/** Load the transitive FunkScript imports needed by a single-file TS probe. */
export function collectProbeImportSources(
  filename: string,
  source: string,
  openSources: ReadonlyMap<string, string> = new Map(),
  parsedProgram?: Program,
): ProbeImportSources {
  const absolute = resolve(filename);
  const sources = new Map(openSources);
  sources.set(absolute, source);

  let graph;
  try {
    graph = collectFunSourceGraph([absolute], {
      cwd: dirname(absolute),
      sources,
      parsedPrograms: parsedProgram
        ? new Map([[absolute, parsedProgram]])
        : undefined,
    });
  } catch (error) {
    if (!(error instanceof FunkScriptError) && !isFileNotFoundError(error))
      throw error;
    graph = [{ file: absolute, source }];
  }

  const virtualSources = new Map(
    graph.map((entry) => [entry.file, entry.source]),
  );
  // Reverse BFS order visits leaf dependencies before modules that import them.
  const entries: AuxiliaryModuleEntry[] = [];
  for (let i = graph.length - 1; i >= 0; i--) {
    const entry = graph[i]!;
    if (entry.file === absolute) continue;
    const virtualFile = funSourceToTypeScriptFile(entry.file);
    if (!virtualFile) continue;
    try {
      const ast = new Parser(
        new Lexer(entry.source, entry.file).tokenize(),
        entry.file,
        entry.source,
      ).parse();
      entries.push({ file: entry.file, virtualFile, ast });
    } catch (error) {
      if (!(error instanceof FunkScriptError)) throw error;
    }
  }

  const auxiliary = buildProbeAuxiliaries(entries, virtualSources);
  return { virtualSources, auxiliary };
}
