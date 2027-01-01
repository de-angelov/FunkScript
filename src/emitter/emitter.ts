import { localBindings } from "../ast/local-bindings.js";
import type { EmitContext, ExpressionTools } from "./context.js";
import {
  emitExpressionNode,
  emitStringLiteral as emitStringLiteralNode,
} from "./expressions.js";
import { emitFunctionExpression } from "./functions.js";
import {
  checkedProgramToEmitterOptions,
  EMPTY_PROGRAM_FACTS,
  programContainsJsx,
  type EmitCheckedOptions,
  type EmitterOptions,
} from "./emitter-options.js";
import {
  requireEffectCode,
  requireGeneratedImportCode,
  requireOptionCode,
  requireQualifiedToolkitCode,
  resolveServiceLayerName,
  visibleImportCode,
} from "./import-helpers.js";
import {
  getTypeNodeForExpression,
  getTypeNodeForIdentifier,
  isOptionalValue,
  isPrimitiveExpr,
  isRecordTypeNode,
  isTargetNativeCategory,
  lookupRecordField,
  lookupRecordFields,
  resolveFieldType,
  trackBindingType,
  trackEffectBinding,
} from "./type-tracking.js";
import { emitMatchWithContext } from "./match-context.js";
import {
  checkRepeatedDecode,
  emitCodecCall,
  emitMemberProperty,
  emitPropertyAccess,
} from "./codec-property.js";
import {
  isEffectModuleBinding,
  isImportedBinding,
  isImportedNamespace,
  isUserBinding,
} from "./scope-queries.js";
import {
  emitBindingTargetCode,
  emitDbgCode,
  emitFunctionBodyCode,
  emitRecordExpressionWithHost,
  trackServiceParametersCode,
} from "./emitter-helpers.js";
import type {
  CheckedProgram,
  GeneratedCode,
  ImmutableProgramFacts,
} from "../semantic/checked-program.js";
import type { BindingTable, BoundSymbol } from "../semantic/binder.js";
import {
  temporaryNames,
  collectLocalBindings,
  sourceNames,
} from "./local-bindings.js";
import {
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
  type Program,
  type RecordExpression,
  type SchemaDeclaration,
  type ServiceDeclaration,
  type Statement,
  type StringLiteral,
  type TopLevelDeclaration,
  type TypeNode,
  type TypeParameter,
  type UpperIdentifier,
  type WhenStatement,
} from "../ast/types.js";
import {
  collectBindingNames,
  emitBindingDeclaration,
  emitErrorDeclaration,
  emitServiceDeclaration,
  emitTopLevelDeclaration,
  isPrimitiveType,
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
import { type RecordFieldInfo } from "./match.js";

export { EFFECT_MODULE_NAMES } from "./catalogs.js";
export type { EmitCheckedOptions, EmitterOptions } from "./emitter-options.js";
export { checkedProgramToEmitterOptions } from "./emitter-options.js";
import { emitHeaderImports } from "./header-imports.js";
import { emitSchemaDeclaration, emitSchemaTypeField } from "./schemas.js";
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
import { emitTypeNode, emitTypeParameters } from "./types.js";
export {
  COMPARISON_METHOD_MAP,
  ES_TOOLKIT_DATA_LAST_CALLS,
  ES_TOOLKIT_MATH_COLLECTION,
  ES_TOOLKIT_MATH_DATA_LAST,
  ES_TOOLKIT_METHODS,
  ES_TOOLKIT_STRING_METHODS,
  ES_TOOLKIT_TIMING_DATA_LAST,
  PipelineResolutionError,
} from "../semantic/pipeline-resolution.js";

export type { StageResolution } from "../semantic/pipeline-resolution.js";

export { isEffectModule } from "./catalogs.js";

export class Emitter {
  public readonly facts: ImmutableProgramFacts;
  public effectImports = new Set<string>();
  public parameterScopes: Array<Map<string, boolean>> = [];
  public variableTypeScopes: Array<Map<string, TypeNode | undefined>> = [];
  public localBindingScopes: Array<
    Map<string, { init: Expression; isMut: boolean }>
  > = [];
  public recordScopes: Array<
    Map<string, Map<string, RecordFieldInfo> | undefined>
  > = [];
  public userEffectBindings: ImmutableProgramFacts["userEffectBindings"];
  public effectModuleBindings: ImmutableProgramFacts["effectModuleBindings"];

  public readonly bindingTable?: BindingTable | undefined;
  public readonly adapterSchemaNames: ImmutableProgramFacts["adapterSchemaNames"];
  public needsCallableSchema = false;
  public userImportBindings: ImmutableProgramFacts["userImportBindings"];
  public esToolkitImports = new Set<string>();
  private needsTsPattern = false;
  private mutativeName?: string;
  private mutativeCastDraftName?: string;
  private debugConsole?: string;
  private pipeName?: string;
  private needsReferenceEquality = false;
  private jsInteropName?: string;
  public readonly jsInteropOffsets: number[] = [];
  private needsFromNullishOrElse = false;
  private needsFromNullishOr = false;
  private needsOptionTry = false;
  private needsWithDefault = false;
  private needsOptionalProperty = false;
  public primitiveIdentifiers = new Set<string>();
  private readonly activePlaceholders = new Set<string>();
  public bindings: ImmutableProgramFacts["bindings"];

  public emitCtx: EmitContext = {
    inPipelineStage: false,
    currentPlaceholderParam: null,
    inTryContext: false,
    pendingTryThunk: false,
    pendingTryRecord: false,
  };

  public withEmitContext<T>(patch: Partial<EmitContext>, fn: () => T): T {
    const prev = this.emitCtx;
    this.emitCtx = { ...prev, ...patch };
    try {
      return fn();
    } finally {
      this.emitCtx = prev;
    }
  }
  public activeDraftParams = new Set<string>();

  public declaredTypeNames: ImmutableProgramFacts["declaredTypeNames"];

  public errorCodecs: ImmutableProgramFacts["errorCodecs"];
  public runtimeSchemaNames: ImmutableProgramFacts["runtimeSchemaNames"];
  public declaredErrorUnions: ImmutableProgramFacts["declaredErrorUnions"];
  public genericDataSchemas: ImmutableProgramFacts["genericDataSchemas"];
  public genericSchemaDeclarations: ImmutableProgramFacts["genericSchemaDeclarations"];
  public get activeSchemaParameters(): ReadonlySet<string> | undefined {
    return this.emitCtx.activeSchemaParameters;
  }

  public withSchemaParameters<T>(names: ReadonlySet<string>, fn: () => T): T {
    return this.withEmitContext({ activeSchemaParameters: names }, fn);
  }

  public readonly unsafeSchemaBinding: ImmutableProgramFacts["unsafeSchemaBinding"];
  public recordContracts: ImmutableProgramFacts["recordContracts"];

  public needsCheckedRecordDecoder = false;
  public checkedCallbackKinds = new Set<
    "sync" | "void" | "promise" | "effect"
  >();
  public checkedDecoderSkips = new Map<
    string,
    import("../semantic/record-contracts.js").CheckedDecoderSkip
  >();
  public identityRecordSchemas: ImmutableProgramFacts["identityRecordSchemas"];
  /** Local record-schema fields, used to lower defaulted component props. */

  private jsxSyntaxCache: boolean | undefined;

  public readonly serviceParameterTypes = new WeakMap<Parameter, TypeNode>();
  private serviceLayerNameCache: string | undefined;
  public checkedTaggedSchemas: ImmutableProgramFacts["checkedTaggedSchemas"];
  public taggedUnionNames: ImmutableProgramFacts["taggedUnionNames"];
  public taggedUnionSchemas: ImmutableProgramFacts["taggedUnionSchemas"];
  public recursiveTaggedUnions: ImmutableProgramFacts["recursiveTaggedUnions"];
  public variantFields: ImmutableProgramFacts["variantFields"];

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
    const fields = this.facts.schemaRecordFields.get(inner.name.name);
    if (!fields?.some((field) => field.defaultValue)) return undefined;
    return {
      kind: "RecordTypeNode",
      fields: fields.map((field) => ({
        kind: "RecordTypeField",
        name: field.name,
        typeAnnotation: field.typeAnnotation,
        ...(field.defaultValue !== undefined
          ? { defaultValue: field.defaultValue }
          : {}),
        span: field.span,
      })),
      span: inner.span,
    };
  }

  public addEffectImport(name: string): void {
    this.effectImports.add(name);
  }

  private importLocals?: ReturnType<typeof localBindings>;
  public get sourceProgram(): Program | undefined {
    return this.contextProgram ?? this.program;
  }

  public markNeedsTsPattern(): void {
    this.needsTsPattern = true;
  }

  public markNeedsFromNullishOr(): void {
    this.needsFromNullishOr = true;
  }

  public markDebugConsole(logger: string): void {
    this.debugConsole = logger;
  }

  public isLocalAt(name: string, offset: number): boolean {
    if (!this.program) return false;
    this.importLocals ??= localBindings(this.contextProgram ?? this.program);
    return Boolean(this.importLocals(name, offset));
  }

  public requirePipe(expr: Expression): string {
    const imported =
      visibleImportCode(this, "effect", "pipe", expr) ??
      visibleImportCode(this, "effect/Function", "pipe", expr);
    if (imported) return imported;
    return (this.pipeName ??= requireGeneratedImportCode(
      this.effectImports,
      "pipe",
      this.freshName("pipe"),
    ));
  }

  // A generated reference must resolve to the same value inside nested scopes
  // and when emitting individual declarations for source maps.
  public freshName(name: string): string {
    return temporaryNames(
      name,
      sourceNames(this.contextProgram ?? this.program),
      { active: this.activePlaceholders },
    )();
  }

  public resolveSymbol(node: {
    span: { start: { offset: number } };
  }): BoundSymbol | undefined {
    return this.bindingTable?.resolveAt(node.span.start.offset);
  }

  public isUserBindingNode(node: {
    name: string;
    span: { start: { offset: number } };
  }): boolean {
    if (this.bindingTable) {
      return this.bindingTable.isUserBindingAt(node.span.start.offset);
    }
    return this.isUserBinding(node.name, node.span.start.offset);
  }

  public generatedReference(name: string, siteOffset?: number): string {
    if (this.bindingTable && siteOffset !== undefined) {
      return this.isUserBinding(name, siteOffset) ? this.freshName(name) : name;
    }
    return this.isUserBinding(name, siteOffset) ||
      this.facts.typeImportBindings.has(name)
      ? this.freshName(name)
      : name;
  }

  public requireEffect(siteOffset?: number): string {
    return requireEffectCode(this, siteOffset);
  }

  public requireOption(siteOffset?: number): string {
    return requireOptionCode(this, siteOffset);
  }

  public requireQualifiedToolkit(name: string, siteOffset?: number): string {
    return requireQualifiedToolkitCode(this, name, siteOffset);
  }

  public requireMutative(): string {
    return (this.mutativeName ??= this.freshName("create"));
  }

  public requireMutativeCastDraft(): string {
    return (this.mutativeCastDraftName ??= this.freshName("castDraft"));
  }

  public requireWithDefault(): void {
    this.needsWithDefault = true;
  }

  public requireOptionalProperty(): void {
    this.needsOptionalProperty = true;
  }

  /** Use `Layer` unless a user binding or import already owns that name. */
  public serviceLayerName(): string {
    return (this.serviceLayerNameCache ??= resolveServiceLayerName(this));
  }

  private readonly expressionTools: ExpressionTools = {
    state: () => this.emitCtx,
    effectImports: this.effectImports,
    esToolkitImports: this.esToolkitImports,
    serviceParameterTypes: this.serviceParameterTypes,
    localBindingScopes: this.localBindingScopes,
    requireOptionTry: () => {
      this.needsOptionTry = true;
    },
    requireReferenceEquality: () => {
      this.needsReferenceEquality = true;
    },
    withEmitContext: this.withEmitContext.bind(this),
    emitCodecCall: this.emitCodecCall.bind(this),
    emitDbg: this.emitDbg.bind(this),
    emitFromNullish: this.emitFromNullish.bind(this),
    checkRepeatedDecode: this.checkRepeatedDecode.bind(this),
    emitTryArgument: this.emitTryArgument.bind(this),
    isTargetNativeCategory: this.isTargetNativeCategory.bind(this),
    withPlaceholderParam: this.withPlaceholderParam.bind(this),
    emitMatchExpression: this.emitMatchExpression.bind(this),
    fieldType: this.fieldType.bind(this),
    isRecordType: this.isRecordType.bind(this),
    propsRecordType: this.propsRecordType.bind(this),
  };

  constructor(
    private program?: Program,
    private readonly contextProgram?: Program,
    public options: EmitterOptions = {},
  ) {
    this.modularEffectImports = options.modularEffectImports ?? false;
    this.preserveFunImports = options.preserveFunImports ?? false;
    this.bindingTable = options.bindingTable;
    this.facts = options.facts ?? EMPTY_PROGRAM_FACTS;
    this.adapterSchemaNames = this.facts.adapterSchemaNames;
    this.bindings = this.facts.bindings;
    this.checkedTaggedSchemas = this.facts.checkedTaggedSchemas;
    this.declaredErrorUnions = this.facts.declaredErrorUnions;
    this.declaredTypeNames = this.facts.declaredTypeNames;
    this.effectModuleBindings = this.facts.effectModuleBindings;
    this.errorCodecs = this.facts.errorCodecs;
    this.genericDataSchemas = this.facts.genericDataSchemas;
    this.genericSchemaDeclarations = this.facts.genericSchemaDeclarations;
    this.identityRecordSchemas = this.facts.identityRecordSchemas;
    this.recordContracts = this.facts.recordContracts;
    this.recursiveTaggedUnions = this.facts.recursiveTaggedUnions;
    this.runtimeSchemaNames = this.facts.runtimeSchemaNames;
    this.taggedUnionNames = this.facts.taggedUnionNames;
    this.taggedUnionSchemas = this.facts.taggedUnionSchemas;
    this.unsafeSchemaBinding = this.facts.unsafeSchemaBinding;
    this.userEffectBindings = this.facts.userEffectBindings;
    this.userImportBindings = this.facts.userImportBindings;
    this.variantFields = this.facts.variantFields;
  }

  public emit(): string {
    const bodyParts =
      this.program?.body.map((decl) => this.emitTopLevelDeclaration(decl)) ??
      [];
    this.declarationOutputsList = bodyParts;

    const header = emitHeaderImports({
      program: this.program,
      bodyParts,
      modularEffectImports: this.modularEffectImports,
      effectImports: this.effectImports,
      esToolkitImports: this.esToolkitImports,
      userImportBindings: this.userImportBindings,
      userEffectBindings: this.userEffectBindings,
      userEsToolkitBindings: this.facts.userEsToolkitBindings,
      needsCheckedRecordDecoder: this.needsCheckedRecordDecoder,
      checkedCallbackKinds: this.checkedCallbackKinds,
      needsTsPattern: this.needsTsPattern,
      mutativeName: this.mutativeName,
      mutativeCastDraftName: this.mutativeCastDraftName,
      jsInteropName: this.jsInteropName,
      needsFromNullishOrElse: this.needsFromNullishOrElse,
      needsFromNullishOr: this.needsFromNullishOr,
      needsOptionTry: this.needsOptionTry,
      needsWithDefault: this.needsWithDefault,
      needsCallableSchema: this.needsCallableSchema,
      debugConsole: this.debugConsole,
      needsOptionalProperty: this.needsOptionalProperty,
      needsReferenceEquality: this.needsReferenceEquality,
      emitIdentifier: (id) => this.emitIdentifier(id),
    });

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
    return isPrimitiveExpr(this, expr);
  }

  public recordFields(name: string): Map<string, RecordFieldInfo> | undefined {
    return lookupRecordFields(this, name);
  }

  public recordField(expr: Expression): RecordFieldInfo | undefined {
    return lookupRecordField(this, expr);
  }

  public getTypeNodeForIdentifier(name: string): TypeNode | undefined {
    return getTypeNodeForIdentifier(this, name);
  }

  public getTypeNodeForExpression(expr: Expression): TypeNode | undefined {
    return getTypeNodeForExpression(this, expr);
  }

  private fieldType(
    object: TypeNode | undefined,
    key: string,
  ): TypeNode | undefined {
    return resolveFieldType(this, object, key);
  }

  private isRecordType(type: TypeNode | undefined): boolean {
    return isRecordTypeNode(this, type);
  }

  // Retain only facts used for raw nullish matches and their record paths.
  // An unknown binding must still shadow any outer binding with the same name.
  public trackBindingType(
    target: BindingTarget | Pattern,
    type: TypeNode | undefined,
    explicit = false,
  ): void {
    trackBindingType(this, target, type, explicit);
  }

  public trackEffectBinding(target: BindingTarget, effect: Expression): void {
    trackEffectBinding(this, target, effect);
  }

  private isTargetNativeCategory(
    expr: Expression,
    category: string,
    prop: string,
    visitedBindings: Set<string> = new Set(),
  ): boolean {
    return isTargetNativeCategory(this, expr, category, prop, visitedBindings);
  }

  public isOptionalValue(expr: Expression): boolean {
    return isOptionalValue(this, expr);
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

  public emitIdentifier(identifier: Identifier | UpperIdentifier): string {
    return (
      this.options.markIdentifier?.(
        identifier.name,
        identifier.span.start.offset,
      ) ?? identifier.name
    );
  }

  public emitBindingTarget(target: BindingTarget | Pattern): string {
    return emitBindingTargetCode((id) => this.emitIdentifier(id), target);
  }

  public collectBindingNames(target: BindingTarget | Pattern): string[] {
    return collectBindingNames(target);
  }

  // --- Expressions ---

  public emitExpression(expr: Expression): string {
    return emitExpressionNode(this, this.expressionTools, expr);
  }

  private declarationOutputsList: string[] = [];

  public get declarationOutputs(): readonly string[] {
    return this.declarationOutputsList;
  }

  public get generatedJsInteropName(): string | undefined {
    return this.jsInteropName;
  }

  public emitJsExpression(expr: JsExpression): string {
    const adapter = (this.jsInteropName ??= this.freshName("__funkscriptJs"));
    this.jsInteropOffsets.push(expr.span.start.offset);
    const flag =
      this.options.jsInteropNullability?.get(expr.span.start.offset) ?? "false";
    const inner = this.emitInTryContext(expr.expression);
    if (
      expr.expression.kind === "FunctionExpression" &&
      expr.expression.params.length === 0
    ) {
      return `${adapter}(${inner}, ${flag})`;
    }
    const wrapped =
      expr.expression.kind === "RecordExpression" ? `(${inner})` : inner;
    return `${adapter}(() => ${wrapped}, ${flag})`;
  }

  public emitPropertyAccess(expr: MemberExpression | IndexExpression): string {
    return emitPropertyAccess(this, expr);
  }

  public emitMemberProperty(expr: MemberExpression): string {
    return emitMemberProperty(this, expr);
  }

  public emitMutativeRecipe(expr: MutBlockExpression): string {
    return emitMutativeRecipe(this, expr);
  }

  public emitStringLiteral(lit: StringLiteral): string {
    return emitStringLiteralNode(this, lit);
  }

  public emitDbg(
    args?: Expression[],
    isPipeline = false,
    siteOffset?: number,
  ): string {
    return emitDbgCode(this, args, isPipeline, siteOffset);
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
    const placeholderParam = this.freshName("__p");
    this.activePlaceholders.add(placeholderParam);
    try {
      return this.withEmitContext(
        { currentPlaceholderParam: placeholderParam },
        () => fn(placeholderParam),
      );
    } finally {
      this.activePlaceholders.delete(placeholderParam);
    }
  }

  private emitCodecCall(
    expr: CallExpression,
    piped: boolean,
  ): string | undefined {
    return emitCodecCall(this, expr, piped);
  }

  private checkRepeatedDecode(input: Expression, stage: Expression): void {
    checkRepeatedDecode(this, input, stage);
  }

  public isUserBinding(name: string, siteOffset?: number): boolean {
    return isUserBinding(this, name, siteOffset);
  }

  public isImportedNamespace(name: string, siteOffset?: number): boolean {
    return isImportedNamespace(this, name, siteOffset);
  }

  public isImportedBinding(name: string, siteOffset?: number): boolean {
    return isImportedBinding(this, name, siteOffset);
  }

  public get markEffectScopes(): boolean | undefined {
    return this.options.markEffectScopes;
  }
  public get elidedEffectScopeOffsets(): ReadonlySet<number> | undefined {
    return this.options.elidedEffectScopeOffsets;
  }
  public get disableEffectScopeElision(): boolean | undefined {
    return this.options.disableEffectScopeElision;
  }
  public get optimize(): boolean | undefined {
    return this.options.optimize;
  }

  public isEffectModuleBinding(name: string, siteOffset?: number): boolean {
    return isEffectModuleBinding(this, name, siteOffset);
  }

  public emitInTryContext(arg: Expression): string {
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

  public trackServiceParameters(
    service: ServiceDeclaration,
    record: RecordExpression,
  ): void {
    trackServiceParametersCode(this.serviceParameterTypes, service, record);
  }

  public emitRecordExpression(expr: RecordExpression): string {
    return emitRecordExpressionWithHost(this, expr);
  }

  public emitNamedEffectFunction(
    expr: FunctionExpression,
    name: string,
  ): string {
    return emitFunctionExpression(this, this.expressionTools, expr, name);
  }

  public emitFunctionBody(
    body: FunctionBody,
    preserveReturnLiterals = false,
  ): string {
    return emitFunctionBodyCode(this, body, preserveReturnLiterals);
  }

  public emitArrowExpression(expr: Expression): string {
    return emitArrowExpression(this, expr);
  }

  public emitIndexTarget(expr: IndexExpression): string {
    return emitIndexTarget(this, expr);
  }

  public emitStatement(
    stmt: Statement,
    preserveReturnLiterals = false,
  ): string {
    return emitStatement(this, stmt, preserveReturnLiterals);
  }

  public emitWhenStatement(
    stmt: WhenStatement,
    insideEffect = false,
    preserveReturnLiterals = false,
  ): string {
    return emitWhenStatement(this, stmt, insideEffect, preserveReturnLiterals);
  }

  public emitMatchExpression(
    expr: MatchExpression,
    pipelineScrutineeType?: TypeNode,
    pipelineSource?: Expression,
    pipelineScrutineeCompanion?: string,
  ): string {
    return emitMatchWithContext(
      this,
      expr,
      pipelineScrutineeType,
      pipelineSource,
      pipelineScrutineeCompanion,
    );
  }

  public emitEffectBlockExpression(expr: EffectBlockExpression): string {
    return this.withEffectScope(expr, () =>
      emitEffectBlockExpression(this, expr),
    );
  }

  public emitParBlockExpression(expr: ParBlockExpression): string {
    return this.withEffectScope(expr, () => emitParBlockExpression(this, expr));
  }

  private withEffectScope(
    expr: EffectBlockExpression | ParBlockExpression,
    emit: () => string,
  ): string {
    this.localBindingScopes.push(collectLocalBindings(expr.body));
    this.variableTypeScopes.push(new Map());
    this.recordScopes.push(new Map());
    this.parameterScopes.push(new Map());
    try {
      return emit();
    } finally {
      this.parameterScopes.pop();
      this.recordScopes.pop();
      this.variableTypeScopes.pop();
      this.localBindingScopes.pop();
    }
  }

  public emitEffectCall(effectExpr: Expression): string {
    return emitEffectCall(this, effectExpr);
  }

  // --- Types ---

  public emitTypeParameters(
    typeParams: ReadonlyArray<TypeParameter> | undefined,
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

/** Emit TypeScript/TSX purely from a validated CheckedProgram contract. */
export function emit(
  checked: CheckedProgram,
  options?: EmitCheckedOptions,
): GeneratedCode {
  const emitter = new Emitter(
    checked.program,
    undefined,
    checkedProgramToEmitterOptions(checked, options),
  );
  return {
    typescript: emitter.emit(),
    targetExtension: checked.filename.endsWith(".funx") ? ".tsx" : ".ts",
    generatedJsInteropName: emitter.generatedJsInteropName,
    checkedDecoderSkips: emitter.checkedDecoderSkips,
    declarationOutputs: emitter.declarationOutputs,
  };
}
