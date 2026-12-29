import type {
  BindingTarget,
  ErrorDeclaration,
  Expression,
  Pattern,
  RecordTypeNode,
  SchemaDeclaration,
  TaggedUnionSchema,
  TypeNode,
  TypeParameter,
} from "../ast/types.js";
import type { CheckedDecoderSkip } from "../compiler/record-contracts.js";

export interface SchemaEmitterContext {
  recordContracts: {
    has(name: string): boolean;
    get(name: string): RecordTypeNode | undefined;
  };
  declaredTypeNames: Set<string>;
  bindings: { has(name: string): boolean };
  userImportBindings: Set<string>;
  userEffectBindings: ReadonlySet<string>;
  runtimeSchemaNames: Set<string>;
  errorCodecs: ReadonlyMap<string, string>;
  declaredErrorUnions: ReadonlyMap<string, readonly ErrorDeclaration[]>;
  identityRecordSchemas: Set<string>;
  checkedTaggedSchemas: Map<string, TaggedUnionSchema>;
  taggedUnionNames: ReadonlySet<string>;
  taggedUnionSchemas: ReadonlyMap<string, TaggedUnionSchema>;
  recursiveTaggedUnions: ReadonlySet<string>;
  genericDataSchemas: Map<string, number>;
  genericSchemaDeclarations: Map<string, SchemaDeclaration>;
  readonly activeSchemaParameters?: ReadonlySet<string>;
  readonly unsafeSchemaBinding: boolean;
  needsCallableSchema: boolean;
  needsCheckedRecordDecoder: boolean;
  checkedCallbackKinds: Set<string>;
  checkedDecoderSkips?: Map<string, CheckedDecoderSkip>;
  options: {
    allowAmbiguousPipeline?: boolean;
    importedSchemas?: ReadonlyMap<string, string>;
    importedIdentitySchemas?: ReadonlySet<string>;
    importedDataSchemas?: ReadonlySet<string>;
    importedGenericDataSchemas?: ReadonlyMap<string, number>;
  };
  withSchemaParameters<T>(names: ReadonlySet<string>, fn: () => T): T;
  addEffectImport(name: string): void;
  requirePipe(expr: Expression): string;
  emitExpression(expr: Expression): string;
  emitBindingTarget(target: BindingTarget | Pattern): string;
  emitTypeNode(node: TypeNode): string;
  emitTypeParameters(typeParams?: TypeParameter[]): string;
}
