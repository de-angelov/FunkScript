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
import type { CheckedDecoderSkip } from "../semantic/record-contracts.js";

export interface SchemaEmitterContext {
  recordContracts: {
    has(name: string): boolean;
    get(name: string): RecordTypeNode | undefined;
  };
  declaredTypeNames: ReadonlySet<string>;
  bindings: { has(name: string): boolean };
  userImportBindings: ReadonlySet<string>;
  userEffectBindings: ReadonlySet<string>;
  runtimeSchemaNames: ReadonlySet<string>;
  errorCodecs: ReadonlyMap<string, string>;
  declaredErrorUnions: ReadonlyMap<string, readonly ErrorDeclaration[]>;
  identityRecordSchemas: ReadonlySet<string>;
  checkedTaggedSchemas: ReadonlyMap<string, TaggedUnionSchema>;
  taggedUnionNames: ReadonlySet<string>;
  taggedUnionSchemas: ReadonlyMap<string, TaggedUnionSchema>;
  recursiveTaggedUnions: ReadonlySet<string>;
  genericDataSchemas: ReadonlyMap<string, number>;
  genericSchemaDeclarations: ReadonlyMap<string, SchemaDeclaration>;
  readonly activeSchemaParameters?: ReadonlySet<string> | undefined;
  readonly unsafeSchemaBinding: boolean;
  needsCallableSchema: boolean;
  needsCheckedRecordDecoder: boolean;
  checkedCallbackKinds: Set<string>;
  checkedDecoderSkips?: Map<string, CheckedDecoderSkip> | undefined;
  options: {
    allowAmbiguousPipeline?: boolean | undefined;
    importedSchemas?: ReadonlyMap<string, string> | undefined;
    importedIdentitySchemas?: ReadonlySet<string> | undefined;
    importedDataSchemas?: ReadonlySet<string> | undefined;
    importedGenericDataSchemas?: ReadonlyMap<string, number> | undefined;
  };
  withSchemaParameters<T>(names: ReadonlySet<string>, fn: () => T): T;
  isUserBinding(name: string, siteOffset?: number): boolean;
  isImportedBinding(name: string, siteOffset?: number): boolean;
  hasLocalValueBinding(name: string): boolean;
  addEffectImport(name: string): void;
  requirePipe(expr: Expression): string;
  emitExpression(expr: Expression): string;
  emitBindingTarget(target: BindingTarget | Pattern): string;
  emitTypeNode(node: TypeNode): string;
  emitTypeParameters(typeParams?: TypeParameter[]): string;
}
