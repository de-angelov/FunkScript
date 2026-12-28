import {
  resolveSchemaUnions,
  type SchemaKind,
} from "../compiler/schemas/runtime-unions.js";
import { codecMethods } from "../compiler/pipelines/codecs.js";
import { collectNullishSchemas } from "../compiler/schemas/nullish-projection.js";
import { nullishRefinementType } from "../ast/fields.js";
import { isSchemaAdapter } from "./imports.js";
import { emitTailLoop, tailArguments } from "./tailrec.js";
import { emitTaggedMatch } from "./tagged-match.js";
import { collectLocalBindings } from "./local-bindings.js";
import { walkAst } from "../ast/walk.js";
import * as ts from "typescript71/ast";
import { TypeFlags } from "typescript71/sync";
import { withTypeScript7Probe } from "../compiler/typescript7-probe.js";
import { indentContinuation } from "./indent.js";
import {
  type BinaryExpression,
  type BindingDeclaration,
  type BindingTarget,
  type CallExpression,
  type EffectBlockExpression,
  type ErrorDeclaration,
  type Expression,
  type FunctionBody,
  type FunctionExpression,
  type Identifier,
  type IndexExpression,
  type JsExpression,
  type JSXAttribute,
  type JSXChild,
  type JSXElement,
  type JSXExpressionContainer,
  type JSXSelfClosingElement,
  type JSXTagName,
  type JSXText,
  type MatchExpression,
  type MemberExpression,
  type MutBlockExpression,
  type ParBlockExpression,
  type Parameter,
  type Pattern,
  type PipelineExpression,
  type Program,
  type RecordExpression,
  type RecordFieldSchema,
  type RecordPattern,
  type RecordTypeField,
  type SchemaDeclaration,
  type ServiceDeclaration,
  type Statement,
  type StringLiteral,
  type TaggedTemplateExpression,
  type TaggedUnionSchema,
  type TemplateLiteral,
  type TopLevelDeclaration,
  type TypeNode,
  type TypeParameter,
  type UnaryExpression,
  type UpperIdentifier,
  type WhenStatement,
  type Span,
} from "../ast/types.js";
import {
  isRecordContract,
  recordContractType,
} from "../compiler/record-contracts.js";
import { FunkScriptError, StaticSchemaError } from "../errors.js";
import {
  collectBindingNames,
  emitBindingDeclaration,
  emitErrorDeclaration,
  emitServiceDeclaration,
  emitTopLevelDeclaration,
  emitUnpackedRecordPattern,
  extractRecordFields,
  isPrimitiveType,
  patternHasOptionalField,
} from "./declarations.js";
import {
  emitJsxAttribute,
  emitJsxChild,
  emitJsxElement,
  emitJsxExpressionContainer,
  emitJsxSelfClosingElement,
  emitJsxTagName,
  emitJsxText,
} from "./jsx.js";
import { MatchEmitter, type RecordFieldInfo } from "./match.js";
import {
  AUTO_NEW_CONSTRUCTORS,
  BANNED_INSTANCE_METHODS,
  BANNED_OBJECT_STATIC_METHODS,
  EFFECT_MODULE_NAMES,
  NATIVE_CONSTRUCTOR_NAMES,
} from "./catalogs.js";

export { EFFECT_MODULE_NAMES } from "./catalogs.js";
import {
  COMPANION_IMPORT_SOURCE,
  type PipelineCompanionModule,
} from "../compiler/pipelines/catalog.js";
import {
  ES_TOOLKIT_METHODS,
  PipelineResolver,
} from "../compiler/pipelines/resolution.js";
import { emitRuntimeHelpers, runtimeHelperImports } from "./runtime-helpers.js";
import {
  declaredErrorUnionMembers,
  localErrorDeclarations,
} from "../compiler/schemas/error-unions.js";
import {
  findRecursiveTaggedUnions,
  emitSchemaDeclaration,
  emitSchemaTypeField,
} from "./schemas.js";
import { genericSchemaParametersAreSupported } from "../compiler/schemas/generic-parameters.js";
import type { SchemaTypeFieldOptions } from "./schema-type-field.js";
import {
  emitArrowExpression,
  emitEffectBlockExpression,
  emitEffectCall,
  emitIndexTarget,
  emitMutativeRecipe,
  emitParBlockExpression,
  emitStatement,
  emitWhenStatement,
} from "./statements.js";
import {
  EFFECT_BUILTIN_MODULES,
  emitPropertyKey,
  emitTypeNode,
  emitTypeParameters,
} from "./types.js";
export {
  COMPARISON_METHOD_MAP,
  ES_TOOLKIT_DATA_LAST_CALLS,
  ES_TOOLKIT_MATH_COLLECTION,
  ES_TOOLKIT_MATH_DATA_LAST,
  ES_TOOLKIT_METHODS,
  ES_TOOLKIT_STRING_METHODS,
  ES_TOOLKIT_TIMING_DATA_LAST,
  PipelineResolutionError,
} from "../compiler/pipelines/resolution.js";

export interface StageResolution {
  module: string;
  method?: string;
  isComparison?: boolean;
}

export interface EmitterOptions {
  /** TypeScript-directed companion facts keyed by the pipeline source offset. */
  pipelineCompanions?: ReadonlyMap<number, PipelineCompanionModule>;
  /** Inferred input companion for each pipeline stage offset. */
  pipelineStageInputCompanions?: ReadonlyMap<number, string>;
  /** Stage resolutions keyed by pipeline stage offset. */
  stageResolutions?: ReadonlyMap<number, StageResolution>;
  /** Direct call resolutions keyed by call expression offset. */
  directCallResolutions?: ReadonlyMap<number, StageResolution>;
  /** Used only for the checker pre-pass, whose unresolved stage names are intentional. */
  allowAmbiguousPipeline?: boolean;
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
  /** Pre-resolved Effect schema expressions for imported data types keyed by schema name. */
  importedSchemas?: ReadonlyMap<string, string>;
  /** Direct imported FunkScript functions with verified optional-record parameters. */
  importedRecordFunctions?: ReadonlyMap<string, ReadonlySet<number>>;
  importedRecordContracts?: ReadonlyMap<
    string,
    import("../ast/types.js").RecordTypeNode
  >;
  /** Direct imported data schemas verified to have an identity encoding. */
  importedIdentitySchemas?: ReadonlySet<string>;
  importedGenericDataSchemas?: ReadonlyMap<string, number>;
  /** Imported generic record contracts are valid type-only schemas. */
  importedGenericContracts?: ReadonlySet<string>;
  /** Run imported generic schema validation in the final emitter pass. */
  validateImportedGenericSchemas?: boolean;
  importedSchemaKinds?: ReadonlyMap<string, SchemaKind>;
  importedDataSchemas?: ReadonlySet<string>;
  importedSchemaFields?: ReadonlyMap<string, ReadonlyArray<RecordFieldSchema>>;
  importedNullishSchemas?: ReadonlyMap<string, ReadonlyMap<string, TypeNode>>;
  importedTaggedUnionVariants?: ReadonlyMap<string, ReadonlySet<string>>;
  context?: import("../compiler/typescript-context.js").TypeScriptCompilationContext;
  modularEffectImports?: boolean;
  preserveFunImports?: boolean;
}

function getRootCalleeName(node: Expression): string | null {
  if (node.kind === "Identifier" || node.kind === "UpperIdentifier") {
    return node.name;
  }
  if (node.kind === "MemberExpression") {
    return getRootCalleeName(node.object);
  }
  if (node.kind === "CallExpression") {
    return getRootCalleeName(node.callee);
  }
  return null;
}

export function isEffectModule(moduleName: string): boolean {
  return EFFECT_MODULE_NAMES.has(moduleName);
}

interface EmitContext {
  readonly inPipelineStage: boolean;
  readonly currentPlaceholderParam: string | null;
  readonly inTryContext: boolean;
  readonly pendingTryThunk: boolean;
  readonly pendingTryRecord: boolean;
  readonly activeSchemaParameters?: ReadonlySet<string>;
  /** Property access already applies field defaults; do not rebuild the base object. */
  readonly suppressRecordDefaults?: boolean;
  /** The record initializes an annotated binding, so literal types are contextual. */
  readonly contextualRecord?: boolean;
}

function programContainsJsx(program: Program): boolean {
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

export class Emitter {
  private readonly nativeCategories = new Map<
    string,
    ReadonlySet<string> | undefined
  >();
  private effectImports = new Set<string>();
  public parameterScopes: Array<Map<string, boolean>> = [];
  public variableTypeScopes: Array<Map<string, TypeNode | undefined>> = [];
  private localBindingScopes: Array<
    Map<string, { init: Expression; isMut: boolean }>
  > = [];
  public recordScopes: Array<
    Map<string, Map<string, RecordFieldInfo> | undefined>
  > = [];
  private userEffectBindings = new Set<string>();
  public effectModuleBindings = new Set<string>();
  private moduleNamespaceBindings = new Set<string>();
  private userEsToolkitBindings = new Set<string>();
  public readonly adapterSchemaNames = new Set<string>();
  public needsCallableSchema = false;
  public userImportBindings = new Set<string>();
  private esToolkitImports = new Set<string>();
  private needsTsPattern = false;
  private needsMutative = false;
  private needsReferenceEquality = false;
  private needsJsInterop = false;
  private needsFromNullishOrElse = false;
  private needsFromNullishOr = false;
  private needsOptionTry = false;
  private needsWithDefault = false;
  private needsOptionalProperty = false;
  public primitiveIdentifiers = new Set<string>();
  private placeholderCounter = 0;
  public bindings = new Map<string, BindingDeclaration>();
  private emitCtx: EmitContext = {
    inPipelineStage: false,
    currentPlaceholderParam: null,
    inTryContext: false,
    pendingTryThunk: false,
    pendingTryRecord: false,
  };

  private withEmitContext<T>(patch: Partial<EmitContext>, fn: () => T): T {
    const prev = this.emitCtx;
    this.emitCtx = { ...prev, ...patch };
    try {
      return fn();
    } finally {
      this.emitCtx = prev;
    }
  }
  public activeDraftParams = new Set<string>();

  public declaredTypeNames = new Set<string>();
  private staticSchemas = new Set<string>();
  public errorCodecs = new Map<string, string>();
  public runtimeSchemaNames = new Set<string>();
  public declaredErrorUnions = new Map<string, readonly ErrorDeclaration[]>();
  public genericDataSchemas = new Map<string, number>();
  public genericSchemaDeclarations = new Map<string, SchemaDeclaration>();
  public get activeSchemaParameters(): ReadonlySet<string> | undefined {
    return this.emitCtx.activeSchemaParameters;
  }

  public withSchemaParameters<T>(names: ReadonlySet<string>, fn: () => T): T {
    return this.withEmitContext({ activeSchemaParameters: names }, fn);
  }

  public readonly unsafeSchemaBinding: boolean;
  public recordContracts = new Map<
    string,
    import("../ast/types.js").RecordTypeNode
  >();
  private readonly nullishSchemaFields = new Map<
    string,
    Map<string, TypeNode>
  >();
  private readonly typeSignatureSchemas = new Map<string, TypeNode>();
  public needsCheckedRecordDecoder = false;
  public checkedCallbackKinds = new Set<
    "sync" | "void" | "promise" | "effect"
  >();
  public checkedDecoderSkips = new Map<
    string,
    import("../compiler/record-contracts.js").CheckedDecoderSkip
  >();
  public identityRecordSchemas = new Set<string>();
  /** Local record-schema fields, used to lower defaulted component props. */
  private readonly schemaRecordFields = new Map<string, RecordFieldSchema[]>();
  private jsxSyntaxCache: boolean | undefined;
  private readonly services = new Map<string, ServiceDeclaration>();
  private readonly serviceParameterTypes = new WeakMap<Parameter, TypeNode>();
  private serviceLayerNameCache: string | undefined;
  public checkedTaggedSchemas = new Map<string, TaggedUnionSchema>();
  public taggedUnionNames = new Set<string>();
  public taggedUnionSchemas = new Map<string, TaggedUnionSchema>();
  public recursiveTaggedUnions = new Set<string>();
  public variantFields = new Map<string, string[]>();
  private taggedUnionVariants = new Map<string, Set<string>>();
  private taggedUnionParameters = new Map<string, TypeParameter[]>();
  private importedTaggedUnionNames = new Set<string>();
  private importedTaggedFactories = new Map<string, string>();
  private readonly decodedJsParameters = new WeakSet<TypeNode>();

  public modularEffectImports: boolean;
  public preserveFunImports: boolean;

  public getRecordTypeNode(
    name: string,
  ): import("../ast/types.js").RecordTypeNode | undefined {
    return this.recordContracts.get(name);
  }

  /**
   * In `.funx` files, a parameter typed as a local or imported record schema
   * (directly or through `SchemaInput<Name>`) is a component's props. Synthesize
   * the record field list so the existing default-lowering applies to field reads.
   * Schema defaults are otherwise decode-time only, and React never decodes.
   */
  private hasJsxSyntax(): boolean {
    this.jsxSyntaxCache ??= this.program
      ? programContainsJsx(this.program)
      : false;
    return this.jsxSyntaxCache;
  }

  private propsRecordType(type: TypeNode | undefined): TypeNode | undefined {
    if (!this.hasJsxSyntax()) return undefined;
    let inner = type;
    if (
      inner?.kind === "TypeReferenceNode" &&
      inner.name.name === "SchemaInput" &&
      inner.typeArgs?.length === 1
    ) {
      inner = inner.typeArgs[0];
    }
    if (inner?.kind !== "TypeReferenceNode") return undefined;
    const fields = this.schemaRecordFields.get(inner.name.name);
    if (!fields?.some((field) => field.defaultValue)) return undefined;
    return {
      kind: "RecordTypeNode",
      fields: fields.map((field) => ({
        kind: "RecordTypeField",
        name: field.name,
        typeAnnotation: field.typeAnnotation,
        defaultValue: field.defaultValue,
        span: field.span,
      })),
      span: inner.span,
    };
  }

  public addEffectImport(name: string): void {
    this.effectImports.add(name);
  }

  public requireWithDefault(): void {
    this.needsWithDefault = true;
  }

  public requireOptionalProperty(): void {
    this.needsOptionalProperty = true;
  }

  /** Use `Layer` unless a user binding or import already owns that name. */
  private serviceLayerName(): string {
    if (this.serviceLayerNameCache) return this.serviceLayerNameCache;
    const conflicted =
      this.declaredTypeNames.has("Layer") ||
      this.bindings.has("Layer") ||
      (this.userImportBindings.has("Layer") &&
        !this.userEffectBindings.has("Layer"));
    const name = conflicted ? "$funkscriptServiceLayer" : "Layer";
    this.serviceLayerNameCache = name;
    this.addEffectImport(
      conflicted ? "Layer as $funkscriptServiceLayer" : "Layer",
    );
    return name;
  }

  constructor(
    private program?: Program,
    contextProgram?: Program,
    public options: EmitterOptions = {},
  ) {
    if (program && !contextProgram && !options.importedSchemaKinds)
      this.program = program = resolveSchemaUnions(program).program;
    for (const [name, kind] of options.importedSchemaKinds ?? []) {
      this.declaredTypeNames.add(name);
      if (kind === "static") this.staticSchemas.add(name);
      if (kind === "error") this.errorCodecs.set(name, name + ".$schema");
      if (kind === "runtime") this.runtimeSchemaNames.add(name);
    }
    this.modularEffectImports = options.modularEffectImports ?? false;
    this.preserveFunImports = options.preserveFunImports ?? false;
    for (const [name, contract] of options.importedRecordContracts ?? [])
      this.recordContracts.set(name, contract);
    for (const [name, fields] of options.importedNullishSchemas ?? [])
      this.nullishSchemaFields.set(name, new Map(fields));
    for (const [name, fields] of options.importedSchemaFields ?? [])
      this.schemaRecordFields.set(name, [...fields]);
    for (const [name, variants] of options.importedTaggedUnionVariants ?? []) {
      if ("recursiveSchema" in variants && variants.recursiveSchema)
        this.recursiveTaggedUnions.add(name);
      const metadata = variants as ReadonlySet<string> & {
        returnedVariant?: string;
        variantFields?: ReadonlyMap<string, readonly string[]>;
        typeParameters?: TypeParameter[];
      };
      if (metadata.variantFields) {
        for (const [variantName, fields] of metadata.variantFields) {
          if (!this.variantFields.has(variantName))
            this.variantFields.set(variantName, [...fields]);
        }
      }
      const returnedVariant = metadata.returnedVariant;
      if (returnedVariant) {
        this.importedTaggedFactories.set(name, returnedVariant);
        continue;
      }
      this.taggedUnionVariants.set(name, new Set(variants));
      this.importedTaggedUnionNames.add(name);
      if (metadata.typeParameters)
        this.taggedUnionParameters.set(name, metadata.typeParameters);
    }
    // Source-map emission renders declarations individually, but resolution
    // still needs the bindings from the complete source program.
    let unsafeSchemaBinding = false;
    const allItems = (contextProgram ?? program)?.body ?? [];
    walkAst(allItems, (node) => {
      if (
        node.kind === "BindingDeclaration" &&
        node.isJs &&
        node.init.kind === "FunctionExpression"
      ) {
        for (const p of node.init.params)
          if (p.name.kind === "Identifier" && p.typeAnnotation)
            this.decodedJsParameters.add(p.typeAnnotation);
      }
    });
    if (!options.importedNullishSchemas)
      collectNullishSchemas(allItems, this.nullishSchemaFields);
    const schemaAdapters = new Set<string>();
    for (const item of allItems) {
      const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
      if (decl.kind !== "SchemaDeclaration") continue;
      walkAst(decl, (node) => {
        if (
          options.validateImportedGenericSchemas &&
          node.kind === "TypeReferenceNode" &&
          node.typeArgs?.length &&
          options.importedRecordContracts?.has(node.name.name) &&
          !options.importedGenericDataSchemas?.has(node.name.name) &&
          !options.importedGenericContracts?.has(node.name.name)
        ) {
          throw new FunkScriptError(
            `Cannot derive a runtime schema for imported generic '${node.name.name}' here. Instantiate its schema factory explicitly.`,
            node.span,
          );
        }
      });
    }
    for (const item of allItems) {
      const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
      if (item.kind === "ImportDeclaration") {
        if (item.defaultBinding?.name === "Schema") unsafeSchemaBinding = true;
        for (const spec of item.specifiers) {
          if (
            spec.local.name === "Schema" &&
            (item.isTypeOnly ||
              spec.isTypeOnly ||
              item.source.raw !== '"effect"' ||
              spec.imported.name !== "Schema")
          )
            unsafeSchemaBinding = true;
        }
        if (
          item.namespaceBinding?.name === "Schema" &&
          (item.isTypeOnly || item.source.raw !== '"effect/Schema"')
        )
          unsafeSchemaBinding = true;
        if (!item.isTypeOnly) {
          if (item.defaultBinding)
            this.userImportBindings.add(item.defaultBinding.name);
          for (const spec of item.specifiers) {
            if (spec.isTypeOnly) continue;
            this.userImportBindings.add(spec.local.name);
            if (
              isSchemaAdapter(item.source.raw.slice(1, -1), spec.imported.name)
            ) {
              schemaAdapters.add(spec.local.name);
            }
          }
          if (item.namespaceBinding) {
            this.userImportBindings.add(item.namespaceBinding.name);
            this.moduleNamespaceBindings.add(item.namespaceBinding.name);
          }
        }
      }
      if (item.kind === "ImportDeclaration" && item.source.raw === '"effect"') {
        for (const spec of item.specifiers)
          this.userEffectBindings.add(spec.local.name);
      }
      if (
        item.kind === "ImportDeclaration" &&
        item.source.raw === '"es-toolkit"'
      ) {
        for (const spec of item.specifiers)
          this.userEsToolkitBindings.add(spec.local.name);
      }
      if (
        item.kind === "ImportDeclaration" &&
        /^"effect(?:\/|")/.test(item.source.raw)
      ) {
        for (const spec of item.specifiers)
          this.effectModuleBindings.add(spec.local.name);
        if (item.namespaceBinding) {
          this.effectModuleBindings.add(item.namespaceBinding.name);
          if (item.source.raw === `"effect/${item.namespaceBinding.name}"`) {
            this.userEffectBindings.add(item.namespaceBinding.name);
          }
        }
      }
      if (
        decl.kind === "SchemaDeclaration" ||
        decl.kind === "ErrorDeclaration" ||
        decl.kind === "ServiceDeclaration"
      ) {
        this.declaredTypeNames.add(decl.id.name);
      }
      if (decl.kind === "ServiceDeclaration")
        this.services.set(decl.id.name, decl);
      if (decl.kind === "BindingDeclaration" && "name" in decl.id)
        this.bindings.set(decl.id.name, decl);
    }
    for (const [name, binding] of this.bindings) {
      if (
        binding.id.kind !== "UpperIdentifier" ||
        binding.isMut ||
        binding.isJs ||
        binding.init.kind !== "CallExpression"
      )
        continue;
      const callee = binding.init.callee;
      if (
        (callee.kind === "Identifier" || callee.kind === "UpperIdentifier") &&
        schemaAdapters.has(callee.name)
      ) {
        this.adapterSchemaNames.add(name);
        this.declaredTypeNames.add(name);
        this.runtimeSchemaNames.add(name);
      }
    }
    this.unsafeSchemaBinding = unsafeSchemaBinding;

    const staticTypeNames = new Set<string>();
    const unverifiedTypeImports = new Set<string>();
    const addTypeImport = (name: string) => {
      staticTypeNames.add(name);
      if (!options.importedGenericContracts?.has(name))
        unverifiedTypeImports.add(name);
    };
    // A static import can also be a failed factory lookup. Only verified
    // generic contracts should turn the enclosing record into a contract.
    for (const name of this.staticSchemas) addTypeImport(name);
    for (const [name] of this.recordContracts) staticTypeNames.add(name);
    for (const item of allItems) {
      if (item.kind === "ImportDeclaration") {
        for (const spec of item.specifiers)
          if (item.isTypeOnly || spec.isTypeOnly)
            addTypeImport(spec.local.name);
        if (item.isTypeOnly && item.defaultBinding)
          addTypeImport(item.defaultBinding.name);
        continue;
      }
      const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
      if (
        decl.kind === "SchemaDeclaration" &&
        decl.body.kind === "TypeSignatureSchema"
      ) {
        if (!decl.body.runtimeAlias) staticTypeNames.add(decl.id.name);
        if (!decl.typeParams?.length) {
          this.typeSignatureSchemas.set(decl.id.name, decl.body.signature);
        }
      } else if (
        decl.kind === "SchemaDeclaration" &&
        decl.body.kind === "RefinementSchema" &&
        !decl.typeParams?.length
      ) {
        const inferred = nullishRefinementType(
          decl.body.baseType,
          decl.body.refinement,
          allItems,
        );
        if (inferred) this.typeSignatureSchemas.set(decl.id.name, inferred);
      }
    }
    for (const item of allItems) {
      const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
      if (
        decl.kind === "SchemaDeclaration" &&
        decl.body.kind === "RecordSchema"
      ) {
        const fields = new Map<string, TypeNode>();
        for (const field of decl.body.fields) {
          const resolvedFieldType =
            nullishRefinementType(
              field.typeAnnotation,
              field.refinement,
              allItems,
            ) ?? this.unwrapTypeAlias(field.typeAnnotation);
          if (
            resolvedFieldType?.kind === "TypeReferenceNode" &&
            resolvedFieldType.name.name === "JSNullish"
          ) {
            fields.set(field.name.name, resolvedFieldType);
          }
        }
        if (fields.size) this.nullishSchemaFields.set(decl.id.name, fields);
      }
    }
    // Conservative whitelist: only local, non-transforming record codecs are used
    // for generated Effect callback adapters. Optional/defaulted fields can change
    // their encoded representation and are deliberately excluded.
    const identityType = (type: TypeNode): boolean => {
      if (type.kind === "LiteralTypeNode") return true;
      if (type.kind === "UnionTypeNode") return type.types.every(identityType);
      if (type.kind === "ParenthesizedTypeNode")
        return identityType(type.typeNode);
      return (
        type.kind === "TypeReferenceNode" &&
        !type.typeArgs?.length &&
        ((["String", "Number", "Boolean"].includes(type.name.name) &&
          !this.declaredTypeNames.has(type.name.name)) ||
          this.identityRecordSchemas.has(type.name.name))
      );
    };
    let addedIdentity = true;
    while (addedIdentity) {
      addedIdentity = false;
      for (const item of allItems) {
        const decl =
          item.kind === "ExportDeclaration" ? item.declaration : item;
        if (
          decl.kind !== "SchemaDeclaration" ||
          decl.body.kind !== "RecordSchema" ||
          decl.typeParams?.length ||
          this.identityRecordSchemas.has(decl.id.name)
        )
          continue;
        if (
          decl.body.fields.every(
            (field) =>
              !field.defaultValue && identityType(field.typeAnnotation),
          )
        ) {
          this.identityRecordSchemas.add(decl.id.name);
          addedIdentity = true;
        }
      }
    }
    const localErrors = localErrorDeclarations(allItems, (name) =>
      options.importedSchemaFields?.get(name),
    );
    for (const [name, decl] of localErrors)
      if (!decl.typeParams?.length) this.errorCodecs.set(name, name + "$Class");
    for (const item of allItems) {
      const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
      if (
        decl.kind === "SchemaDeclaration" &&
        decl.body.kind === "TaggedUnionSchema"
      ) {
        const errors = declaredErrorUnionMembers(decl, localErrors);
        if (errors) {
          this.declaredErrorUnions.set(decl.id.name, errors);
        } else {
          this.taggedUnionNames.add(decl.id.name);
          this.taggedUnionSchemas.set(decl.id.name, decl.body);
        }
        this.taggedUnionParameters.set(decl.id.name, decl.typeParams ?? []);
        this.importedTaggedUnionNames.delete(decl.id.name);
        this.taggedUnionVariants.set(
          decl.id.name,
          new Set(decl.body.variants.map((variant) => variant.name.name)),
        );
        for (const variant of errors ?? decl.body.variants) {
          this.variantFields.set(
            ("id" in variant ? variant.id : variant.name).name,
            variant.fields.map((f) => f.name.name),
          );
        }
      }
    }
    // These codecs can be checked in place without transforming tagged payloads.
    // Optional/defaulted, recursive, generic, and unverified imports stay excluded.
    for (const item of allItems) {
      const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
      if (
        decl.kind === "SchemaDeclaration" &&
        decl.body.kind === "TaggedUnionSchema" &&
        !this.declaredErrorUnions.has(decl.id.name) &&
        !decl.typeParams?.length &&
        decl.body.variants.length > 0 &&
        decl.body.variants.every((variant) =>
          variant.fields.every(
            (field) =>
              field.name.name !== "_tag" &&
              field.typeAnnotation.kind === "TypeReferenceNode" &&
              !field.typeAnnotation.typeArgs?.length &&
              ((["String", "Number", "Boolean"].includes(
                field.typeAnnotation.name.name,
              ) &&
                !this.declaredTypeNames.has(field.typeAnnotation.name.name)) ||
                this.identityRecordSchemas.has(
                  field.typeAnnotation.name.name,
                ) ||
                this.options.importedIdentitySchemas?.has(
                  field.typeAnnotation.name.name,
                ) === true),
          ),
        )
      ) {
        this.checkedTaggedSchemas.set(decl.id.name, decl.body);
      }
    }
    let changed = true;
    while (changed) {
      changed = false;
      for (const item of allItems) {
        const decl =
          item.kind === "ExportDeclaration" ? item.declaration : item;
        if (
          decl.kind === "SchemaDeclaration" &&
          (decl.body.kind === "RecordSchema" ||
            decl.body.kind === "TaggedUnionSchema") &&
          !staticTypeNames.has(decl.id.name)
        ) {
          const visibleStatics = new Set(staticTypeNames);
          for (const param of decl.typeParams ?? [])
            visibleStatics.delete(param.name.name);
          if (
            isRecordContract(decl.body, visibleStatics, unverifiedTypeImports)
          ) {
            staticTypeNames.add(decl.id.name);
            changed = true;
          }
        }
      }
    }

    for (const name of findRecursiveTaggedUnions(allItems))
      this.recursiveTaggedUnions.add(name);

    for (const item of allItems) {
      const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
      if (decl.kind === "SchemaDeclaration") {
        if (decl.body.kind === "RecordSchema") {
          this.schemaRecordFields.set(decl.id.name, decl.body.fields);
        }
        if (
          decl.body.kind === "RecordSchema" &&
          staticTypeNames.has(decl.id.name)
        ) {
          this.recordContracts.set(decl.id.name, recordContractType(decl.body));
        } else if (
          (decl.body.kind === "RecordSchema" &&
            !staticTypeNames.has(decl.id.name)) ||
          (decl.body.kind === "TypeSignatureSchema" &&
            decl.body.runtimeAlias) ||
          decl.body.kind === "StructuralUnionSchema" ||
          (decl.body.kind === "TaggedUnionSchema" &&
            !staticTypeNames.has(decl.id.name) &&
            !decl.typeParams?.length &&
            !this.recursiveTaggedUnions.has(decl.id.name)) ||
          decl.body.kind === "RefinementSchema" ||
          decl.body.kind === "ImportedTsSchema"
        ) {
          this.runtimeSchemaNames.add(decl.id.name);
        }
      }
    }
    for (const item of allItems) {
      const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
      if (
        decl.kind !== "SchemaDeclaration" ||
        !decl.typeParams?.length ||
        this.recordContracts.has(decl.id.name)
      )
        continue;
      if (
        decl.body.kind === "RecordSchema" ||
        (decl.body.kind === "TypeSignatureSchema" && decl.body.runtimeAlias) ||
        decl.body.kind === "StructuralUnionSchema"
      ) {
        this.genericDataSchemas.set(decl.id.name, decl.typeParams.length);
        this.genericSchemaDeclarations.set(decl.id.name, decl);
      } else if (
        decl.body.kind === "TaggedUnionSchema" &&
        !staticTypeNames.has(decl.id.name) &&
        this.canEmitGenericTaggedUnion(decl)
      ) {
        this.genericDataSchemas.set(decl.id.name, decl.typeParams.length);
        this.genericSchemaDeclarations.set(decl.id.name, decl);
      }
    }
    for (const item of allItems) {
      const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
      if (
        decl.kind === "SchemaDeclaration" &&
        !this.runtimeSchemaNames.has(decl.id.name) &&
        !this.genericDataSchemas.has(decl.id.name)
      )
        this.staticSchemas.add(decl.id.name);
    }
    for (const error of localErrors.values()) {
      if (!error.payload) continue;
      const payload = error.payload.name.name;
      const imported = this.userImportBindings.has(payload);
      const fields = this.schemaRecordFields.get(payload);
      // Early TypeScript probes do not carry the imported field table.
      if (imported && !fields && options.allowAmbiguousPipeline) continue;
      if (
        !fields ||
        staticTypeNames.has(payload) ||
        this.genericDataSchemas.has(payload) ||
        (!imported && !this.runtimeSchemaNames.has(payload))
      )
        throw new FunkScriptError(
          `Error '${error.id.name}' requires a named runtime record schema. '${payload}' is not a concrete record schema.`,
          error.payload.span,
        );
      if (
        !imported &&
        allItems.some((item) => {
          const decl =
            item.kind === "ExportDeclaration" ? item.declaration : item;
          return (
            decl.kind === "SchemaDeclaration" &&
            decl.id.name === payload &&
            decl.span.start.offset > error.span.start.offset
          );
        })
      )
        throw new FunkScriptError(
          `Declare schema '${payload}' before error '${error.id.name}'.`,
          error.payload.span,
        );
      if (fields.some((field) => field.name.name === "_tag"))
        throw new FunkScriptError(
          "Error payloads cannot declare '_tag'. The error name supplies the tag.",
          error.payload.span,
        );
    }
  }

  public emit(): string {
    const bodyParts =
      this.program?.body.map((decl) => this.emitTopLevelDeclaration(decl)) ??
      [];

    // Generate header imports
    let header = "";
    const generatedEffectImports = Array.from(this.effectImports).filter(
      (name) => {
        const asMatch = /^(.+?)\s+as\s+(.+)$/.exec(name);
        const localName = asMatch ? asMatch[2] : name;
        const source = COMPANION_IMPORT_SOURCE[asMatch ? asMatch[1] : name];
        if (source) return !this.userImportBindings.has(localName);
        return !this.userEffectBindings.has(localName);
      },
    );
    // Generated imports stay in the header, preserving their module evaluation
    // order. Compatible user bindings can share that existing import.
    const mergeNamedImport = (source: string, names: string[]): string[] => {
      if (this.modularEffectImports) return names;
      const decl = this.program?.body.find(
        (item) =>
          item.kind === "ImportDeclaration" &&
          (item.source.raw === JSON.stringify(source) ||
            item.source.raw === `'${source}'`) &&
          !item.isSideEffect &&
          !item.isTypeOnly &&
          !item.defaultBinding &&
          !item.namespaceBinding &&
          item.specifiers.length > 0,
      );
      if (!decl || decl.kind !== "ImportDeclaration") return names;
      const index = this.program!.body.indexOf(decl);
      bodyParts[index] = "";
      const userNames = decl.specifiers.map((spec) => {
        const names =
          spec.imported.name === spec.local.name
            ? this.emitIdentifier(spec.local)
            : `${this.emitIdentifier(spec.imported)} as ${this.emitIdentifier(spec.local)}`;
        return `${spec.isTypeOnly ? "type " : ""}${names}`;
      });
      return [...userNames, ...names];
    };
    if (generatedEffectImports.length > 0) {
      if (this.modularEffectImports) {
        for (const name of generatedEffectImports.sort()) {
          const asMatch = /^(.+?)\s+as\s+(.+)$/.exec(name);
          const moduleName = asMatch ? asMatch[1] : name;
          const localName = asMatch ? asMatch[2] : name;
          const source = COMPANION_IMPORT_SOURCE[moduleName];
          if (moduleName === "pipe") {
            const spec =
              localName === moduleName ? "pipe" : `pipe as ${localName}`;
            header += `import { ${spec} } from "effect/Function";\n`;
          } else if (source) {
            const spec =
              localName === moduleName
                ? moduleName
                : `${moduleName} as ${localName}`;
            header += `import { ${spec} } from ${JSON.stringify(source)};\n`;
          } else {
            header += `import * as ${localName} from "effect/${moduleName}";\n`;
          }
        }
      } else {
        const bySource = new Map<string, string[]>();
        for (const name of generatedEffectImports.sort()) {
          const asMatch = /^(.+?)\s+as\s+(.+)$/.exec(name);
          const moduleName = asMatch ? asMatch[1] : name;
          const source = COMPANION_IMPORT_SOURCE[moduleName] ?? "effect";
          const list = bySource.get(source) ?? [];
          list.push(name);
          bySource.set(source, list);
        }
        for (const source of [...bySource.keys()].sort()) {
          const names = bySource.get(source)!;
          const combined = mergeNamedImport(source, names);
          header += `import { ${combined.join(", ")} } from ${JSON.stringify(source)};\n`;
        }
      }
    }
    const generatedEsToolkitImports = Array.from(this.esToolkitImports)
      .filter((name) => !this.userEsToolkitBindings.has(name))
      .map((name) => (name === "slug" ? "kebabCase as slug" : name))
      .sort((a, b) => a.localeCompare(b));
    if (generatedEsToolkitImports.length > 0) {
      const combined = mergeNamedImport(
        "es-toolkit",
        generatedEsToolkitImports,
      );
      header += `import { ${combined.join(", ")} } from "es-toolkit";\n`;
    }
    if (this.needsCheckedRecordDecoder) {
      const helpers = ["decodeCheckedRecord as $funkscriptDecodeCheckedRecord"];
      if (this.checkedCallbackKinds.has("sync"))
        helpers.push("checkedSync as $funkscriptCheckedSync");
      if (this.checkedCallbackKinds.has("void"))
        helpers.push("checkedSyncVoid as $funkscriptCheckedSyncVoid");
      if (this.checkedCallbackKinds.has("promise"))
        helpers.push("checkedPromise as $funkscriptCheckedPromise");
      if (this.checkedCallbackKinds.has("effect"))
        helpers.push(
          "checkedEffect as $funkscriptCheckedEffect",
          "type CallbackBoundaryError as $funkscriptCallbackBoundaryError",
        );
      header += `import { ${helpers.join(", ")} } from "funkscript/callback";\n`;
    }
    if (this.needsTsPattern) {
      header += `import { match, P } from "ts-pattern";\n`;
    }
    if (this.needsMutative) {
      header += `import { create } from "mutative";\n`;
    }
    if (this.needsJsInterop) {
      header += `import { jsInterop as __funkscriptJs } from "funkscript/js";\n`;
    }
    const runtimeHelpers = runtimeHelperImports({
      fromNullishOrElse: this.needsFromNullishOrElse,
      fromNullishOr: this.needsFromNullishOr,
      optionTry: this.needsOptionTry,
      withDefault: this.needsWithDefault,
    });
    if (this.needsCallableSchema)
      runtimeHelpers.push("callableSchema as $funkscriptCallableSchema");
    if (runtimeHelpers.length > 0) {
      header += `import { ${runtimeHelpers.join(", ")} } from "funkscript/runtime";\n`;
    }
    if (this.needsOptionalProperty) {
      header += `import { optionalProperty as $funkscriptOptionalProperty } from "funkscript/record";\n`;
    }
    header += emitRuntimeHelpers({
      referenceEquality: this.needsReferenceEquality,
    });

    if (header.length > 0) {
      header += "\n";
    }

    return header + bodyParts.join("\n\n").trim() + "\n";
  }

  private emitTopLevelDeclaration(
    decl: TopLevelDeclaration,
    isExport = false,
  ): string {
    return emitTopLevelDeclaration(this, decl, isExport);
  }

  public emitSchemaDeclaration(
    decl: SchemaDeclaration,
    isExport: boolean,
  ): string {
    return emitSchemaDeclaration(this, decl, isExport);
  }

  public emitSchemaTypeField(
    typeNode: TypeNode,
    options?: SchemaTypeFieldOptions,
  ): string {
    return emitSchemaTypeField(this, typeNode, options);
  }

  public emitErrorDeclaration(
    decl: ErrorDeclaration,
    isExport: boolean,
  ): string {
    return emitErrorDeclaration(this, decl, isExport);
  }

  public emitServiceDeclaration(
    decl: ServiceDeclaration,
    isExport: boolean,
  ): string {
    return emitServiceDeclaration(this, decl, isExport);
  }

  public isPrimitiveType(type?: TypeNode): boolean {
    return isPrimitiveType(type);
  }

  public isPrimitive(expr: Expression): boolean {
    if (
      expr.kind === "NumberLiteral" ||
      expr.kind === "StringLiteral" ||
      expr.kind === "BooleanLiteral"
    ) {
      return true;
    }
    if (expr.kind === "UnaryExpression") {
      return true;
    }
    if (expr.kind === "BinaryExpression") {
      return true;
    }
    if (
      expr.kind === "Identifier" &&
      this.primitiveIdentifiers.has(expr.name)
    ) {
      return true;
    }
    return false;
  }

  private isOptionalParameter(name: string): boolean {
    return (
      [...this.parameterScopes]
        .reverse()
        .find((scope) => scope.has(name))
        ?.get(name) ?? false
    );
  }

  public recordFields(name: string): Map<string, RecordFieldInfo> | undefined {
    for (let i = this.recordScopes.length - 1; i >= 0; i--) {
      if (this.recordScopes[i].has(name)) return this.recordScopes[i].get(name);
    }
    return undefined;
  }

  public recordField(expr: Expression): RecordFieldInfo | undefined {
    if (
      expr.kind === "IndexExpression" &&
      expr.index.kind === "StringLiteral"
    ) {
      const propName = expr.index.parts
        .map((p) => ("value" in p ? String(p.value) : ""))
        .join("");
      const fields =
        expr.object.kind === "Identifier"
          ? this.recordFields(expr.object.name)
          : this.recordField(expr.object)?.fields;
      return fields?.get(propName);
    }
    if (expr.kind !== "MemberExpression") return undefined;
    const fields =
      expr.object.kind === "Identifier"
        ? this.recordFields(expr.object.name)
        : this.recordField(expr.object)?.fields;
    return fields?.get(expr.property.name);
  }

  public getTypeNodeForIdentifier(name: string): TypeNode | undefined {
    for (let i = this.variableTypeScopes.length - 1; i >= 0; i--) {
      if (this.variableTypeScopes[i].has(name)) {
        return this.variableTypeScopes[i].get(name);
      }
    }
    return this.bindings.get(name)?.typeAnnotation;
  }

  private unwrapTypeAlias(
    type: TypeNode | undefined,
    visited: Set<string> = new Set(),
  ): TypeNode | undefined {
    let curr = type;
    while (
      curr?.kind === "TypeReferenceNode" &&
      !curr.typeArgs?.length &&
      this.typeSignatureSchemas.has(curr.name.name) &&
      !visited.has(curr.name.name)
    ) {
      visited.add(curr.name.name);
      curr = this.typeSignatureSchemas.get(curr.name.name);
    }
    return curr;
  }

  public getTypeNodeForExpression(expr: Expression): TypeNode | undefined {
    return this.unwrapTypeAlias(
      this.resolveExpressionTypeNode(expr, new Set()),
    );
  }

  private resolveExpressionTypeNode(
    expr: Expression,
    visited: Set<string>,
  ): TypeNode | undefined {
    if (expr.kind === "Identifier") {
      for (let i = this.variableTypeScopes.length - 1; i >= 0; i--) {
        if (this.variableTypeScopes[i].has(expr.name))
          return this.variableTypeScopes[i].get(expr.name);
      }
      if (visited.has(expr.name)) return undefined;
      const binding = this.bindings.get(expr.name);
      if (!binding) return undefined;
      if (binding.typeAnnotation) return binding.typeAnnotation;
      visited.add(expr.name);
      return this.resolveExpressionTypeNode(binding.init, visited);
    }
    if (expr.kind === "FunctionExpression" && expr.returnType) {
      return {
        kind: "FunctionTypeNode",
        params: expr.params,
        typeParams: expr.typeParams,
        returnType: expr.returnType,
        span: expr.span,
      };
    }
    if (expr.kind === "CallExpression") {
      const callee = this.resolveExpressionTypeNode(expr.callee, visited);
      if (callee?.kind === "FunctionTypeNode") return callee.returnType;
    }
    if (expr.kind === "MemberExpression") {
      return this.fieldType(
        this.resolveExpressionTypeNode(expr.object, visited),
        expr.property.name,
      );
    }
    return undefined;
  }

  private fieldType(
    object: TypeNode | undefined,
    key: string,
  ): TypeNode | undefined {
    let record = this.unwrapTypeAlias(object);
    if (record?.kind === "TypeReferenceNode") {
      const name = record.name.name;
      const known = this.nullishSchemaFields.get(name)?.get(key);
      if (known) return known;
      // Only resolve local names in this module. Imported field paths are
      // resolved in the module that owns the schema.
      if (this.declaredTypeNames.has(name)) {
        const field = this.schemaRecordFields
          .get(name)
          ?.find((f) => f.name.name === key);
        const child = this.unwrapTypeAlias(field?.typeAnnotation);
        if (this.isRecordType(child)) return child;
      }
      record =
        name === "Option" && record.typeArgs?.length === 1
          ? record.typeArgs[0]
          : this.recordContracts.get(name);
    }
    if (record?.kind === "RecordTypeNode")
      return record.fields.find((f) => f.name.name === key)?.typeAnnotation;
    return undefined;
  }

  private isRecordType(type: TypeNode | undefined): boolean {
    return (
      type?.kind === "RecordTypeNode" ||
      (type?.kind === "TypeReferenceNode" &&
        (this.nullishSchemaFields.has(type.name.name) ||
          this.schemaRecordFields.has(type.name.name) ||
          this.recordContracts.has(type.name.name)))
    );
  }

  // Retain only facts used for raw nullish matches and their record paths.
  // An unknown binding must still shadow any outer binding with the same name.
  public trackBindingType(
    target: BindingTarget | Pattern,
    type: TypeNode | undefined,
    explicit = false,
  ): void {
    const scope = this.variableTypeScopes.at(-1);
    if (!scope) return;
    if (target.kind === "RecordPattern") {
      for (const field of target.fields) {
        this.trackBindingType(
          field.pattern ?? field.key,
          field.isRest ? undefined : this.fieldType(type, field.key.name),
        );
      }
      return;
    }
    const resolved = this.unwrapTypeAlias(type);
    const result =
      resolved?.kind === "FunctionTypeNode" ? resolved.returnType : resolved;
    const retain =
      explicit ||
      this.isRecordType(resolved) ||
      (result?.kind === "TypeReferenceNode" &&
        result.name.name === "JSNullish");
    for (const name of this.collectBindingNames(target))
      scope.set(
        name,
        retain && target.kind !== "ArrayPattern" ? type : undefined,
      );
  }

  public trackEffectBinding(target: BindingTarget, effect: Expression): void {
    const type = this.getTypeNodeForExpression(effect);
    let success = type?.kind === "EffectTypeNode" ? type.success : undefined;
    if (
      effect.kind === "CallExpression" &&
      effect.callee.kind === "MemberExpression" &&
      effect.callee.object.kind === "UpperIdentifier" &&
      effect.callee.object.name === "Effect" &&
      (!this.isUserBinding("Effect") ||
        this.effectModuleBindings.has("Effect")) &&
      effect.callee.property.name === "succeed" &&
      effect.args.length === 1
    ) {
      success = this.getTypeNodeForExpression(effect.args[0]);
    }
    this.trackBindingType(target, success);
  }

  private isTargetNativeCategory(
    expr: Expression,
    category: string,
    prop: string,
    visitedBindings: Set<string> = new Set(),
  ): boolean {
    if (category === "array" && expr.kind === "ArrayExpression") return true;
    if (
      category === "string" &&
      (expr.kind === "StringLiteral" || expr.kind === "TemplateLiteral")
    )
      return true;
    if (expr.kind === "CallExpression") {
      const callee = expr.callee;
      if (callee.kind === "Identifier" || callee.kind === "UpperIdentifier") {
        if (category === "array" && callee.name === "Array") return true;
        if (
          category === "collection" &&
          (callee.name === "Map" ||
            callee.name === "Set" ||
            callee.name === "WeakMap" ||
            callee.name === "WeakSet")
        )
          return true;
        if (category === "date" && callee.name === "Date") return true;
      }
    }

    const typeNode = this.getTypeNodeForExpression(expr);
    if (typeNode) {
      if (typeNode.kind === "ArrayTypeNode") {
        return category === "array";
      }
      if (typeNode.kind === "TypeReferenceNode") {
        const typeName = typeNode.name.name;
        if (typeName === "Array" || typeName === "ReadonlyArray") {
          return category === "array";
        }
        if (typeName === "String" || typeName === "string") {
          return category === "string";
        }
        if (
          typeName === "Map" ||
          typeName === "Set" ||
          typeName === "WeakMap" ||
          typeName === "WeakSet"
        ) {
          return category === "collection";
        }
        if (typeName === "Date") {
          return category === "date";
        }
        // Any other type reference (URLSearchParams, Headers, FormData, Request, Response, URL, Observable, QueryBuilder, Parser, Store, etc.)
        // is NOT a native JavaScript type replaced by Effect.
        return false;
      }
      if (
        typeNode.kind === "RecordTypeNode" ||
        typeNode.kind === "FunctionTypeNode"
      ) {
        return false;
      }
    }

    if (expr.kind === "Identifier") {
      const name = expr.name;
      // Check if initialized from a binding
      const binding = this.bindings.get(name);
      if (binding) {
        if (!visitedBindings.has(name)) {
          visitedBindings.add(name);
          if (
            this.isTargetNativeCategory(
              binding.init,
              category,
              prop,
              visitedBindings,
            )
          ) {
            return true;
          }
        }
      }
    }

    // TypeScript TypeChecker check (for unannotated identifiers, ts escape blocks, external imports)
    if (this.options.context) {
      const context = this.options.context;
      const source = context.getCurrentSource();
      if (source !== undefined && expr.kind === "Identifier") {
        if (!this.nativeCategories.has(expr.name)) {
          const categories = withTypeScript7Probe(
            context,
            source,
            (sourceFile, checker) => {
              let found: ts.Node | undefined;
              const visit = (node: ts.Node): void => {
                if (ts.isIdentifier(node) && node.text === expr.name)
                  found = node;
                if (!found) node.forEachChild(visit);
              };
              visit(sourceFile);
              if (!found) return undefined;
              const type = checker.getTypeAtLocation(found);
              const name =
                type.getSymbol()?.name ?? type.getAliasSymbol()?.name;
              const result = new Set<string>();
              if (
                checker.isArrayType(type) ||
                name === "Array" ||
                name === "ReadonlyArray"
              )
                result.add("array");
              if (type.flags & TypeFlags.StringLike) result.add("string");
              if (
                name === "Map" ||
                name === "Set" ||
                name === "WeakMap" ||
                name === "WeakSet"
              )
                result.add("collection");
              if (name === "Date") result.add("date");
              return result;
            },
          );
          this.nativeCategories.set(expr.name, categories);
        }
        const categories = this.nativeCategories.get(expr.name);
        if (categories) return categories.has(category);
      }
    }

    return false;
  }

  private isHtmlPropsType(type?: TypeNode): boolean {
    if (!type) return false;
    if (type.kind === "TypeReferenceNode" && type.name.name === "HtmlProps")
      return true;
    if (type.kind === "IntersectionTypeNode") {
      return type.types.some((t) => this.isHtmlPropsType(t));
    }
    return false;
  }

  public isOptionalValue(expr: Expression): boolean {
    if (expr.kind === "Identifier") return this.isOptionalParameter(expr.name);
    if (expr.kind === "MemberExpression")
      return this.recordField(expr)?.optional ?? false;
    if (expr.kind === "IndexExpression") return true;
    return false;
  }

  private validateRecordDefault(
    value: Expression,
    currentParamNames: Set<string>,
    subsequentParamNames: Set<string>,
  ): void {
    const visit = (
      item: unknown,
      parent?: Record<string, unknown>,
      key?: string,
    ): void => {
      if (!item || typeof item !== "object") return;
      if (Array.isArray(item)) {
        for (const child of item) visit(child, parent, key);
        return;
      }
      const node = item as Record<string, unknown>;
      if (node.kind === "Identifier" && typeof node.name === "string") {
        if (
          (parent?.kind === "MemberExpression" && key === "property") ||
          (parent?.kind === "FieldEntry" && key === "key")
        )
          return;
        if (currentParamNames.has(node.name)) {
          throw new FunkScriptError(
            `Defaulted record field cannot reference its own record parameter '${node.name}'`,
            node.span as Span | undefined,
          );
        }
        if (subsequentParamNames.has(node.name)) {
          throw new FunkScriptError(
            `Parameter '${node.name}' cannot be referenced in a default value before its declaration`,
            node.span as Span | undefined,
          );
        }
      }
      for (const [childKey, child] of Object.entries(node)) {
        if (
          childKey !== "span" &&
          childKey !== "typeAnnotation" &&
          childKey !== "returnType"
        )
          visit(child, node, childKey);
      }
    };
    visit(value);
  }

  public emitBindingDeclaration(
    decl: BindingDeclaration,
    isExport = false,
  ): string {
    return emitBindingDeclaration(this, decl, isExport);
  }

  public emitBindingValue(expr: Expression, contextual: boolean): string {
    return contextual
      ? this.withEmitContext({ contextualRecord: true }, () =>
          this.emitExpression(expr),
        )
      : this.emitExpression(expr);
  }

  private emitIdentifier(identifier: Identifier | UpperIdentifier): string {
    return (
      this.options.markIdentifier?.(
        identifier.name,
        identifier.span.start.offset,
      ) ?? identifier.name
    );
  }

  public emitBindingTarget(target: BindingTarget | Pattern): string {
    if (target.kind === "Identifier" || target.kind === "UpperIdentifier") {
      return this.emitIdentifier(target);
    }
    if (target.kind === "VariablePattern") {
      return this.emitIdentifier(target.name);
    }
    if (target.kind === "WildcardPattern" || target.kind === "LiteralPattern") {
      return "";
    }
    if (target.kind === "RestPattern") {
      const arg = this.emitBindingTarget(target.argument);
      return arg ? `...${arg}` : "";
    }
    if (target.kind === "RecordPattern") {
      const fields = target.fields.map((f) => {
        if (f.isRest) {
          return `...${this.emitIdentifier(f.key)}`;
        }
        if (
          !f.pattern ||
          (f.pattern.kind === "VariablePattern" &&
            f.pattern.name.name === f.key.name)
        ) {
          return this.emitIdentifier(f.key);
        }
        return `${this.emitIdentifier(f.key)}: ${this.emitBindingTarget(f.pattern)}`;
      });
      return `{ ${fields.join(", ")} }`;
    }
    if (target.kind === "ArrayPattern") {
      const elements = target.elements.map((el) => this.emitBindingTarget(el));
      while (elements.length > 0 && elements[elements.length - 1] === "") {
        elements.pop();
      }
      return `[${elements.join(", ")}]`;
    }
    return "_";
  }

  public collectBindingNames(target: BindingTarget | Pattern): string[] {
    return collectBindingNames(target);
  }

  // --- Expressions ---

  public emitExpression(expr: Expression): string {
    switch (expr.kind) {
      case "NumberLiteral":
        return expr.raw;
      case "StringLiteral":
        return this.emitStringLiteral(expr);
      case "TemplateLiteral":
        return this.emitTemplateLiteral(expr);
      case "TaggedTemplateExpression":
        return this.emitTaggedTemplateExpression(expr);
      case "RegexLiteral": {
        // TypeScript rejects the v flag on literals at our ES2022 target.
        // Keep Unicode set semantics on runtimes that support them.
        const end = expr.raw.lastIndexOf("/");
        const flags = expr.raw.slice(end + 1);
        if (flags.includes("v")) {
          const pattern = expr.raw.slice(1, end);
          return `new globalThis.RegExp(${JSON.stringify(pattern)}, ${JSON.stringify(flags)})`;
        }
        return expr.raw;
      }
      case "BooleanLiteral":
        return expr.value ? "true" : "false";
      case "Identifier":
      case "UpperIdentifier":
        if (
          this.staticSchemas.has(expr.name) &&
          !this.recordContracts.has(expr.name) &&
          !this.bindings.has(expr.name) &&
          !this.parameterScopes.some((scope) => scope.has(expr.name)) &&
          !this.localBindingScopes.some((scope) => scope.has(expr.name))
        )
          throw new StaticSchemaError(
            `'${expr.name}' is a type-only declaration with no runtime schema. Use a schema with a decoder to validate data.`,
            expr.span,
          );
        if (this.recordContracts.has(expr.name))
          throw new StaticSchemaError(
            `${expr.name} is a compile-time record contract, not a runtime schema. Validate data separately and use an explicit checked callback boundary for foreign functions.`,
            expr.span,
          );
        if (expr.name === "Void") return "undefined";
        if (expr.name === "dbg" && !this.isUserBinding("dbg")) {
          return `((__v: any) => { console.log(__v); return __v; })`;
        }
        if (
          EFFECT_BUILTIN_MODULES.has(expr.name) &&
          !NATIVE_CONSTRUCTOR_NAMES.has(expr.name) &&
          !this.isUserBinding(expr.name)
        ) {
          this.effectImports.add(expr.name);
        }
        if (!this.emitCtx.suppressRecordDefaults) {
          const fields = this.recordFields(expr.name);
          if (fields) {
            const defaults = [...fields.entries()].filter(
              ([_, info]) => info.defaultBinding,
            );
            if (defaults.length > 0) {
              return `({ ...${this.emitIdentifier(expr)}, ${defaults.map(([key, info]) => `${key}: ${info.defaultBinding}`).join(", ")} })`;
            }
          }
        }
        return this.emitIdentifier(expr);
      case "Placeholder":
        return this.emitCtx.currentPlaceholderParam ?? "__placeholder";
      case "TypedHole":
        return `(() => { throw new Error("Typed hole reached: ${expr.label || "???"}"); })()`;
      case "PipelineExpression":
        return this.emitPipelineExpression(expr);
      case "BinaryExpression":
        return this.emitBinaryExpression(expr);
      case "UnaryExpression":
        return this.emitUnaryExpression(expr);
      case "CallExpression":
        return this.emitCallExpression(expr);
      case "ServiceLayerExpression": {
        if (expr.service.kind === "UpperIdentifier") {
          const service = this.services.get(expr.service.name);
          const record =
            expr.implementation.kind === "EffectBlockExpression"
              ? expr.implementation.finalExpression
              : expr.implementation;
          if (service && record.kind === "RecordExpression")
            this.trackServiceParameters(service, record);
        }
        const layer = this.serviceLayerName();
        const method =
          expr.implementation.kind === "RecordExpression"
            ? "succeed"
            : "effect";
        return `${layer}.${method}(${this.emitExpression(expr.service)}, ${this.emitExpression(expr.implementation)})`;
      }
      case "MemberExpression": {
        const prop = expr.property.name;
        const jsonMember = prop !== "decodeSync" && codecMethods.has(prop);
        if (jsonMember && this.isSchemaReceiver(expr))
          return this.emitCodec(prop, expr.object);
        const field = this.recordField(expr);
        if (field?.defaultBinding) return field.defaultBinding;
        const object = this.withEmitContext(
          { suppressRecordDefaults: true },
          () => this.emitExpression(expr.object),
        );
        const objectText =
          expr.object.kind === "BinaryExpression" ||
          expr.object.kind === "UnaryExpression"
            ? `(${object})`
            : object;
        const receiver =
          jsonMember && this.options.markCallCallees
            ? `__funkscriptCodecReceiver(${expr.property.span.start.offset}, ${objectText})`
            : objectText;
        const raw = `${receiver}.${this.emitMemberProperty(expr)}`;
        if (field?.optional) {
          this.effectImports.add("Option");
          return `Option.fromNullishOr(${raw})`;
        }
        return raw;
      }
      case "IndexExpression": {
        const field = this.recordField(expr);
        if (field?.defaultBinding) return field.defaultBinding;
        const object = this.withEmitContext(
          { suppressRecordDefaults: true },
          () => this.emitExpression(expr.object),
        );
        const objectText =
          expr.object.kind === "BinaryExpression" ||
          expr.object.kind === "UnaryExpression"
            ? `(${object})`
            : object;
        const raw = `${objectText}[${this.emitExpression(expr.index)}]`;
        if (field?.optional) {
          this.effectImports.add("Option");
          return `Option.fromNullishOr(${raw})`;
        }
        if (expr.index.kind === "StringLiteral") {
          return raw;
        }
        this.needsFromNullishOr = true;
        return `fromNullishOr(${raw})`;
      }
      case "RecordExpression":
        return this.emitRecordExpression(expr);
      case "ArrayExpression":
        return `[${expr.elements.map((e) => this.emitExpression(e)).join(", ")}]`;
      case "FunctionExpression":
        return this.emitFunctionExpression(expr);
      case "MutBlockExpression":
        this.needsMutative = true;
        return `create(${this.emitMutativeRecipe(expr)})`;
      case "MatchExpression":
        return this.emitMatchExpression(expr);
      case "EffectBlockExpression":
        return this.emitEffectBlockExpression(expr);
      case "ParBlockExpression":
        return this.emitParBlockExpression(expr);
      case "JSXElement":
        return this.emitJsxElement(expr);
      case "JSXSelfClosingElement":
        return this.emitJsxSelfClosingElement(expr);
      case "JsExpression":
        return this.emitJsExpression(expr);
      case "TsEscapeExpression":
        return expr.code;
      case "SpreadElement":
        return `...${this.emitExpression(expr.argument)}`;
    }
  }

  public emitJsExpression(expr: JsExpression): string {
    this.needsJsInterop = true;
    // compiler.ts replaces this provisional flag with the nullability inferred
    // from the native TypeScript return type.
    const inner = this.emitInTryContext(expr.expression);
    if (
      expr.expression.kind === "FunctionExpression" &&
      expr.expression.params.length === 0
    ) {
      return `__funkscriptJs(${inner}, false)`;
    }
    const wrapped =
      expr.expression.kind === "RecordExpression" ? `(${inner})` : inner;
    return `__funkscriptJs(() => ${wrapped}, false)`;
  }

  public emitMemberProperty(expr: MemberExpression): string {
    if (
      expr.object.kind === "UpperIdentifier" &&
      expr.object.name === "Effect"
    ) {
      const replacement =
        expr.property.name === "catchAll"
          ? "catch"
          : expr.property.name === "fork"
            ? "forkChild"
            : undefined;
      if (replacement) {
        throw new FunkScriptError(
          `Effect.${expr.property.name} was removed; use Effect.${replacement} instead.`,
          expr.span,
        );
      }
    }
    return this.emitIdentifier(expr.property);
  }

  public emitMutativeRecipe(expr: MutBlockExpression): string {
    return emitMutativeRecipe(this, expr);
  }

  private emitInterpolatedExpression(expr: Expression): string {
    const emitted = this.emitExpression(expr);
    return this.options.markStringConversions
      ? `__funkscriptStringOperand(${expr.span.start.offset}, "interpolation", ${emitted})`
      : emitted;
  }

  public emitStringLiteral(lit: StringLiteral): string {
    if (lit.parts.length === 1 && lit.parts[0].kind === "StringRawPart") {
      return JSON.stringify(lit.parts[0].value);
    }
    const template = lit.parts
      .map((p) => {
        if (p.kind === "StringRawPart")
          return p.value
            .replace(/\\/g, "\\\\")
            .replace(/`/g, "\\`")
            .replace(/\${/g, "\\${")
            .replace(/\r/g, "\\r");
        return `\${${this.emitInterpolatedExpression(p.expression)}}`;
      })
      .join("");
    return `\`${template}\``;
  }

  private emitTemplateLiteral(
    lit: TemplateLiteral,
    markStrings = true,
  ): string {
    const template = lit.parts
      .map((p) => {
        if (p.kind === "StringRawPart")
          return p.value.replace(/`/g, "\\`").replace(/\${/g, "\\${");
        const expression = markStrings
          ? this.emitInterpolatedExpression(p.expression)
          : this.emitExpression(p.expression);
        return `\${${expression}}`;
      })
      .join("");
    return `\`${template}\``;
  }

  private emitTaggedTemplateExpression(expr: TaggedTemplateExpression): string {
    const tag = this.emitExpression(expr.tag);
    let typeArgs = "";
    if (expr.typeArguments && expr.typeArguments.length > 0) {
      typeArgs =
        "<" +
        expr.typeArguments.map((t) => this.emitTypeNode(t)).join(", ") +
        ">";
    }
    return `${tag}${typeArgs}${this.emitTemplateLiteral(expr.template, false)}`;
  }

  private emitDbg(args?: Expression[], isPipeline = false): string {
    if (!args || args.length === 0) {
      return isPipeline
        ? `((__v) => { console.log(__v); return __v; })`
        : `((__v: any) => { console.log(__v); return __v; })`;
    }
    if (isPipeline) {
      const label = this.emitExpression(args[0]);
      return `((__v) => { console.log(${label}, __v); return __v; })`;
    }
    if (args.length === 1) {
      const val = this.emitExpression(args[0]);
      return `((__v) => { console.log(__v); return __v; })(${val})`;
    }
    const label = this.emitExpression(args[0]);
    const val = this.emitExpression(args[1]);
    return `((__v) => { console.log(${label}, __v); return __v; })(${val})`;
  }

  private emitFromNullish(
    name: "fromNullishOr" | "fromNullishOrElse",
    args?: Expression[],
  ): string {
    if (name === "fromNullishOrElse") {
      this.needsFromNullishOrElse = true;
    } else {
      this.needsFromNullishOr = true;
    }
    if (!args) return name;
    return `${name}(${args.map((a) => this.emitExpression(a)).join(", ")})`;
  }

  private withPlaceholderParam(fn: (param: string) => string): string {
    const placeholderParam = this.emitCtx.currentPlaceholderParam
      ? `__p${++this.placeholderCounter}`
      : "__p";
    return this.withEmitContext(
      { currentPlaceholderParam: placeholderParam },
      () => fn(placeholderParam),
    );
  }

  private isSchemaReceiver(member: MemberExpression): boolean {
    if (this.options.schemaCodecMembers?.has(member.property.span.start.offset))
      return true;
    const receiver = member.object;
    // Keep built-in Schema.String etc. available in the checker-free playground.
    const root =
      receiver.kind === "MemberExpression" ? receiver.object : receiver;
    if (root.kind !== "UpperIdentifier" && root.kind !== "Identifier")
      return false;
    const name = root.name;
    if (
      this.parameterScopes.some((scope) => scope.has(name)) ||
      this.localBindingScopes.some((scope) => scope.has(name))
    )
      return false;
    if (receiver.kind === "MemberExpression")
      return (
        name === "Schema" &&
        !this.unsafeSchemaBinding &&
        !this.bindings.has(name) &&
        !this.declaredTypeNames.has(name) &&
        /^[A-Z]/.test(receiver.property.name)
      );
    return (
      this.runtimeSchemaNames.has(name) ||
      this.options.importedDataSchemas?.has(name) === true
    );
  }

  private emitCodec(
    name: string,
    schema: Expression,
    input?: Expression,
  ): string {
    this.effectImports.add("Schema");
    const target = this.emitExpression(schema);
    const codec =
      name === "decodeSync" ? target : `Schema.fromJsonString(${target})`;
    const fn = `Schema.${codecMethods.get(name)}(${codec})`;
    return input ? `${fn}(${this.emitExpression(input)})` : fn;
  }

  private emitCodecCall(
    expr: CallExpression,
    piped: boolean,
  ): string | undefined {
    const { callee, args } = expr;
    const member = callee.kind === "MemberExpression";
    if (!member && callee.kind !== "Identifier") return;
    const name = member ? callee.property.name : callee.name;
    if (
      !codecMethods.has(name) ||
      (member
        ? name === "decodeSync" || !this.isSchemaReceiver(callee)
        : this.isUserBinding(name))
    )
      return;

    // Normalize schema.method(input) and method(schema, input) before checking arity.
    const schema = member ? callee.object : args[0];
    const inputs = member ? args : args.slice(1);
    if (!schema || inputs.length > (piped ? 0 : 1)) {
      const expected = piped
        ? "its input from the pipeline"
        : member
          ? "at most one input"
          : "a schema and optionally an input";
      throw new FunkScriptError(`${name} expects ${expected}.`, expr.span);
    }
    if (name === "decodeSync" && inputs.length)
      this.checkRepeatedDecode(inputs[0], { ...expr, args: [schema] });
    return this.emitCodec(name, schema, inputs[0]);
  }

  private emitCallExpression(expr: CallExpression): string {
    if (expr.args.length === 1)
      this.checkRepeatedDecode(expr.args[0], expr.callee);
    const codec = this.emitCodecCall(expr, false);
    if (codec !== undefined) return codec;
    if (expr.isTailCall) return `new $TailNext(${tailArguments(this, expr)})`;
    if (
      !this.isUserBinding("dbg") &&
      expr.callee.kind === "Identifier" &&
      expr.callee.name === "dbg"
    ) {
      return this.emitDbg(expr.args);
    }

    if (
      expr.callee.kind === "MemberExpression" &&
      (expr.callee.object.kind === "Identifier" ||
        expr.callee.object.kind === "UpperIdentifier") &&
      expr.callee.object.name === "Option" &&
      (expr.callee.property.name === "fromNullishOr" ||
        expr.callee.property.name === "fromNullishOrElse")
    ) {
      return this.emitFromNullish(expr.callee.property.name, expr.args);
    }

    if (
      expr.callee.kind === "Identifier" &&
      (expr.callee.name === "fromNullishOr" ||
        expr.callee.name === "fromNullishOrElse") &&
      !this.isUserBinding(expr.callee.name)
    ) {
      return this.emitFromNullish(expr.callee.name, expr.args);
    }

    if (
      expr.callee.kind === "Identifier" &&
      (expr.callee.name === "parseInt" || expr.callee.name === "parseFloat")
    ) {
      throw new FunkScriptError(
        `'${expr.callee.name}()' is banned by the Effect style guide because it produces NaN on invalid input. Use 'Number.parse(s)' instead for total parsing returning Option<number>.`,
        expr.callee.span,
      );
    }

    if (
      (expr.callee.kind === "UpperIdentifier" ||
        expr.callee.kind === "Identifier") &&
      expr.callee.name === "URL" &&
      !this.emitCtx.inTryContext
    ) {
      throw new FunkScriptError(
        `'URL(...)' is unsafe because URL constructors throw on malformed input. Guard it with 'js URL(...)', 'Result.try(() => URL(...))', or 'Option.try(() => URL(...))'.`,
        expr.callee.span,
      );
    }

    if (
      expr.callee.kind === "MemberExpression" &&
      (expr.callee.object.kind === "Identifier" ||
        expr.callee.object.kind === "UpperIdentifier") &&
      expr.callee.object.name === "Option" &&
      expr.callee.property.name === "try"
    ) {
      this.needsOptionTry = true;
      const emittedArgs = expr.args.map((a) => this.emitTryArgument(a));
      return `optionTry(${emittedArgs.join(", ")})`;
    }

    if (
      expr.callee.kind === "MemberExpression" &&
      (expr.callee.object.kind === "Identifier" ||
        expr.callee.object.kind === "UpperIdentifier") &&
      expr.callee.object.name === "Result" &&
      expr.callee.property.name === "try"
    ) {
      this.effectImports.add("Result");
      const emittedArgs = expr.args.map((a) => this.emitTryArgument(a));
      return `Result.try(${emittedArgs.join(", ")})`;
    }

    if (expr.callee.kind === "MemberExpression") {
      const prop = expr.callee.property.name;
      const root = getRootCalleeName(expr.callee.object);
      const objName =
        expr.callee.object.kind === "Identifier" ||
        expr.callee.object.kind === "UpperIdentifier"
          ? expr.callee.object.name
          : null;

      if (
        (objName === "Number" || objName === "globalThis") &&
        (prop === "parseInt" || prop === "parseFloat")
      ) {
        throw new FunkScriptError(
          `'${objName}.${prop}()' is banned by the Effect style guide because it produces NaN on invalid input. Use 'Number.parse(s)' instead for total parsing returning Option<number>.`,
          expr.callee.property.span,
        );
      }

      if (
        (objName === "JSON" || objName === "globalThis") &&
        prop === "parse" &&
        !this.emitCtx.inTryContext
      ) {
        throw new FunkScriptError(
          `'JSON.parse()' is unsafe because it throws on malformed input. Guard it with 'js JSON.parse(...)', 'Result.try(() => JSON.parse(...))', or use 'decodeJson(MySchema)'.`,
          expr.callee.property.span,
        );
      }

      if (
        (objName === "Math" || objName === "globalThis") &&
        prop === "random"
      ) {
        throw new FunkScriptError(
          `'Math.random()' is banned by the Effect style guide because it is unmanaged and non-deterministic. Use 'Random.next' or 'Random.nextIntBetween' instead.`,
          expr.callee.property.span,
        );
      }

      if (
        (expr.callee.object.kind === "Identifier" ||
          expr.callee.object.kind === "UpperIdentifier") &&
        expr.callee.object.name === "Object" &&
        BANNED_OBJECT_STATIC_METHODS.has(prop)
      ) {
        const replacement = BANNED_OBJECT_STATIC_METHODS.get(prop)!;
        throw new FunkScriptError(
          `'Object.${prop}()' is banned by the Effect style guide. Use ${replacement} instead.`,
          expr.callee.property.span,
        );
      }

      const isAllowed =
        root !== null &&
        (root[0] === root[0].toUpperCase() ||
          EFFECT_MODULE_NAMES.has(root) ||
          EFFECT_BUILTIN_MODULES.has(root));

      if (
        !isAllowed &&
        !this.activeDraftParams.has(root ?? "") &&
        BANNED_INSTANCE_METHODS.has(prop)
      ) {
        const info = BANNED_INSTANCE_METHODS.get(prop)!;
        if (
          this.isTargetNativeCategory(expr.callee.object, info.category, prop)
        ) {
          if (["push", "pop", "shift", "unshift", "splice"].includes(prop)) {
            throw new FunkScriptError(
              `In-place mutation '.${prop}()' is quarantined in FunkScript. Use '${info.replacement}(...)' or pipeline '${info.pipeline}' instead, or isolate mutable edits inside 'mut (draft) => { ... }'.`,
              expr.callee.property.span,
            );
          } else {
            throw new FunkScriptError(
              `Native ${info.category} method '.${prop}()' is banned by the Effect style guide. Use '${info.replacement}(...)' or pipeline '${info.pipeline}' instead.`,
              expr.callee.property.span,
            );
          }
        }
      }

      if (
        (expr.callee.object.kind === "Identifier" ||
          expr.callee.object.kind === "UpperIdentifier") &&
        EFFECT_BUILTIN_MODULES.has(expr.callee.object.name)
      ) {
        this.effectImports.add(expr.callee.object.name);
      }
    }

    if (
      (expr.callee.kind === "UpperIdentifier" ||
        expr.callee.kind === "Identifier") &&
      (expr.callee.name === "Map" || expr.callee.name === "WeakMap") &&
      expr.args.length === 1 &&
      !this.isUserBinding(expr.callee.name)
    ) {
      return `new ${expr.callee.name}(${this.emitExpression(expr.args[0])} as any)`;
    }

    if (this.options.constructorCalls?.has(expr.callee.span.end.offset)) {
      return `new ${this.emitExpression(expr.callee)}(${expr.args.map((a) => this.emitExpression(a)).join(", ")})`;
    }

    if (
      (expr.callee.kind === "UpperIdentifier" ||
        expr.callee.kind === "Identifier") &&
      AUTO_NEW_CONSTRUCTORS.has(expr.callee.name) &&
      !this.isUserBinding(expr.callee.name)
    ) {
      return `new ${expr.callee.name}(${expr.args.map((a) => this.emitExpression(a)).join(", ")})`;
    }

    if (
      expr.callee.kind === "MemberExpression" &&
      AUTO_NEW_CONSTRUCTORS.has(expr.callee.property.name) &&
      expr.callee.object.kind === "Identifier" &&
      (expr.callee.object.name === "globalThis" ||
        expr.callee.object.name === "window")
    ) {
      return `new ${this.emitExpression(expr.callee)}(${expr.args.map((a) => this.emitExpression(a)).join(", ")})`;
    }

    if (
      (expr.callee.kind === "UpperIdentifier" ||
        expr.callee.kind === "Identifier") &&
      expr.callee.name === "Brand" &&
      !this.isUserBinding(expr.callee.name)
    ) {
      this.effectImports.add("Schema");
      return `Schema.brand(${expr.args.map((a) => this.emitExpression(a)).join(", ")})`;
    }

    const isPipelineStageCall = this.emitCtx.inPipelineStage;
    return this.withEmitContext({ inPipelineStage: false }, () => {
      if (
        this.options.markPipelineSources &&
        !isPipelineStageCall &&
        expr.callee.kind === "Identifier" &&
        expr.args.length >= 1
      ) {
        const fnName = expr.callee.name;
        if (!this.isUserBinding(fnName)) {
          const firstArg = this.emitExpression(expr.args[0]);
          const restArgs = expr.args
            .slice(1)
            .map((a) => this.emitExpression(a));
          const markedFirstArg = `__funkscriptDirectCall(${expr.span.start.offset}, ${firstArg})`;
          return `${fnName}(${[markedFirstArg, ...restArgs].join(", ")})`;
        }
      }

      if (this.options.directCallResolutions?.has(expr.span.start.offset)) {
        const res = this.options.directCallResolutions.get(
          expr.span.start.offset,
        )!;
        if (isEffectModule(res.module)) {
          this.effectImports.add(res.module);
        }
        const callee = `${res.module}.${res.method ?? (expr.callee as Identifier).name}`;
        return `${callee}(${expr.args.map((a) => this.emitExpression(a)).join(", ")})`;
      }

      if (
        expr.callee.kind === "Identifier" &&
        !this.isUserBinding(expr.callee.name) &&
        ES_TOOLKIT_METHODS.has(expr.callee.name)
      ) {
        this.esToolkitImports.add(expr.callee.name);
      }

      const emittedCallee = this.emitExpression(expr.callee);
      const calleeCode =
        this.options.markCallCallees && !isPipelineStageCall
          ? `__funkscriptCallCallee(${expr.callee.span.end.offset}, ${emittedCallee})`
          : emittedCallee;
      return `${calleeCode}(${expr.args
        .map((a) => {
          const emitted = this.emitExpression(a);
          if (this.options.forwardNullArguments?.has(a.span.start.offset)) {
            this.effectImports.add("Option");
            return `Option.getOrNull(${emitted})`;
          }
          if (this.options.forwardOptionalArguments?.has(a.span.start.offset)) {
            this.effectImports.add("Option");
            return `Option.getOrUndefined(${emitted})`;
          }
          return this.options.markCallArguments
            ? `__funkscriptCallArgument(${a.span.start.offset}, ${emitted})`
            : emitted;
        })
        .join(", ")})`;
    });
  }

  private checkRepeatedDecode(input: Expression, stage: Expression): void {
    if (input.kind !== "Identifier") return;
    const type = this.getTypeNodeForIdentifier(input.name);
    if (
      type?.kind !== "TypeReferenceNode" ||
      type.typeArgs?.length ||
      !this.decodedJsParameters.has(type) ||
      this.recordContracts.has(type.name.name)
    )
      return;
    const name = type.name.name;
    if (
      stage.kind !== "CallExpression" ||
      stage.args.length !== 1 ||
      stage.args[0].kind !== "UpperIdentifier" ||
      stage.args[0].name !== name
    )
      return;
    const callee = stage.callee;
    if (callee.kind === "Identifier") {
      if (
        !["decode", "decodeSync"].includes(callee.name) ||
        this.isUserBinding(callee.name)
      )
        return;
    } else if (
      callee.kind !== "MemberExpression" ||
      callee.object.kind !== "UpperIdentifier" ||
      callee.object.name !== "Schema" ||
      this.unsafeSchemaBinding ||
      !["decodeUnknownEffect", "decodeUnknownSync"].includes(
        callee.property.name,
      )
    )
      return;
    throw new FunkScriptError(
      `The js parameter '${input.name}' is already decoded as ${name}. Use '${input.name}' directly or annotate it as Unknown to decode explicitly.`,
      stage.span,
    );
  }

  private emitPipelineExpression(expr: PipelineExpression): string {
    this.effectImports.add("pipe");

    const resolver = new PipelineResolver({
      bindings: this.bindings,
      pipelineCompanions: this.options.pipelineCompanions,
      allowAmbiguousPipeline: this.options.allowAmbiguousPipeline,
      sourceType: (source) => this.getTypeNodeForExpression(source),
      isLocalName: (name) =>
        this.variableTypeScopes.some((scope) => scope.has(name)),
      isUserBinding: (name) => this.isUserBinding(name),
      effectImports: this.effectImports,
      esToolkitImports: this.esToolkitImports,
    });

    // Flatten left-nested pipelines: a |> b |> c
    const stages: Expression[] = [];
    let curr: Expression = expr;
    let deferredSource = false;

    while (curr.kind === "PipelineExpression") {
      stages.unshift(curr.right);
      if (curr.deferred) {
        deferredSource = true;
        curr = curr.left;
        break;
      }
      curr = curr.left;
    }
    stages.unshift(curr);
    if (!deferredSource && stages[1]) this.checkRepeatedDecode(curr, stages[1]);

    let preferredCompanion = resolver.inferPipelineCompanion(stages[0]);
    const emittedStages = stages.map((s, idx) => {
      if (idx === 0) {
        return this.withEmitContext({ inPipelineStage: false }, () => {
          const value = this.emitExpression(s);
          const emitted = deferredSource ? `() => (${value})` : value;
          return this.options.markPipelineSources
            ? `__funkscriptPipelineSource(${s.span.start.offset}, ${emitted})`
            : emitted;
        });
      }
      return this.withEmitContext({ inPipelineStage: true }, () => {
        if (
          idx === 1 &&
          deferredSource &&
          s.kind === "Identifier" &&
          [
            "sync",
            "suspend",
            "promise",
            "try",
            "tryPromise",
            "failSync",
          ].includes(s.name) &&
          !this.isUserBinding(s.name)
        ) {
          this.effectImports.add("Effect");
          return s.name === "try" || s.name === "tryPromise"
            ? `(__thunk) => Effect.${s.name}(__thunk)`
            : `Effect.${s.name}`;
        }
        if (
          idx === 1 &&
          deferredSource &&
          s.kind === "MemberExpression" &&
          s.object.kind === "UpperIdentifier" &&
          s.object.name === "Effect" &&
          (s.property.name === "try" || s.property.name === "tryPromise")
        ) {
          this.effectImports.add("Effect");
          return `(__thunk) => Effect.${s.property.name}(__thunk)`;
        }
        if (s.kind === "MatchExpression" && s.isCatch) {
          return this.emitMatchExpression(s);
        }
        if (s.kind === "MutBlockExpression") {
          this.needsMutative = true;
          return `(__mutInput) => create(__mutInput, ${this.emitMutativeRecipe(s)})`;
        }

        if (!this.isUserBinding("fromNullishOr")) {
          if (s.kind === "Identifier" && s.name === "fromNullishOr") {
            return this.emitFromNullish("fromNullishOr");
          }
        }

        if (!this.isUserBinding("fromNullishOrElse")) {
          if (
            s.kind === "CallExpression" &&
            s.callee.kind === "Identifier" &&
            s.callee.name === "fromNullishOrElse"
          ) {
            return this.emitFromNullish("fromNullishOrElse", s.args);
          }
        }

        if (!this.isUserBinding("dbg")) {
          if (s.kind === "Identifier" && s.name === "dbg") {
            return this.emitDbg(undefined, true);
          }
          if (
            s.kind === "CallExpression" &&
            s.callee.kind === "Identifier" &&
            s.callee.name === "dbg"
          ) {
            return this.emitDbg(s.args, true);
          }
        }

        // Evaluate the argument once outside the generated lambda. A fresh
        // RegExp ignores lastIndex and never mutates a caller's global/sticky regex.
        if (
          s.kind === "CallExpression" &&
          s.callee.kind === "Identifier" &&
          s.callee.name === "test" &&
          !this.isUserBinding("test")
        ) {
          if (s.args.length !== 1)
            throw new FunkScriptError(
              "The test pipeline stage expects one RegExp argument.",
              s.span,
            );
          const pattern = this.emitExpression(s.args[0]);
          preferredCompanion = "Boolean";
          return `((re: RegExp) => (text: string) => new globalThis.RegExp(re).test(text))(${pattern})`;
        }

        if (s.kind === "CallExpression" && !resolver.hasPlaceholder(s)) {
          const codec = this.emitCodecCall(s, true);
          if (codec !== undefined) return codec;
        }

        // Check if stage was resolved by type-directed resolution
        if (this.options.stageResolutions?.has(s.span.start.offset)) {
          const res = this.options.stageResolutions.get(s.span.start.offset)!;
          if (isEffectModule(res.module)) {
            this.effectImports.add(res.module);
          }
          if (
            res.module === "Effect" &&
            (res.method === "retry" ||
              (s.kind === "CallExpression" &&
                (s.callee as Identifier).name === "retry"))
          ) {
            const resolved = resolver.resolvePipelineStage(s, "Effect");
            return this.emitExpression(resolved);
          }
          if (s.kind === "Identifier" || s.kind === "UpperIdentifier") {
            return `${res.module}.${res.method ?? s.name}`;
          }
          if (s.kind === "CallExpression") {
            const callee = s.callee as Identifier | UpperIdentifier;
            const method =
              res.module === "Schema" &&
              (res.method === "decode" ||
                (!res.method && callee.name === "decode"))
                ? "decodeUnknownEffect"
                : (res.method ?? callee.name);
            const calleeName = `${res.module}.${method}`;
            if (resolver.hasPlaceholder(s)) {
              return this.withPlaceholderParam((placeholderParam) => {
                const args = s.args
                  .map((a) => this.emitExpression(a))
                  .join(", ");
                return `(${placeholderParam}) => ${calleeName}(${args})`;
              });
            }
            const args = s.args.map((a) => this.emitExpression(a)).join(", ");
            return `${calleeName}(${args})`;
          }
        }

        // Auto-namespace resolution for pipeline stage callee
        resolver.assertPipelineStageIsNotAmbiguous(s, preferredCompanion);
        const resolvedStage = resolver.resolvePipelineStage(
          s,
          preferredCompanion,
        );

        // `js`, `runPromise`, and `runSync` run an Effect and leave the Effect pipeline domain.
        const isEffectRunner =
          (s.kind === "Identifier" &&
            (s.name === "js" ||
              s.name === "runPromise" ||
              s.name === "runSync")) ||
          (s.kind === "CallExpression" &&
            s.callee.kind === "Identifier" &&
            (s.callee.name === "runPromise" || s.callee.name === "runSync") &&
            s.args.length === 0);
        if (isEffectRunner) preferredCompanion = undefined;

        // Check if stage has placeholder '_'
        if (resolver.hasPlaceholder(resolvedStage)) {
          return this.withPlaceholderParam((placeholderParam) => {
            const body = this.emitExpression(resolvedStage);
            const formattedBody =
              resolvedStage.kind === "RecordExpression" ? `(${body})` : body;
            return `(${placeholderParam}) => ${formattedBody}`;
          });
        }

        if (idx === 1 && s.kind === "MatchExpression" && !s.isCatch) {
          return this.emitMatchExpression(
            s,
            this.getTypeNodeForExpression(stages[0]),
            stages[0],
            this.options.pipelineStageInputCompanions?.get(s.span.start.offset),
          );
        }

        return this.emitExpression(resolvedStage);
      });
    });

    const checkedStages = this.options.markPipelineSources
      ? emittedStages.map((stage, index) =>
          index === 0
            ? stage
            : `(__funkscriptPipelineValue) => __funkscriptPipelineStage(${stages[index].span.start.offset}, ${stage}, __funkscriptPipelineValue)`,
        )
      : emittedStages;
    const formattedStages = checkedStages.map((stage) =>
      indentContinuation(stage, 2),
    );
    return `pipe(\n  ${formattedStages.join(",\n  ")}\n)`;
  }

  private canEmitGenericTaggedUnion(decl: SchemaDeclaration): boolean {
    if (decl.body.kind !== "TaggedUnionSchema" || !decl.typeParams?.length)
      return false;
    if (this.recursiveTaggedUnions.has(decl.id.name)) return false;
    if (
      this.unsafeSchemaBinding ||
      this.declaredTypeNames.has("Schema") ||
      this.bindings.has("Schema")
    )
      return false;
    return genericSchemaParametersAreSupported(decl);
  }

  public isUserBinding(name: string): boolean {
    return (
      this.bindings.has(name) ||
      this.userImportBindings.has(name) ||
      this.userEffectBindings.has(name) ||
      this.userEsToolkitBindings.has(name) ||
      this.declaredTypeNames.has(name) ||
      this.parameterScopes.some((scope) => scope.has(name))
    );
  }

  public isImportedNamespace(name: string): boolean {
    return (
      this.moduleNamespaceBindings.has(name) &&
      !this.bindings.has(name) &&
      !this.parameterScopes.some((scope) => scope.has(name)) &&
      !this.localBindingScopes.some((scope) => scope.has(name))
    );
  }

  private emitBinaryExpression(expr: BinaryExpression): string {
    const precedence = (operator: string): number => {
      switch (operator) {
        case "or":
          return 2;
        case "and":
          return 3;
        case "#=":
        case "#!":
        case "@=":
        case "@!":
          return 4;
        case "<":
        case "<=":
        case ">":
        case ">=":
          return 5;
        case "+":
        case "-":
          return 6;
        case "*":
        case "/":
        case "%":
          return 7;
        default:
          return 6;
      }
    };
    const parentPrecedence = precedence(expr.operator);
    const emitOperand = (
      operand: Expression,
      side: "left" | "right",
      parenthesize: boolean,
    ): string => {
      let emitted = this.emitExpression(operand);
      if (operand.kind === "FunctionExpression") emitted = `(${emitted})`;
      if (parenthesize && operand.kind === "BinaryExpression") {
        const childPrecedence = precedence(operand.operator);
        if (
          childPrecedence < parentPrecedence ||
          (childPrecedence === parentPrecedence && side === "right")
        ) {
          emitted = `(${emitted})`;
        }
      }
      return emitted;
    };
    const markBoolean = (operand: Expression, emitted: string) =>
      this.options.markBooleanOperands
        ? `__funkscriptBooleanOperand(${operand.span.start.offset}, ${JSON.stringify(expr.operator)}, ${emitted})`
        : emitted;
    // Calls and primitive equality do not need grouping; operators do.
    switch (expr.operator) {
      case "+": {
        const literalKind = (node: Expression) => {
          if (node.kind === "StringLiteral" || node.kind === "TemplateLiteral")
            return "string";
          if (
            node.kind === "NumberLiteral" ||
            (node.kind === "UnaryExpression" && node.operator === "-")
          )
            return "number";
          if (node.kind === "BooleanLiteral") return "boolean";
          return undefined;
        };
        const a = literalKind(expr.left);
        const b = literalKind(expr.right);
        if (a && b && a !== b && (a === "string" || b === "string")) {
          throw new FunkScriptError(
            "Cannot mix a string and a non-string with '+'. Use string interpolation for text or parse the number first.",
            expr.span,
          );
        }
        const left = emitOperand(expr.left, "left", true);
        const right = emitOperand(expr.right, "right", true);
        if (this.options.guardAddition)
          return `__funkscriptAdd(${left}, ${right})`;
        if (this.options.markStringConversions) {
          const offset = expr.span.start.offset;
          return `__funkscriptStringOperand(${offset}, "+", ${left}) + __funkscriptStringOperand(${offset}, "+", ${right})`;
        }
        return `${left} + ${right}`;
      }
      case "and":
        return `${markBoolean(expr.left, emitOperand(expr.left, "left", true))} && ${markBoolean(expr.right, emitOperand(expr.right, "right", true))}`;
      case "or":
        return `${markBoolean(expr.left, emitOperand(expr.left, "left", true))} || ${markBoolean(expr.right, emitOperand(expr.right, "right", true))}`;
      case "@=":
        if (this.isPrimitive(expr.left) || this.isPrimitive(expr.right)) {
          throw new Error(
            `Reference identity operator '@=' cannot be used with primitive values; use '#=' or '#!' for value equality`,
          );
        }
        this.needsReferenceEquality = true;
        return `referenceEquals(${emitOperand(expr.left, "left", false)}, ${emitOperand(expr.right, "right", false)})`;
      case "@!":
        if (this.isPrimitive(expr.left) || this.isPrimitive(expr.right)) {
          throw new Error(
            `Reference identity operator '@!' cannot be used with primitive values; use '#=' or '#!' for value equality`,
          );
        }
        this.needsReferenceEquality = true;
        return `(!referenceEquals(${emitOperand(expr.left, "left", false)}, ${emitOperand(expr.right, "right", false)}))`;
      case "#=":
        if (this.isPrimitive(expr.left) || this.isPrimitive(expr.right)) {
          return `${emitOperand(expr.left, "left", true)} === ${emitOperand(expr.right, "right", true)}`;
        }
        this.effectImports.add("Equal");
        return `Equal.equals(${emitOperand(expr.left, "left", false)}, ${emitOperand(expr.right, "right", false)})`;
      case "#!":
        if (this.isPrimitive(expr.left) || this.isPrimitive(expr.right)) {
          return `${emitOperand(expr.left, "left", true)} !== ${emitOperand(expr.right, "right", true)}`;
        }
        this.effectImports.add("Equal");
        return `(!Equal.equals(${emitOperand(expr.left, "left", false)}, ${emitOperand(expr.right, "right", false)}))`;
      case "<":
      case "<=":
      case ">":
      case ">=": {
        const left = emitOperand(expr.left, "left", true);
        const right = emitOperand(expr.right, "right", true);
        if (!this.options.markNumericComparisonOperands) {
          return `${left} ${expr.operator} ${right}`;
        }
        const mark = (operand: string, offset: number) =>
          `__funkscriptNumericOperand(${offset}, ${JSON.stringify(expr.operator)}, ${operand})`;
        return `${mark(left, expr.left.span.start.offset)} ${expr.operator} ${mark(right, expr.right.span.start.offset)}`;
      }
      default: {
        const left = emitOperand(expr.left, "left", true);
        const right = emitOperand(expr.right, "right", true);
        return `${left} ${expr.operator} ${right}`;
      }
    }
  }

  private emitUnaryExpression(expr: UnaryExpression): string {
    let arg = this.emitExpression(expr.argument);
    if (
      expr.argument.kind === "BinaryExpression" ||
      (expr.operator === "-" && expr.argument.kind === "UnaryExpression")
    ) {
      arg = `(${arg})`;
    }
    return `${expr.operator === "not" ? "!" : "-"}${arg}`;
  }

  private emitInTryContext(arg: Expression): string {
    if (arg.kind === "FunctionExpression") {
      return this.withEmitContext({ pendingTryThunk: true }, () =>
        this.emitExpression(arg),
      );
    }
    return this.withEmitContext({ inTryContext: true }, () =>
      this.emitExpression(arg),
    );
  }

  private emitTryArgument(arg: Expression): string {
    if (arg.kind === "RecordExpression") {
      return this.withEmitContext({ pendingTryRecord: true }, () =>
        this.emitExpression(arg),
      );
    }
    return this.emitInTryContext(arg);
  }

  // Match lowering needs the contextual type before TypeScript sees the
  // layer. Key by the parameter node so nested callbacks keep their own scope.
  private trackServiceParameters(
    service: ServiceDeclaration,
    record: RecordExpression,
  ): void {
    for (const entry of record.entries) {
      if (
        entry.kind !== "FieldEntry" ||
        entry.value.kind !== "FunctionExpression"
      )
        continue;
      const member = service.members.find(
        (m) => m.name.name === entry.key.name,
      );
      if (!member) continue;
      entry.value.params.forEach((param, index) => {
        if (
          param.typeAnnotation ||
          param.isRest ||
          (param.name.kind !== "Identifier" &&
            param.name.kind !== "RecordPattern")
        )
          return;
        const expected = member.typeAnnotation.params[index];
        if (expected?.typeAnnotation && !expected.isRest)
          this.serviceParameterTypes.set(param, expected.typeAnnotation);
      });
    }
  }

  private emitRecordExpression(expr: RecordExpression): string {
    const isTryRecord = this.emitCtx.pendingTryRecord;
    return this.withEmitContext({ pendingTryRecord: false }, () => {
      const hasDotPaths = expr.entries.some((e) => e.kind === "DotPathEntry");
      if (hasDotPaths) {
        // Lower to Mutative create
        this.needsMutative = true;
        const baseSpread = expr.entries.find((e) => e.kind === "SpreadEntry");
        const base =
          baseSpread && "argument" in baseSpread
            ? this.emitExpression(baseSpread.argument)
            : "{}";
        const mutations = expr.entries
          .filter((e) => e.kind !== "SpreadEntry")
          .map((e) => {
            if (e.kind === "DotPathEntry") {
              return `  draft.${e.path.map((p) => p.name).join(".")} = ${this.emitExpression(e.value)};`;
            }
            if (e.kind === "FieldEntry") {
              const keyAccess = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(e.key.name)
                ? `.${e.key.name}`
                : `[${JSON.stringify(e.key.name)}]`;
              return `  draft${keyAccess} = ${this.emitExpression(e.value)};`;
            }
            return `  draft.${e.key.name} = ${e.key.name};`;
          })
          .join("\n");
        return `create(${base}, (draft) => {\n${mutations}\n})`;
      }

      const DISCRIMINANT_RECORD_KEYS = new Set([
        "_tag",
        "type",
        "kind",
        "status",
        "code",
        "tag",
        "ok",
        "state",
      ]);
      const entryTexts = expr.entries.map((e) => {
        if (e.kind === "SpreadEntry")
          return `...${this.emitExpression(e.argument)}`;
        if (e.kind === "FieldEntry" || e.kind === "ShorthandEntry") {
          const keyName = e.key.name;
          const valueExpr = e.kind === "FieldEntry" ? e.value : e.key;
          let val: string;
          if (isTryRecord && keyName === "try") {
            val = this.emitInTryContext(valueExpr);
          } else {
            val = this.emitExpression(valueExpr);
          }
          if (
            this.options.forwardNullProperties?.has(valueExpr.span.start.offset)
          ) {
            this.effectImports.add("Option");
            return `[${JSON.stringify(keyName)}]: Option.getOrNull(${val})`;
          }
          if (
            this.options.forwardOptionalProperties?.has(
              valueExpr.span.start.offset,
            )
          ) {
            this.needsOptionalProperty = true;
            return `...$funkscriptOptionalProperty(${JSON.stringify(keyName)}, ${val})`;
          }
          if (this.options.markCallArguments)
            val = `__funkscriptCallArgument(${valueExpr.span.start.offset}, ${val})`;
          if (
            (valueExpr.kind === "BooleanLiteral" ||
              ((valueExpr.kind === "StringLiteral" ||
                valueExpr.kind === "NumberLiteral") &&
                DISCRIMINANT_RECORD_KEYS.has(keyName))) &&
            !this.emitCtx.contextualRecord
          ) {
            val = `${val} as const`;
          }
          if (e.kind === "ShorthandEntry" && !this.options.markCallArguments) {
            return this.emitIdentifier(e.key);
          }
          const key = emitPropertyKey(keyName);
          return `${key === keyName ? this.emitIdentifier(e.key) : key}: ${val}`;
        }
        return "";
      });
      if (!entryTexts.some((entry) => entry.includes("\n"))) {
        return `{ ${entryTexts.join(", ")} }`;
      }
      const body = entryTexts
        .map((entry) => `  ${indentContinuation(entry, 2)}`)
        .join(",\n");
      return `{\n${body}\n}`;
    });
  }

  public emitNamedEffectFunction(
    expr: FunctionExpression,
    name: string,
  ): string {
    return this.emitFunctionExpression(expr, name);
  }

  private emitFunctionExpression(
    expr: FunctionExpression,
    traceName?: string,
  ): string {
    const isTryThunk = this.emitCtx.pendingTryThunk;
    const prevPrimitiveIdentifiers = new Set(this.primitiveIdentifiers);
    try {
      return this.withEmitContext(
        {
          pendingTryThunk: false,
          inTryContext: isTryThunk,
          inPipelineStage: false,
          currentPlaceholderParam: null,
          contextualRecord: false,
        },
        () => {
          for (const p of expr.params) {
            const isPrim = this.isPrimitiveType(p.typeAnnotation);
            for (const n of this.collectBindingNames(p.name)) {
              if (isPrim) {
                this.primitiveIdentifiers.add(n);
              } else {
                this.primitiveIdentifiers.delete(n);
              }
            }
          }
          const params = expr.params
            .map((p, index) => {
              const rest = p.isRest ? "..." : "";
              let name = this.emitBindingTarget(p.name);
              if (p.name.kind === "RecordPattern") {
                let recType: TypeNode | undefined = p.typeAnnotation;
                if (recType?.kind === "TypeReferenceNode") {
                  recType = this.getRecordTypeNode(recType.name.name);
                }
                const recFields =
                  recType?.kind === "RecordTypeNode"
                    ? extractRecordFields(recType, (name) =>
                        this.getRecordTypeNode(name),
                      )
                    : undefined;
                if (patternHasOptionalField(p.name, recFields)) {
                  name = `$funkscriptParam${index}`;
                }
              }
              let typeAnn = "";
              if (p.typeAnnotation) {
                const base = this.emitTypeNode(p.typeAnnotation);
                typeAnn = `: ${base}`;
              }
              const defaultValue = p.defaultValue
                ? ` = ${this.emitExpression(p.defaultValue)}`
                : "";
              return `${rest}${name}${typeAnn}${defaultValue}`;
            })
            .join(", ");
          const typeParams = this.emitTypeParameters(expr.typeParams, true);
          const retType = expr.returnType
            ? `: ${this.emitTypeNode(expr.returnType)}`
            : "";

          const records = new Map<
            string,
            Map<string, RecordFieldInfo> | undefined
          >();
          const recordDefaults: string[] = [];
          expr.params.forEach((param, paramIndex) => {
            if (param.name.kind === "RecordPattern") {
              let recType: TypeNode | undefined = param.typeAnnotation;
              if (recType?.kind === "TypeReferenceNode") {
                recType = this.getRecordTypeNode(recType.name.name) ?? recType;
              }
              const recFields =
                recType?.kind === "RecordTypeNode"
                  ? extractRecordFields(recType, (name) =>
                      this.getRecordTypeNode(name),
                    )
                  : undefined;
              if (patternHasOptionalField(param.name, recFields)) {
                recordDefaults.push(
                  ...emitUnpackedRecordPattern({
                    pat: param.name,
                    basePath: `$funkscriptParam${paramIndex}`,
                    fieldsMap: recFields,
                    emitBindingTarget: (target) =>
                      this.emitBindingTarget(target),
                    addEffectImport: (name) => this.effectImports.add(name),
                    indent: "  ",
                    onRecordBinding: (varName, fields) => {
                      records.set(varName, fields);
                    },
                  }),
                );
              }
              return;
            }
            if (param.name.kind !== "Identifier") return;
            const paramName = param.name.name;
            const declared = param.typeAnnotation;
            if (this.isHtmlPropsType(declared)) {
              records.set(paramName, undefined);
              return;
            }
            let recordType: TypeNode | undefined =
              declared?.kind === "TypeReferenceNode"
                ? this.getRecordTypeNode(declared.name.name)
                : declared;
            recordType ??= this.propsRecordType(declared);
            if (recordType?.kind !== "RecordTypeNode") {
              records.set(paramName, undefined);
              return;
            }
            const fields = recordType.fields;
            const nestedFields = (
              type: TypeNode,
            ): Map<string, RecordFieldInfo> | undefined => {
              if (type.kind !== "RecordTypeNode") {
                return undefined;
              }
              const result = new Map<string, RecordFieldInfo>();
              for (const field of type.fields) {
                const children = nestedFields(field.typeAnnotation);
                result.set(field.name.name, {
                  optional: Boolean(field.optional),
                  fields: children,
                });
              }
              return [...result.values()].some(
                (field) => field.optional || field.fields,
              )
                ? result
                : undefined;
            };
            if (
              !fields.some(
                (field) =>
                  field.optional ||
                  field.defaultValue ||
                  nestedFields(field.typeAnnotation),
              )
            ) {
              records.set(paramName, undefined);
              return;
            }
            const mapped = new Map<string, RecordFieldInfo>();
            fields.forEach((field) => {
              const binding = field.defaultValue
                ? `${paramName}$${field.name.name}`
                : undefined;
              if (field.defaultValue) {
                const currentParamNames = new Set(
                  this.collectBindingNames(expr.params[paramIndex].name),
                );
                const subsequentParamNames = new Set(
                  expr.params
                    .slice(paramIndex + 1)
                    .flatMap((p) => this.collectBindingNames(p.name)),
                );
                this.validateRecordDefault(
                  field.defaultValue,
                  currentParamNames,
                  subsequentParamNames,
                );
                this.needsWithDefault = true;
                recordDefaults.push(
                  `  const ${binding} = withDefault(${paramName}.${field.name.name}, ${this.emitExpression(field.defaultValue)});`,
                );
              }
              const children = nestedFields(field.typeAnnotation);
              mapped.set(field.name.name, {
                optional: Boolean(field.optional),
                defaultBinding: binding,
                fields: children,
              });
            });
            records.set(paramName, mapped);
          });
          if (expr.body.kind === "BlockStatement") {
            for (const stmt of expr.body.statements) {
              if (
                stmt.kind !== "BindingDeclaration" ||
                stmt.isMut ||
                stmt.isJs ||
                !("name" in stmt.id) ||
                records.has(stmt.id.name)
              )
                continue;
              if (stmt.init.kind === "Identifier") {
                const fields = records.get(stmt.init.name);
                if (
                  !fields ||
                  [...fields.values()].some((field) => field.defaultBinding)
                )
                  continue;
                records.set(stmt.id.name, fields);
              } else if (stmt.init.kind === "RecordExpression") {
                const fields = new Map<string, RecordFieldInfo>();
                let hasTracked = false;
                for (const prop of stmt.init.entries) {
                  if (prop.kind === "SpreadEntry") {
                    if (prop.argument.kind === "Identifier") {
                      const spreadFields = records.get(prop.argument.name);
                      if (spreadFields) {
                        for (const [key, info] of spreadFields) {
                          if (info.optional) hasTracked = true;
                          fields.set(key, {
                            optional: info.optional,
                            defaultBinding: undefined,
                            fields: info.fields,
                          });
                        }
                      }
                    }
                  } else if (
                    prop.kind === "FieldEntry" ||
                    prop.kind === "ShorthandEntry"
                  ) {
                    const keyName = prop.key.name;
                    if (keyName) {
                      fields.set(keyName, {
                        optional: false,
                        defaultBinding: undefined,
                        fields: undefined,
                      });
                    }
                  }
                }
                if (hasTracked) {
                  records.set(stmt.id.name, fields);
                }
              }
            }
          }
          const paramScopeEntries: [string, boolean][] = [];
          const varTypeEntries: [string, TypeNode | undefined][] = [];
          for (const p of expr.params) {
            if (p.name.kind === "RecordPattern") {
              let recType: TypeNode | undefined =
                p.typeAnnotation ?? this.serviceParameterTypes.get(p);
              if (recType?.kind === "TypeReferenceNode") {
                recType = this.getRecordTypeNode(recType.name.name) ?? recType;
              }
              const recFields =
                recType?.kind === "RecordTypeNode"
                  ? extractRecordFields(recType, (name) =>
                      this.getRecordTypeNode(name),
                    )
                  : undefined;
              if (
                this.isRecordType(recType) ||
                patternHasOptionalField(p.name, recFields)
              ) {
                const collectParamsFromPattern = (
                  pat: RecordPattern,
                  fieldsMap?: Map<string, RecordFieldInfo>,
                  typeNode?: TypeNode,
                  parentIsOpt = false,
                ) => {
                  for (const f of pat.fields) {
                    if (f.isRest) {
                      paramScopeEntries.push([f.key.name, parentIsOpt]);
                      varTypeEntries.push([f.key.name, undefined]);
                      continue;
                    }
                    const info = fieldsMap?.get(f.key.name);
                    const isOpt = parentIsOpt || info?.optional === true;
                    const matchingFieldType = this.fieldType(
                      typeNode,
                      f.key.name,
                    );
                    if (f.pattern?.kind === "RecordPattern") {
                      collectParamsFromPattern(
                        f.pattern,
                        info?.fields,
                        matchingFieldType,
                        isOpt,
                      );
                    } else if (f.pattern?.kind === "ArrayPattern") {
                      const elemType =
                        matchingFieldType?.kind === "ArrayTypeNode"
                          ? matchingFieldType.elementType
                          : undefined;
                      for (const el of f.pattern.elements) {
                        for (const n of this.collectBindingNames(el)) {
                          paramScopeEntries.push([n, isOpt]);
                          varTypeEntries.push([n, elemType]);
                        }
                      }
                    } else {
                      const varName =
                        f.pattern?.kind === "VariablePattern"
                          ? f.pattern.name.name
                          : f.key.name;
                      paramScopeEntries.push([varName, isOpt]);
                      varTypeEntries.push([varName, matchingFieldType]);
                    }
                  }
                };
                collectParamsFromPattern(p.name, recFields, recType);
                continue;
              }
            }
            for (const n of this.collectBindingNames(p.name)) {
              paramScopeEntries.push([n, false]);
              varTypeEntries.push([
                n,
                p.typeAnnotation ?? this.serviceParameterTypes.get(p),
              ]);
            }
          }
          this.parameterScopes.push(new Map(paramScopeEntries));
          this.variableTypeScopes.push(new Map(varTypeEntries));
          this.recordScopes.push(records);
          this.localBindingScopes.push(
            collectLocalBindings(
              expr.body.kind === "BlockStatement" ? expr.body.statements : [],
            ),
          );
          try {
            if (expr.isTailrec)
              return `${typeParams}(${params})${retType} => {\n${emitTailLoop(this, expr)}\n}`;
            if (
              traceName &&
              (expr.params.some((p) => p.defaultValue) ||
                recordDefaults.length > 0)
            ) {
              const body = this.emitFunctionBody(expr.body);
              const defaults = recordDefaults.length
                ? `${recordDefaults.join("\n")}\n`
                : "";
              return `${typeParams}(${params})${retType} => {\n${defaults}  return Effect.fn(${JSON.stringify(traceName)})(() => {\n  ${indentContinuation(body, 2)}\n  })();\n}`;
            }
            let result: string;
            if (expr.body.kind === "BlockStatement" || recordDefaults.length) {
              const body = this.emitFunctionBody(expr.body);
              result = `${typeParams}(${params})${retType} => {\n${[...recordDefaults, body].filter(Boolean).join("\n")}\n}`;
            } else {
              result = `${typeParams}(${params})${retType} => ${this.emitArrowExpression(expr.body)}`;
            }
            return traceName
              ? `Effect.fn(${JSON.stringify(traceName)})(${result})`
              : result;
          } finally {
            this.localBindingScopes.pop();
            this.recordScopes.pop();
            this.parameterScopes.pop();
            this.variableTypeScopes.pop();
          }
        },
      );
    } finally {
      this.primitiveIdentifiers = prevPrimitiveIdentifiers;
    }
  }

  public emitFunctionBody(body: FunctionBody): string {
    if (body.kind === "BlockStatement") {
      const stmts = body.statements
        .map((s) => indentContinuation(`  ${this.emitStatement(s)}`, 2))
        .join("\n");
      const isUnit =
        body.finalExpression &&
        (body.finalExpression.kind === "Identifier" ||
          body.finalExpression.kind === "UpperIdentifier") &&
        body.finalExpression.name === "Void";
      const ret = isUnit
        ? "  return;"
        : body.finalExpression
          ? `  return ${this.indentReturnedExpression(body.finalExpression)};`
          : "";
      if (stmts && ret) return `${stmts}\n${ret}`;
      if (stmts) return stmts;
      if (ret) return ret;
      return "";
    }
    const isUnit =
      (body.kind === "Identifier" || body.kind === "UpperIdentifier") &&
      body.name === "Void";
    if (isUnit) return "  return;";
    return `  return ${this.indentReturnedExpression(body)};`;
  }

  private indentReturnedExpression(expr: Expression): string {
    return indentContinuation(this.emitExpression(expr), 2);
  }

  public emitArrowExpression(expr: Expression): string {
    return emitArrowExpression(this, expr);
  }

  public emitIndexTarget(expr: IndexExpression): string {
    return emitIndexTarget(this, expr);
  }

  public emitStatement(stmt: Statement): string {
    return emitStatement(this, stmt);
  }

  public emitWhenStatement(stmt: WhenStatement, insideEffect = false): string {
    return emitWhenStatement(this, stmt, insideEffect);
  }

  private emitMatchExpression(
    expr: MatchExpression,
    pipelineScrutineeType?: TypeNode,
    pipelineSource?: Expression,
    pipelineScrutineeCompanion?: string,
  ): string {
    return new MatchEmitter({
      emitExpression: (expression) => this.emitExpression(expression),
      emitFunctionBody: (body) => this.emitFunctionBody(body),
      emitArrowExpression: (expression) => this.emitArrowExpression(expression),
      emitBindingTarget: (target) => this.emitBindingTarget(target),
      emitStringLiteral: (literal) => this.emitStringLiteral(literal),
      recordField: (expression) => this.recordField(expression),
      recordFields: (name) => this.recordFields(name),
      getRecordTypeNode: (name) => this.getRecordTypeNode(name),
      getVariantFields: (name) => this.variantFields.get(name),
      isTaggedUnionVariant: (type, variant) =>
        this.taggedUnionVariants.get(type)?.has(variant) ?? false,
      recordContracts: this.recordContracts,
      isOptionalParameter: (name) => this.isOptionalParameter(name),
      isOptionalValue: (expression) => this.isOptionalValue(expression),
      addEffectImport: (name) => this.addEffectImport(name),
      getTypeNodeForExpression: (expression) =>
        this.getTypeNodeForExpression(expression),
      emitTaggedMatch: (expression, arms, inputType, source) =>
        emitTaggedMatch(
          {
            taggedUnionVariants: this.taggedUnionVariants,
            taggedUnionParameters: this.taggedUnionParameters,
            localBindingScopes: this.localBindingScopes,
            importedTaggedUnionNames: this.importedTaggedUnionNames,
            getTypeNodeForExpression: (value) =>
              this.getTypeNodeForExpression(value),
            parameterScopes: this.parameterScopes,
            bindings: this.bindings,
            importedTaggedFactories: this.importedTaggedFactories,
            collectBindingNames: (target) => this.collectBindingNames(target),
            emitExpression: (value) => this.emitExpression(value),
            emitTypeParameters: (params, arrow) =>
              this.emitTypeParameters(params, arrow),
          },
          expression,
          arms,
          inputType,
          source,
        ),
      requireTsPattern: () => {
        this.needsTsPattern = true;
      },
      enterOptionalPayload: (name, fields, _arm, payloadType) => {
        this.recordScopes.push(new Map([[name, fields]]));
        this.parameterScopes.push(new Map([[name, false]]));
        this.variableTypeScopes.push(new Map([[name, payloadType]]));
      },
      leaveOptionalPayload: () => {
        this.variableTypeScopes.pop();
        this.parameterScopes.pop();
        this.recordScopes.pop();
      },
      enterOptionalRecordPattern: (pattern, fields, _arm, payloadType) => {
        const recordScope = new Map<string, Map<string, RecordFieldInfo>>();
        const paramScope = new Map<string, boolean>();
        const varTypeScope = new Map<string, TypeNode | undefined>();

        let typeFields: RecordTypeField[] | undefined;
        if (payloadType?.kind === "RecordTypeNode") {
          typeFields = payloadType.fields;
        } else if (payloadType?.kind === "TypeReferenceNode") {
          const contract =
            this.getRecordTypeNode(payloadType.name.name) ??
            this.recordContracts.get(payloadType.name.name);
          if (contract?.kind === "RecordTypeNode") {
            typeFields = contract.fields;
          }
        }

        const registerRecordPatternFields = (
          pat: RecordPattern,
          fieldsMap?: Map<string, RecordFieldInfo>,
          recordTypeFields?: RecordTypeField[],
        ) => {
          for (const f of pat.fields) {
            if (f.isRest) {
              paramScope.set(f.key.name, false);
              continue;
            }
            if (f.pattern?.kind === "WildcardPattern") continue;
            const info = fieldsMap?.get(f.key.name);
            const isOpt = info?.optional === true;
            const fieldTypeNode = recordTypeFields?.find(
              (tf) => tf.name.name === f.key.name,
            )?.typeAnnotation;

            if (f.pattern?.kind === "RecordPattern") {
              let subTypeFields: RecordTypeField[] | undefined;
              if (fieldTypeNode?.kind === "RecordTypeNode") {
                subTypeFields = fieldTypeNode.fields;
              } else if (fieldTypeNode?.kind === "TypeReferenceNode") {
                const contract =
                  this.getRecordTypeNode(fieldTypeNode.name.name) ??
                  this.recordContracts.get(fieldTypeNode.name.name);
                if (contract?.kind === "RecordTypeNode") {
                  subTypeFields = contract.fields;
                }
              }
              registerRecordPatternFields(
                f.pattern,
                info?.fields,
                subTypeFields,
              );
            } else {
              const varName =
                f.pattern?.kind === "VariablePattern"
                  ? f.pattern.name.name
                  : f.key.name;
              paramScope.set(varName, isOpt);
              if (info?.fields) {
                recordScope.set(varName, info.fields);
              }
              if (fieldTypeNode) {
                if (isOpt) {
                  varTypeScope.set(varName, {
                    kind: "TypeReferenceNode",
                    name: { kind: "Identifier", name: "Option", span: f.span },
                    typeArgs: [fieldTypeNode],
                    span: f.span,
                  });
                } else {
                  varTypeScope.set(varName, fieldTypeNode);
                }
              }
            }
          }
        };

        registerRecordPatternFields(pattern, fields, typeFields);

        this.recordScopes.push(recordScope);
        this.parameterScopes.push(paramScope);
        this.variableTypeScopes.push(varTypeScope);
      },
      leaveOptionalRecordPattern: () => {
        this.variableTypeScopes.pop();
        this.parameterScopes.pop();
        this.recordScopes.pop();
      },
    }).emitMatchExpression(
      expr,
      pipelineScrutineeType,
      pipelineSource,
      pipelineScrutineeCompanion,
    );
  }

  public emitEffectBlockExpression(expr: EffectBlockExpression): string {
    this.localBindingScopes.push(collectLocalBindings(expr.body));
    this.variableTypeScopes.push(new Map());
    this.recordScopes.push(new Map());
    this.parameterScopes.push(new Map());
    try {
      return emitEffectBlockExpression(this, expr);
    } finally {
      this.parameterScopes.pop();
      this.recordScopes.pop();
      this.variableTypeScopes.pop();
      this.localBindingScopes.pop();
    }
  }

  public emitParBlockExpression(expr: ParBlockExpression): string {
    return emitParBlockExpression(this, expr);
  }

  public emitEffectCall(effectExpr: Expression): string {
    return emitEffectCall(this, effectExpr);
  }

  // --- Types ---

  public emitTypeParameters(
    typeParams: TypeParameter[] | undefined,
    forArrowExpression = false,
  ): string {
    return emitTypeParameters(this, typeParams, forArrowExpression);
  }

  public emitTypeNode(node: TypeNode): string {
    return emitTypeNode(this, node);
  }

  // --- JSX ---

  public emitJsxElement(el: JSXElement): string {
    return emitJsxElement(this, el);
  }

  public emitJsxSelfClosingElement(el: JSXSelfClosingElement): string {
    return emitJsxSelfClosingElement(this, el);
  }

  public emitJsxTagName(name: JSXTagName): string {
    return emitJsxTagName(name);
  }

  public emitJsxAttribute(attr: JSXAttribute): string {
    return emitJsxAttribute(this, attr);
  }

  public emitJsxExpressionContainer(container: JSXExpressionContainer): string {
    return emitJsxExpressionContainer(this, container);
  }

  public emitJsxText(text: JSXText): string {
    return emitJsxText(text);
  }

  public emitJsxChild(child: JSXChild): string {
    return emitJsxChild(this, child);
  }
}
