import { localBindings } from "../ast/local-bindings.js";
import { EFFECT_BUILTIN_MODULES } from "../effect-modules.js";
import type { EmitContext, ExpressionTools } from "./context.js";
import { emitFunctionExpression } from "./functions.js";
import { emitCallExpression } from "./calls.js";
import { emitPipelineExpression } from "./pipelines.js";
import { emitBinaryExpression, emitUnaryExpression } from "./operators.js";
import {
  ProgramFacts,
  type AnalysisOptions,
} from "../semantic/program-facts.js";
import type {
  CheckedProgram,
  GeneratedCode,
  ImmutableProgramFacts,
  JsInteropNullabilityFlag,
} from "../semantic/checked-program.js";
import type { BindingTable, BoundSymbol } from "../semantic/binder.js";
import { resolveSchemaUnions } from "../semantic/runtime-unions.js";
import { codecMethods } from "../semantic/pipeline-catalog.js";
import { isEmitterSchemaNameShadowed } from "../semantic/schema-type-names.js";
import type { NativeCategory } from "../semantic/native-categories.js";
import { emitTaggedMatch } from "./tagged-match.js";
import {
  temporaryNames,
  collectLocalBindings,
  sourceNames,
} from "./local-bindings.js";
import { walkAst } from "../ast/walk.js";
import { indentContinuation } from "./indent.js";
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
  type RecordPattern,
  type RecordTypeField,
  type SchemaDeclaration,
  type ServiceDeclaration,
  type Statement,
  type StringLiteral,
  type TaggedTemplateExpression,
  type TemplateLiteral,
  type TopLevelDeclaration,
  type TypeNode,
  type TypeParameter,
  type UpperIdentifier,
  type WhenStatement,
} from "../ast/types.js";
import { FunkScriptError, StaticSchemaError } from "../errors.js";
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
import { MatchEmitter, type RecordFieldInfo } from "./match.js";
import { NATIVE_CONSTRUCTOR_NAMES } from "./catalogs.js";

export { EFFECT_MODULE_NAMES } from "./catalogs.js";
import {
  COMPANION_IMPORT_SOURCE,
  type PipelineCompanionModule,
} from "../semantic/pipeline-catalog.js";
import { type StageResolution } from "../semantic/pipeline-resolution.js";
import { emitRuntimeHelpers, runtimeHelperImports } from "./runtime-helpers.js";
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
import { emitPropertyKey, emitTypeNode, emitTypeParameters } from "./types.js";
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

export interface EmitterOptions extends AnalysisOptions {
  /** TypeScript-directed companion facts keyed by the pipeline source offset. */
  pipelineCompanions?: ReadonlyMap<number, PipelineCompanionModule>;
  /** Inferred input companion for each pipeline stage offset. */
  pipelineStageInputCompanions?: ReadonlyMap<number, string>;
  /** Stage resolutions keyed by pipeline stage offset. */
  stageResolutions?: ReadonlyMap<number, StageResolution>;
  /** Direct call resolutions keyed by call expression offset. */
  directCallResolutions?: ReadonlyMap<number, StageResolution>;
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
  jsInteropNullability?: ReadonlyMap<number, JsInteropNullabilityFlag>;
  /** Pre-resolved Effect schema expressions for imported data types keyed by schema name. */
  importedSchemas?: ReadonlyMap<string, string>;
  /** Direct imported FunkScript functions with verified optional-record parameters. */
  importedRecordFunctions?: ReadonlyMap<string, ReadonlySet<number>>;
  importedDataSchemas?: ReadonlySet<string>;
  /** Native JS receiver categories probed before lowering for unannotated names. */
  nativeCategories?: ReadonlyMap<string, ReadonlySet<NativeCategory>>;
  /** Pre-computed immutable semantic facts supplied by CheckedProgram. */
  facts?: ImmutableProgramFacts;
  /** Authoritative lexical binding & symbol table supplied by CheckedProgram. */
  bindingTable?: BindingTable;
  modularEffectImports?: boolean;
  preserveFunImports?: boolean;
}

export { isEffectModule } from "./catalogs.js";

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
  private readonly facts: ImmutableProgramFacts;
  private effectImports = new Set<string>();
  public parameterScopes: Array<Map<string, boolean>> = [];
  public variableTypeScopes: Array<Map<string, TypeNode | undefined>> = [];
  private localBindingScopes: Array<
    Map<string, { init: Expression; isMut: boolean }>
  > = [];
  public recordScopes: Array<
    Map<string, Map<string, RecordFieldInfo> | undefined>
  > = [];
  public userEffectBindings: ImmutableProgramFacts["userEffectBindings"];
  public effectModuleBindings: ImmutableProgramFacts["effectModuleBindings"];

  public readonly adapterSchemaNames: ImmutableProgramFacts["adapterSchemaNames"];
  public needsCallableSchema = false;
  public userImportBindings: ImmutableProgramFacts["userImportBindings"];
  private esToolkitImports = new Set<string>();
  private needsTsPattern = false;
  private mutativeName?: string;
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

  private readonly serviceParameterTypes = new WeakMap<Parameter, TypeNode>();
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
        defaultValue: field.defaultValue,
        span: field.span,
      })),
      span: inner.span,
    };
  }

  public addEffectImport(name: string): void {
    this.effectImports.add(name);
  }

  private importLocals?: ReturnType<typeof localBindings>;
  private visibleImport(
    source: string,
    exported: string,
    site?: Expression,
  ): string | undefined {
    if (this.options.bindingTable) {
      const imported = this.options.bindingTable.importedBindingFor(
        source,
        exported,
      );
      if (!imported || imported.isTypeOnly) return undefined;
      if (site) {
        if (
          !this.options.bindingTable.isSymbolVisibleAt(
            site.span.start.offset,
            imported.id,
          )
        ) {
          return undefined;
        }
      } else if (this.hasLocalBinding(imported.name)) {
        return undefined;
      }
      return imported.name;
    }
    const local = this.facts.importedValues.get(source)?.get(exported);
    if (!local || this.hasLocalBinding(local)) return;
    if (site && this.program) {
      this.importLocals ??= localBindings(this.contextProgram ?? this.program);
      if (this.importLocals(local, site.span.start.offset)) return;
    }
    return local;
  }

  public requirePipe(expr: Expression): string {
    const imported =
      this.visibleImport("effect", "pipe", expr) ??
      this.visibleImport("effect/Function", "pipe", expr);
    if (imported) return imported;
    return (this.pipeName ??= this.requireGeneratedImport(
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
    return this.options.bindingTable?.resolveAt(node.span.start.offset);
  }

  public isUserBindingNode(node: {
    name: string;
    span: { start: { offset: number } };
  }): boolean {
    if (this.options.bindingTable) {
      return this.options.bindingTable.isUserBindingAt(node.span.start.offset);
    }
    return this.isUserBinding(node.name, node.span.start.offset);
  }

  private generatedReference(name: string, siteOffset?: number): string {
    if (this.options.bindingTable && siteOffset !== undefined) {
      return this.isUserBinding(name, siteOffset) ? this.freshName(name) : name;
    }
    return this.isUserBinding(name, siteOffset) ||
      this.facts.typeImportBindings.has(name)
      ? this.freshName(name)
      : name;
  }

  private requireGeneratedImport(
    imports: Set<string>,
    exported: string,
    local: string,
  ): string {
    imports.add(exported === local ? exported : exported + " as " + local);
    return local;
  }

  public requireEffect(siteOffset?: number): string {
    return (
      this.visibleImport("effect", "Effect") ??
      this.visibleImport("effect/Effect", "*") ??
      this.requireGeneratedImport(
        this.effectImports,
        "Effect",
        this.generatedReference("Effect", siteOffset),
      )
    );
  }

  public requireQualifiedToolkit(name: string, siteOffset?: number): string {
    const imported = this.visibleImport(
      "es-toolkit",
      name === "slug" ? "kebabCase" : name,
    );
    if (imported) return imported;
    const local = this.generatedReference(name, siteOffset);
    // Keep the canonical slug import key unless another binding forces an alias.
    const exported = name === "slug" && local !== name ? "kebabCase" : name;
    return this.requireGeneratedImport(this.esToolkitImports, exported, local);
  }

  public requireMutative(): string {
    return (this.mutativeName ??= this.freshName("create"));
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
      this.bindings.has("Layer") || isEmitterSchemaNameShadowed(this, "Layer");
    const name = conflicted ? "$funkscriptServiceLayer" : "Layer";
    this.serviceLayerNameCache = name;
    this.addEffectImport(
      conflicted ? "Layer as $funkscriptServiceLayer" : "Layer",
    );
    return name;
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
    if (
      program &&
      !contextProgram &&
      !options.facts &&
      !options.importedSchemaKinds
    )
      this.program = program = resolveSchemaUnions(program).program;
    this.modularEffectImports = options.modularEffectImports ?? false;
    this.preserveFunImports = options.preserveFunImports ?? false;
    this.facts =
      options.facts ??
      new ProgramFacts((contextProgram ?? program)?.body ?? [], options);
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
      .filter((name) => !this.facts.userEsToolkitBindings.has(name))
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
    if (this.mutativeName) {
      const spec =
        this.mutativeName === "create"
          ? "create"
          : "create as " + this.mutativeName;
      header += `import { ${spec} } from "mutative";\n`;
    }
    if (this.jsInteropName) {
      header += `import { jsInterop as ${this.jsInteropName} } from "funkscript/js";\n`;
    }
    const runtimeHelpers = runtimeHelperImports({
      fromNullishOrElse: this.needsFromNullishOrElse,
      fromNullishOr: this.needsFromNullishOr,
      optionTry: this.needsOptionTry,
      withDefault: this.needsWithDefault,
    });
    if (this.needsCallableSchema)
      runtimeHelpers.push("callableSchema as $funkscriptCallableSchema");
    if (this.debugConsole)
      runtimeHelpers.push(`hostConsole as ${this.debugConsole}`);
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

  public getTypeNodeForExpression(expr: Expression): TypeNode | undefined {
    return this.facts.unwrapTypeAlias(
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
    let record = this.facts.unwrapTypeAlias(object);
    if (record?.kind === "TypeReferenceNode") {
      const name = record.name.name;
      const known = this.facts.nullishSchemaFields.get(name)?.get(key);
      if (known) return known;
      // Only resolve local names in this module. Imported field paths are
      // resolved in the module that owns the schema.
      if (this.declaredTypeNames.has(name)) {
        const field = this.facts.schemaRecordFields
          .get(name)
          ?.find((f) => f.name.name === key);
        const child = this.facts.unwrapTypeAlias(field?.typeAnnotation);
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
        (this.facts.nullishSchemaFields.has(type.name.name) ||
          this.facts.schemaRecordFields.has(type.name.name) ||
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
    const resolved = this.facts.unwrapTypeAlias(type);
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
      (!this.isUserBinding("Effect", effect.callee.object.span.start.offset) ||
        this.isEffectModuleBinding(
          "Effect",
          effect.callee.object.span.start.offset,
        )) &&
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

    // Pre-probed native categories for unannotated identifiers, ts escapes, and external imports.
    if (expr.kind === "Identifier") {
      const categories = this.options.nativeCategories?.get(expr.name);
      if (categories) return categories.has(category as NativeCategory);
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
          this.facts.staticSchemas.has(expr.name) &&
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
        if (
          expr.name === "dbg" &&
          !this.isUserBinding("dbg", expr.span.start.offset)
        ) {
          return this.emitDbg();
        }
        if (
          EFFECT_BUILTIN_MODULES.has(expr.name) &&
          !NATIVE_CONSTRUCTOR_NAMES.has(expr.name) &&
          !this.isUserBinding(expr.name, expr.span.start.offset)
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
        return emitPipelineExpression(this, this.expressionTools, expr);
      case "BinaryExpression":
        return emitBinaryExpression(this, this.expressionTools, expr);
      case "UnaryExpression":
        return emitUnaryExpression(this, expr);
      case "CallExpression":
        return emitCallExpression(this, this.expressionTools, expr);
      case "ServiceLayerExpression": {
        if (expr.service.kind === "UpperIdentifier") {
          const service = this.facts.services.get(expr.service.name);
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
      case "MemberExpression":
      case "IndexExpression":
        return this.emitPropertyAccess(expr);
      case "RecordExpression":
        return this.emitRecordExpression(expr);
      case "ArrayExpression":
        return `[${expr.elements.map((e) => this.emitExpression(e)).join(", ")}]`;
      case "FunctionExpression":
        return emitFunctionExpression(this, this.expressionTools, expr);
      case "MutBlockExpression":
        return `${this.requireMutative()}(${this.emitMutativeRecipe(expr)})`;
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

  private emitPropertyAccess(expr: MemberExpression | IndexExpression): string {
    const codec =
      expr.kind === "MemberExpression" &&
      expr.property.name !== "decodeSync" &&
      codecMethods.has(expr.property.name);
    if (codec && this.isSchemaReceiver(expr))
      return this.emitCodec(expr.property.name, expr.object);
    const field = this.recordField(expr);
    if (field?.defaultBinding) return field.defaultBinding;
    const object = this.withEmitContext({ suppressRecordDefaults: true }, () =>
      this.emitExpression(expr.object),
    );
    let receiver =
      expr.object.kind === "BinaryExpression" ||
      expr.object.kind === "UnaryExpression"
        ? `(${object})`
        : object;
    if (codec && this.options.markCallCallees)
      receiver = `__funkscriptCodecReceiver(${expr.property.span.start.offset}, ${receiver})`;
    const raw =
      expr.kind === "MemberExpression"
        ? `${receiver}.${this.emitMemberProperty(expr)}`
        : `${receiver}[${this.emitExpression(expr.index)}]`;
    if (field?.optional) {
      this.effectImports.add("Option");
      return `Option.fromNullishOr(${raw})`;
    }
    if (
      expr.kind === "IndexExpression" &&
      expr.index.kind !== "StringLiteral"
    ) {
      this.needsFromNullishOr = true;
      return `fromNullishOr(${raw})`;
    }
    return raw;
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

  private emitDbg(
    args?: Expression[],
    isPipeline = false,
    siteOffset?: number,
  ): string {
    const logger = this.generatedReference("console", siteOffset);
    if (logger !== "console") this.debugConsole = logger;
    if (!args?.length) {
      const param = isPipeline ? "__v" : "__v: any";
      return `((${param}) => { ${logger}.log(__v); return __v; })`;
    }
    const label =
      isPipeline || args.length > 1 ? this.emitExpression(args[0]) : undefined;
    const param = label === undefined ? "__v" : this.freshName("__v");
    const logged = label === undefined ? param : `${label}, ${param}`;
    const tap = `((${param}) => { ${logger}.log(${logged}); return ${param}; })`;
    if (isPipeline) return tap;
    const value = this.emitExpression(args.length === 1 ? args[0] : args[1]);
    return `${tap}(${value})`;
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
        : this.isUserBinding(name, callee.span.start.offset))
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

  private checkRepeatedDecode(input: Expression, stage: Expression): void {
    if (input.kind !== "Identifier") return;
    const type = this.getTypeNodeForIdentifier(input.name);
    if (
      type?.kind !== "TypeReferenceNode" ||
      type.typeArgs?.length ||
      !this.facts.decodedJsParameters.has(type) ||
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
        this.isUserBinding(callee.name, callee.span.start.offset)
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

  private hasLocalBinding(name: string): boolean {
    return (
      this.variableTypeScopes.some((scope) => scope.has(name)) ||
      this.parameterScopes.some((scope) => scope.has(name))
    );
  }

  public isUserBinding(name: string, siteOffset?: number): boolean {
    if (this.options.bindingTable && siteOffset !== undefined) {
      return (
        this.options.bindingTable.lookupAtOffset(siteOffset, name, "value") !==
          undefined ||
        this.options.bindingTable.lookupAtOffset(siteOffset, name, "type") !==
          undefined
      );
    }
    return (
      this.bindings.has(name) ||
      this.facts.destructuredBindings.has(name) ||
      this.hasLocalBinding(name) ||
      this.userImportBindings.has(name) ||
      this.userEffectBindings.has(name) ||
      this.facts.userEsToolkitBindings.has(name) ||
      this.declaredTypeNames.has(name)
    );
  }

  public isImportedNamespace(name: string, siteOffset?: number): boolean {
    if (this.options.bindingTable && siteOffset !== undefined) {
      const sym = this.options.bindingTable.lookupAtOffset(
        siteOffset,
        name,
        "value",
      );
      return (
        sym?.kind === "import" && sym.importedName === "*" && !sym.isTypeOnly
      );
    }
    return (
      this.facts.moduleNamespaceBindings.has(name) &&
      !this.bindings.has(name) &&
      !this.parameterScopes.some((scope) => scope.has(name)) &&
      !this.localBindingScopes.some((scope) => scope.has(name))
    );
  }

  public isImportedBinding(name: string, siteOffset?: number): boolean {
    if (this.options.bindingTable && siteOffset !== undefined) {
      const sym = this.options.bindingTable.lookupAtOffset(
        siteOffset,
        name,
        "value",
      );
      return sym?.kind === "import" && !sym.isTypeOnly;
    }
    return this.userImportBindings.has(name);
  }

  public isEffectModuleBinding(name: string, siteOffset?: number): boolean {
    if (this.options.bindingTable && siteOffset !== undefined) {
      const sym = this.options.bindingTable.lookupAtOffset(
        siteOffset,
        name,
        "value",
      );
      return (
        sym?.kind === "import" &&
        !sym.isTypeOnly &&
        (sym.importSource === "effect" ||
          sym.importSource?.startsWith("effect/") === true)
      );
    }
    return this.effectModuleBindings.has(name);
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
        const create = this.requireMutative();
        // Apply consecutive nested updates to the record built so far. A
        // subsequent spread may replace any field, including an updated one.
        let base: string | undefined;
        let i = 0;
        while (i < expr.entries.length) {
          const start = i;
          while (
            i < expr.entries.length &&
            expr.entries[i].kind !== "DotPathEntry"
          )
            i++;
          if (i > start) {
            const entries = expr.entries.slice(start, i);
            const first = entries[0];
            if (
              base === undefined &&
              entries.length === 1 &&
              first.kind === "SpreadEntry"
            )
              base = this.emitExpression(first.argument);
            else {
              const plain = this.emitRecordExpression({ ...expr, entries });
              base = base === undefined ? plain : `{ ...${base}, ...${plain} }`;
            }
          }
          const mutations: string[] = [];
          while (i < expr.entries.length) {
            const entry = expr.entries[i];
            if (entry.kind !== "DotPathEntry") break;
            const path = entry.path.map((p) => p.name).join(".");
            mutations.push(`.${path} = ${this.emitExpression(entry.value)};`);
            i++;
          }
          if (mutations.length) {
            const draft = this.freshName("draft");
            const body = mutations
              .map((text) => `  ${draft}${text}`)
              .join("\n");
            base = `${create}(${base ?? "{}"}, (${draft}) => {\n${body}\n})`;
          }
        }
        return base ?? "{}";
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
          // In object literals only a computed key creates an ordinary __proto__ field.
          if (keyName === "__proto__") return `["__proto__"]: ${val}`;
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
    return emitFunctionExpression(this, this.expressionTools, expr, name);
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
        this.facts.taggedUnionVariants.get(type)?.has(variant) ?? false,
      recordContracts: this.recordContracts,
      sourceNames: sourceNames(this.contextProgram ?? this.program),
      requireEffect: () => this.requireEffect(),
      addEffectImport: (name) => this.addEffectImport(name),
      getTypeNodeForExpression: (expression) =>
        this.getTypeNodeForExpression(expression),
      emitTaggedMatch: (expression, arms, inputType, source) =>
        emitTaggedMatch(
          {
            taggedUnionVariants: this.facts.taggedUnionVariants,
            taggedUnionParameters: this.facts.taggedUnionParameters,
            localBindingScopes: this.localBindingScopes,
            importedTaggedUnionNames: this.facts.importedTaggedUnionNames,
            getTypeNodeForExpression: (value) =>
              this.getTypeNodeForExpression(value),
            parameterScopes: this.parameterScopes,
            bindings: this.bindings,
            importedTaggedFactories: this.facts.importedTaggedFactories,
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

export interface EmitCheckedOptions {
  readonly modularEffectImports?: boolean;
  readonly preserveFunImports?: boolean;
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
    validateImportedGenericSchemas: true,
    nativeCategories: checked.nativeCategories,
    modularEffectImports: options?.modularEffectImports,
    preserveFunImports: options?.preserveFunImports,
  };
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
