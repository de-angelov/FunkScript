import { walkAst } from "../ast/walk.js";
import type { Program, TypeNode } from "../ast/types.js";
import type { BindingTable } from "../semantic/binder.js";
import type {
  CheckedProgram,
  ImmutableProgramFacts,
  JsInteropNullabilityFlag,
} from "../semantic/checked-program.js";
import type { NativeCategory } from "../semantic/native-categories.js";
import type { PipelineCompanionModule } from "../semantic/pipeline-catalog.js";
import type { StageResolution } from "../semantic/pipeline-resolution.js";
import type { AnalysisOptions } from "../semantic/program-facts.js";

export interface EmitterOptions extends AnalysisOptions {
  /** TypeScript-directed companion facts keyed by the pipeline source offset. */
  pipelineCompanions?: ReadonlyMap<number, PipelineCompanionModule>;
  /** Inferred input companion for each pipeline stage offset. */
  pipelineStageInputCompanions?: ReadonlyMap<number, string>;
  /** Stage resolutions keyed by pipeline stage offset. */
  stageResolutions?: ReadonlyMap<number, StageResolution>;
  /** Direct call resolutions keyed by call expression offset. */
  directCallResolutions?: ReadonlyMap<number, StageResolution>;
  /** Callback notified when allowAmbiguousPipeline skips an unresolved bare stage. */
  onAmbiguousPipeline?: (() => void) | undefined;
  /** Wrap pipeline sources so the checker can locate their exact inferred type. */
  markPipelineSources?: boolean;
  /** Guard addition when executing in the browser without the project type checker. */
  guardAddition?: boolean;
  /** Annotate emitted identifiers for tools that map positions back to FunkScript. */
  markIdentifier?: (name: string, offset: number) => string;
  /** Mark native comparisons and additions for the compiler's operand checks. */
  markNumericComparisonOperands?: boolean;
  /** Wrap logical `and`/`or` operands so the checker can enforce boolean-only use. */
  markBooleanOperands?: boolean;
  /** Wrap string interpolation and `+` operands so the checker can reject unsafe coercions. */
  markStringConversions?: boolean;
  /** Wrap call callees so the checker can detect construct-only JS/TS classes. */
  markCallCallees?: boolean;
  /** Call offsets resolved as `new Callee(...)` via TypeScript construct signatures. */
  constructorCalls?: ReadonlySet<number>;
  /** Property offsets whose receiver was verified as a schema by the checker. */
  schemaCodecMembers?: ReadonlySet<number>;
  /** Preserve source locations of ordinary call arguments during checker analysis. */
  markCallArguments?: boolean;
  forwardOptionalArguments?: ReadonlySet<number>;
  forwardNullArguments?: ReadonlySet<number>;
  forwardOptionalProperties?: ReadonlySet<number>;
  forwardNullProperties?: ReadonlySet<number>;
  /** Resolved nullability flags for `js ...` expressions keyed by source offset. */
  jsInteropNullability?:
    ReadonlyMap<number, JsInteropNullabilityFlag> | undefined;
  /** Effect block offsets whose `Effect.scoped(...)` wrapper can be elided. */
  elidedEffectScopeOffsets?: ReadonlySet<number> | undefined;
  /** Emit `/*@fs-scope:OFFSET*\/` markers during analysis probing. */
  markEffectScopes?: boolean | undefined;
  /** Enable/disable emission-time Effect scope elision (defaults to true). */
  optimize?: boolean | undefined;
  /** Disable `Effect.scoped(...)` elision during emission. */
  disableEffectScopeElision?: boolean | undefined;
  /** Pre-resolved Effect schema expressions for imported data types keyed by schema name. */
  importedSchemas?: ReadonlyMap<string, string> | undefined;
  /** Direct imported FunkScript functions with verified optional-record parameters. */
  importedRecordFunctions?:
    ReadonlyMap<string, ReadonlySet<number>> | undefined;
  importedDataSchemas?: ReadonlySet<string> | undefined;
  /** Native JS receiver categories probed before lowering for unannotated names. */
  nativeCategories?:
    ReadonlyMap<string, ReadonlySet<NativeCategory>> | undefined;
  /** Pre-computed immutable semantic facts supplied by CheckedProgram. */
  facts?: ImmutableProgramFacts | undefined;
  /** Authoritative lexical binding & symbol table supplied by CheckedProgram. */
  bindingTable?: BindingTable | undefined;
  modularEffectImports?: boolean | undefined;
  preserveFunImports?: boolean | undefined;
}

export const EMPTY_PROGRAM_FACTS: ImmutableProgramFacts =
  Object.freeze<ImmutableProgramFacts>({
    adapterSchemaNames: new Set(),
    bindings: new Map(),
    checkedTaggedSchemas: new Map(),
    declaredErrorUnions: new Map(),
    declaredTypeNames: new Set(),
    decodedJsParameters: new WeakSet(),
    destructuredBindings: new Set(),
    effectModuleBindings: new Set(),
    errorCodecs: new Map(),
    genericDataSchemas: new Map(),
    genericSchemaDeclarations: new Map(),
    identityRecordSchemas: new Set(),
    importedTaggedFactories: new Map(),
    importedTaggedUnionNames: new Set(),
    importedServices: new Map(),
    moduleNamespaceBindings: new Set(),
    nullishSchemaFields: new Map(),
    recordContracts: new Map(),
    recursiveTaggedUnions: new Set(),
    runtimeSchemaNames: new Set(),
    schemaRecordFields: new Map(),
    services: new Map(),
    staticSchemas: new Set(),
    taggedUnionNames: new Set(),
    taggedUnionParameters: new Map(),
    taggedUnionSchemas: new Map(),
    taggedUnionVariants: new Map(),
    typeSignatureSchemas: new Map(),
    unsafeSchemaBinding: false,
    importedValues: new Map(),
    typeImportBindings: new Set(),
    userEffectBindings: new Set(),
    userEsToolkitBindings: new Set(),
    userImportBindings: new Set(),
    variantFields: new Map(),
    unwrapTypeAlias: (type: TypeNode | undefined) => type,
  });

export function programContainsJsx(program: Program): boolean {
  let found = false;
  walkAst(program, (node) => {
    if (found) return false;
    if (
      node.kind === "JSXElement" ||
      node.kind === "JSXSelfClosingElement" ||
      node.kind === "JSXExpressionContainer"
    ) {
      found = true;
      return false;
    }
  });
  return found;
}

export interface EmitCheckedOptions {
  readonly modularEffectImports?: boolean | undefined;
  readonly preserveFunImports?: boolean | undefined;
  readonly optimize?: boolean | undefined;
  readonly disableTransforms?: readonly string[] | undefined;
}

/** Build EmitterOptions from a validated CheckedProgram without re-analyzing. */
export function checkedProgramToEmitterOptions(
  checked: CheckedProgram,
  options?: EmitCheckedOptions,
): EmitterOptions {
  return {
    facts: checked.facts,
    bindingTable: checked.bindings,
    pipelineCompanions: checked.pipelines.companions,
    pipelineStageInputCompanions: checked.pipelines.stageInputCompanions,
    stageResolutions: checked.pipelines.stageResolutions,
    directCallResolutions: checked.pipelines.directCallResolutions,
    constructorCalls: checked.calls.constructorCalls,
    schemaCodecMembers: checked.calls.schemaCodecMembers,
    forwardOptionalArguments: checked.calls.forwardOptionalArguments,
    forwardNullArguments: checked.calls.forwardNullArguments,
    forwardOptionalProperties: checked.calls.forwardOptionalProperties,
    forwardNullProperties: checked.calls.forwardNullProperties,
    jsInteropNullability: checked.calls.jsInteropNullability,
    elidedEffectScopeOffsets: checked.calls.elidedEffectScopeOffsets,
    optimize: options?.optimize,
    disableEffectScopeElision:
      options?.disableTransforms?.includes("effectScopeElision") ?? false,
    importedSchemas: checked.schemas.importedSchemas,
    importedRecordFunctions: checked.schemas.importedRecordFunctions,
    importedDataSchemas: checked.schemas.importedDataSchemas,
    importedSchemaKinds: checked.schemas.importedSchemaKinds,
    importedRecordContracts: checked.schemas.importedRecordContracts,
    importedIdentitySchemas: checked.schemas.importedIdentitySchemas,
    importedGenericDataSchemas: checked.schemas.importedGenericDataSchemas,
    importedGenericContracts: checked.schemas.importedGenericContracts,
    importedSchemaFields: checked.schemas.importedSchemaFields,
    importedNullishSchemas: checked.schemas.importedNullishSchemas,
    importedTaggedUnionVariants: checked.schemas.importedTaggedUnionVariants,
    importedServices: checked.schemas.importedServices,
    validateImportedGenericSchemas: true,
    nativeCategories: checked.nativeCategories,
    modularEffectImports: options?.modularEffectImports,
    preserveFunImports: options?.preserveFunImports,
  };
}
