import type {
  BindingDeclaration,
  ErrorDeclaration,
  Program,
  RecordFieldSchema,
  RecordTypeNode,
  SchemaDeclaration,
  ServiceDeclaration,
  TaggedUnionSchema,
  TypeNode,
  TypeParameter,
} from "../ast/types.js";
import type { BindingTable } from "./binder.js";
import type { NativeCategory } from "./native-categories.js";
import type { PipelineCompanionModule } from "./pipeline-catalog.js";
import type { StageResolution } from "./pipeline-resolution.js";
import type { ProgramFacts } from "./program-facts.js";
import type { CheckedDecoderSkip } from "./record-contracts.js";
import type { SchemaKind } from "./runtime-unions.js";

/** Parsed FunkScript module ready for semantic analysis. */
export interface ParsedProgram {
  readonly ast: Program;
  readonly source: string;
  readonly filename: string;
}

/**
 * Immutable view of module-level semantic facts produced by analysis.
 * Final code generation reads this model without constructing or mutating facts.
 */
export interface ImmutableProgramFacts {
  readonly adapterSchemaNames: ReadonlySet<string>;
  readonly bindings: ReadonlyMap<string, BindingDeclaration>;
  readonly checkedTaggedSchemas: ReadonlyMap<string, TaggedUnionSchema>;
  readonly declaredErrorUnions: ReadonlyMap<
    string,
    readonly ErrorDeclaration[]
  >;
  readonly declaredTypeNames: ReadonlySet<string>;
  readonly decodedJsParameters: WeakSet<TypeNode>;
  readonly destructuredBindings: ReadonlySet<string>;
  readonly effectModuleBindings: ReadonlySet<string>;
  readonly errorCodecs: ReadonlyMap<string, string>;
  readonly genericDataSchemas: ReadonlyMap<string, number>;
  readonly genericSchemaDeclarations: ReadonlyMap<string, SchemaDeclaration>;
  readonly identityRecordSchemas: ReadonlySet<string>;
  readonly importedTaggedFactories: ReadonlyMap<string, string>;
  readonly importedTaggedUnionNames: ReadonlySet<string>;
  readonly importedServices: ReadonlyMap<string, ReadonlySet<string>>;
  readonly moduleNamespaceBindings: ReadonlySet<string>;
  readonly nullishSchemaFields: ReadonlyMap<
    string,
    ReadonlyMap<string, TypeNode>
  >;
  readonly recordContracts: ReadonlyMap<string, RecordTypeNode>;
  readonly recursiveTaggedUnions: ReadonlySet<string>;
  readonly runtimeSchemaNames: ReadonlySet<string>;
  readonly schemaRecordFields: ReadonlyMap<
    string,
    ReadonlyArray<RecordFieldSchema>
  >;
  readonly services: ReadonlyMap<string, ServiceDeclaration>;
  readonly staticSchemas: ReadonlySet<string>;
  readonly taggedUnionNames: ReadonlySet<string>;
  readonly taggedUnionParameters: ReadonlyMap<
    string,
    ReadonlyArray<TypeParameter>
  >;
  readonly taggedUnionSchemas: ReadonlyMap<string, TaggedUnionSchema>;
  readonly taggedUnionVariants: ReadonlyMap<string, ReadonlySet<string>>;
  readonly typeSignatureSchemas: ReadonlyMap<string, TypeNode>;
  readonly unsafeSchemaBinding: boolean;
  readonly importedValues: ReadonlyMap<string, ReadonlyMap<string, string>>;
  readonly typeImportBindings: ReadonlySet<string>;
  readonly userEffectBindings: ReadonlySet<string>;
  readonly userEsToolkitBindings: ReadonlySet<string>;
  readonly userImportBindings: ReadonlySet<string>;
  readonly variantFields: ReadonlyMap<string, ReadonlyArray<string>>;
  unwrapTypeAlias(
    type: TypeNode | undefined,
    visited?: Set<string>,
  ): TypeNode | undefined;
}

/** Resolved pipeline companion and call stage decisions. */
export interface PipelineSemantics {
  readonly companions: ReadonlyMap<number, PipelineCompanionModule>;
  readonly stageResolutions: ReadonlyMap<number, StageResolution>;
  readonly stageInputCompanions: ReadonlyMap<number, string>;
  readonly bareStageResolutions: ReadonlyMap<number, StageResolution>;
  readonly directCallResolutions: ReadonlyMap<number, StageResolution>;
}

export type JsInteropNullabilityFlag = "true" | "false" | '"unknown"';

/** Resolved call-site and record-forwarding decisions. */
export interface CallSemantics {
  readonly constructorCalls: ReadonlySet<number>;
  readonly schemaCodecMembers: ReadonlySet<number>;
  readonly forwardOptionalArguments: ReadonlySet<number>;
  readonly forwardNullArguments: ReadonlySet<number>;
  readonly forwardOptionalProperties: ReadonlySet<number>;
  readonly forwardNullProperties: ReadonlySet<number>;
  readonly jsInteropNullability?:
    ReadonlyMap<number, JsInteropNullabilityFlag> | undefined;
  readonly elidedEffectScopeOffsets?: ReadonlySet<number> | undefined;
}

/** Resolved cross-module schema classifications and field shapes. */
export interface SchemaSemantics {
  readonly importedSchemas: ReadonlyMap<string, string>;
  readonly importedRecordFunctions: ReadonlyMap<string, ReadonlySet<number>>;
  readonly importedDataSchemas: ReadonlySet<string>;
  readonly importedSchemaKinds: ReadonlyMap<string, SchemaKind>;
  readonly importedRecordContracts: ReadonlyMap<string, RecordTypeNode>;
  readonly importedIdentitySchemas: ReadonlySet<string>;
  readonly importedGenericDataSchemas: ReadonlyMap<string, number>;
  readonly importedGenericContracts: ReadonlySet<string>;
  readonly importedSchemaFields: ReadonlyMap<
    string,
    ReadonlyArray<RecordFieldSchema>
  >;
  readonly importedNullishSchemas: ReadonlyMap<
    string,
    ReadonlyMap<string, TypeNode>
  >;
  readonly importedTaggedUnionVariants: ReadonlyMap<
    string,
    ReadonlySet<string>
  >;
  readonly importedServices: ReadonlyMap<string, ReadonlySet<string>>;
}

/**
 * Validated semantic contract crossing from analysis into code generation.
 * All required bindings, companion calls, schema classifications, and call-site
 * resolutions are established before emission begins.
 */
export interface CheckedProgram {
  readonly program: Program;
  readonly source: string;
  readonly filename: string;
  readonly bindings: BindingTable;
  readonly facts: ImmutableProgramFacts;
  readonly pipelines: PipelineSemantics;
  readonly calls: CallSemantics;
  readonly schemas: SchemaSemantics;
  readonly nativeCategories?:
    ReadonlyMap<string, ReadonlySet<NativeCategory>> | undefined;
}

/** Output produced by pure emission from a CheckedProgram. */
export interface GeneratedCode {
  readonly typescript: string;
  readonly targetExtension: ".ts" | ".tsx";
  readonly generatedJsInteropName?: string | undefined;
  readonly checkedDecoderSkips: ReadonlyMap<string, CheckedDecoderSkip>;
  readonly declarationOutputs?: readonly string[] | undefined;
}

/** Freeze a ProgramFacts instance and return its immutable contract view. */
export function freezeProgramFacts(facts: ProgramFacts): ImmutableProgramFacts {
  return Object.freeze(facts);
}

/** Construct an immutable, frozen CheckedProgram contract. */
export function createCheckedProgram(input: CheckedProgram): CheckedProgram {
  return Object.freeze({
    ...input,
    facts: Object.isFrozen(input.facts)
      ? input.facts
      : Object.freeze(input.facts),
    pipelines: Object.freeze({ ...input.pipelines }),
    calls: Object.freeze({ ...input.calls }),
    schemas: Object.freeze({ ...input.schemas }),
  });
}
