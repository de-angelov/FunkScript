import { bindProgram } from "../../semantic/binder.js";
import { inferStages } from "./stages.js";
import { collectPipelines } from "./collection.js";
import { analyzePipelineScopes } from "./scopes.js";
import { toCheckerSource, indexProbe } from "./probe-source.js";
import { resolveDirectCalls } from "./direct-calls.js";
import type { collectImportedSchemaFacts } from "../schemas/analysis.js";
import { type Program } from "../../ast/types.js";
import { createElaboratedEmitter } from "../elaborate.js";
import { type StageResolution } from "../../semantic/pipeline-resolution.js";
import { type PipelineCompanionModule } from "../../semantic/pipeline-catalog.js";
import type { TypeScriptCompilationContext } from "../typescript-context.js";
import { createTypeScript7Probe } from "../typescript7-probe.js";

export function createResult(schemaCodecMembers: Set<number>) {
  const pipelineCompanions = new Map<number, PipelineCompanionModule>();
  return Object.assign(pipelineCompanions, {
    pipelineCompanions,
    stageResolutions: new Map<number, StageResolution>(),
    stageInputCompanions: new Map<number, string>(),
    bareStageResolutions: new Map<number, StageResolution>(),
    directCallResolutions: new Map<number, StageResolution>(),
    constructorCalls: new Set<number>(),
    schemaCodecMembers,
  });
}

export interface PipelineCompanionMap extends ReadonlyMap<
  number,
  PipelineCompanionModule
> {
  readonly pipelineCompanions: ReadonlyMap<number, PipelineCompanionModule>;
  readonly stageResolutions: ReadonlyMap<number, StageResolution>;
  readonly stageInputCompanions: ReadonlyMap<number, string>;
  readonly bareStageResolutions: ReadonlyMap<number, StageResolution>;
  readonly directCallResolutions: ReadonlyMap<number, StageResolution>;
  readonly constructorCalls: ReadonlySet<number>;
  readonly schemaCodecMembers: ReadonlySet<number>;
}

function snapshotConstraints(
  result: PipelineCompanionMap,
  schemaCodecMembers: ReadonlySet<number>,
): string {
  const codecs = Array.from(schemaCodecMembers)
    .sort((a, b) => a - b)
    .join(",");
  const companions = Array.from(result.pipelineCompanions.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([offset, mod]) => `${offset}:${mod}`)
    .join(",");
  const stages = Array.from(result.stageResolutions.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([offset, res]) => `${offset}:${res.module}.${res.method}`)
    .join(",");
  const inputs = Array.from(result.stageInputCompanions.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([offset, comp]) => `${offset}:${comp}`)
    .join(",");
  return `${codecs}|${companions}|${stages}|${inputs}`;
}

/**
 * Finds the source and stage types of every pipeline and direct comparison call
 * using a fixed-point constraint solver over TypeScript's type checker.
 */
export function inferPipelineCompanions(
  ast: Program,
  context: TypeScriptCompilationContext,
  schemaFacts?: ReturnType<typeof collectImportedSchemaFacts>,
  tolerateUnresolvedStages = false,
): PipelineCompanionMap {
  const schemaCodecMembers = new Set<number>();
  const buildMarkedSource = (
    prevCompanions?: PipelineCompanionMap,
    prevStageResolutions?: ReadonlyMap<number, StageResolution>,
  ): string =>
    createElaboratedEmitter(ast, undefined, {
      // Resolve Effect subpaths from real import declarations before rendering.
      modularEffectImports: true,
      allowAmbiguousPipeline: true,
      markPipelineSources: true,
      markCallCallees: true,
      schemaCodecMembers,
      ...(prevCompanions !== undefined
        ? { pipelineCompanions: prevCompanions }
        : {}),
      ...(prevStageResolutions !== undefined
        ? { stageResolutions: prevStageResolutions }
        : {}),
      ...schemaFacts,
    }).emit();

  const initialMarked = buildMarkedSource();

  const emptyResult = createResult(schemaCodecMembers);
  if (
    !initialMarked.includes("__funkscriptPipelineSource(") &&
    !initialMarked.includes("__funkscriptDirectCall(") &&
    !initialMarked.includes("__funkscriptCallCallee(") &&
    !initialMarked.includes("__funkscriptCodecReceiver(")
  ) {
    return emptyResult;
  }

  const bindingTable = bindProgram(ast);
  const scopes = analyzePipelineScopes(ast, bindingTable);
  const pipelines = collectPipelines(ast);
  let previous: PipelineCompanionMap | undefined;
  let previousSnapshot: string | undefined;
  const probe = createTypeScript7Probe(context);
  const maxPasses = Math.max(8, pipelines.length + 4);
  try {
    for (let pass = 0; pass < maxPasses; pass++) {
      const marked =
        pass === 0
          ? initialMarked
          : buildMarkedSource(previous, previous?.stageResolutions);
      const checkerSource = toCheckerSource(marked);
      const checked = probe.check(checkerSource);
      if (!checked) return emptyResult;
      context.setCurrentSource(checkerSource);
      const { sourceFile, checker, api } = checked;
      const knownCodecs = schemaCodecMembers.size;
      const nodes = indexProbe(sourceFile, checker, schemaCodecMembers, api);
      const lastPass = pass === maxPasses - 1;
      // Recheck newly discovered schema expressions before resolving downstream stages.
      if (schemaCodecMembers.size > knownCodecs && !lastPass) continue;
      scopes.resetBindings();
      const result = createResult(schemaCodecMembers);
      const diagnostic = inferStages(
        pipelines,
        scopes,
        nodes,
        result,
        checker,
        sourceFile,
        tolerateUnresolvedStages,
      );
      if (!diagnostic) {
        resolveDirectCalls(
          ast,
          checker,
          sourceFile,
          nodes.directCallNodes,
          nodes.callCalleeNodes,
          scopes.isShadowed,
          result.directCallResolutions,
          result.constructorCalls,
          api,
        );
        return result;
      }
      const snapshot = snapshotConstraints(result, schemaCodecMembers);
      if (
        (previousSnapshot !== undefined && snapshot === previousSnapshot) ||
        lastPass
      ) {
        throw diagnostic;
      }
      previousSnapshot = snapshot;
      previous = result;
    }
    return emptyResult;
  } finally {
    probe.close();
  }
}
