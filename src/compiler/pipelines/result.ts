import type { PipelineCompanionModule } from "./catalog.js";
import type { StageResolution } from "./resolution.js";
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
