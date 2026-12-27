import { codecMethods } from "./codecs.js";
import * as ts from "typescript71/ast";
import {
  SymbolFlags,
  TypeFlags,
  type Checker,
  type Type,
} from "typescript71/sync";
import {
  type BindingTarget,
  type BlockStatement,
  type CallExpression,
  type EffectBlockExpression,
  type Expression,
  type FunctionExpression,
  type MatchArm,
  type Pattern,
  type PipelineExpression,
  type Program,
} from "../../ast/types.js";
import {
  type EmitterOptions,
  type StageResolution,
  COMPARISON_METHOD_MAP,
  ES_TOOLKIT_MATH_COLLECTION,
  ES_TOOLKIT_MATH_DATA_LAST,
  ES_TOOLKIT_METHODS,
  ES_TOOLKIT_STRING_METHODS,
  ES_TOOLKIT_TIMING_DATA_LAST,
  Emitter,
  PipelineResolutionError,
} from "../../emitter/emitter.js";
import {
  type CompanionModule,
  DURATION_COMPANION_METHODS,
  NUMBER_COMPANION_METHODS,
  STRING_COMPANION_METHODS,
  STRUCT_COMPANION_METHODS,
  ambiguousPipelineStageMessage,
} from "./resolution.js";
import {
  COMPANION_IMPORT_SOURCE,
  type PipelineCompanionModule,
  PIPELINE_COMPANION_CATALOG,
  pipelineCompanionCandidates,
} from "./catalog.js";
import { FunkScriptError } from "../../errors.js";
import { isAstNode, walkAst } from "../../ast/walk.js";
import type { TypeScriptCompilationContext } from "../typescript-context.js";
import { createTypeScript7Probe } from "../typescript7-probe.js";

function addPatternNames(pat: Pattern, names: Set<string>): void {
  if (pat.kind === "VariablePattern") names.add(pat.name.name);
  else if (pat.kind === "RecordPattern") {
    for (const f of pat.fields) {
      if (f.pattern) addPatternNames(f.pattern, names);
      else names.add(f.key.name);
    }
  } else if (pat.kind === "ArrayPattern") {
    for (const el of pat.elements) addPatternNames(el, names);
  } else if (pat.kind === "RestPattern") {
    addPatternNames(pat.argument, names);
  }
}

function addBindingNames(target: BindingTarget, names: Set<string>): void {
  if (target.kind === "Identifier" || target.kind === "UpperIdentifier") {
    names.add(target.name);
  } else if (target.kind === "RecordPattern") {
    for (const f of target.fields) {
      if (f.pattern) addPatternNames(f.pattern, names);
      else names.add(f.key.name);
    }
  } else if (target.kind === "ArrayPattern") {
    for (const el of target.elements) addPatternNames(el, names);
  }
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

function unrollPipeline(expr: PipelineExpression): Expression[] {
  const chain: Expression[] = [];
  let curr: Expression = expr;
  while (curr.kind === "PipelineExpression") {
    chain.unshift(curr.right);
    curr = curr.left;
  }
  chain.unshift(curr);
  return chain;
}

function collectPipelines(
  node: unknown,
  pipelines: PipelineExpression[] = [],
): PipelineExpression[] {
  if (!node || typeof node !== "object") return pipelines;
  if (isAstNode(node) && node.kind === "PipelineExpression") {
    pipelines.push(node);
    let curr: Expression = node;
    while (curr.kind === "PipelineExpression") {
      collectPipelines(curr.right, pipelines);
      curr = curr.left;
    }
    collectPipelines(curr, pipelines);
    return pipelines;
  }
  for (const [key, child] of Object.entries(node)) {
    if (key === "span") continue;
    if (Array.isArray(child)) {
      for (const item of child) collectPipelines(item, pipelines);
    } else if (child && typeof child === "object") {
      collectPipelines(child, pipelines);
    }
  }
  return pipelines;
}

function collectDirectCalls(
  node: unknown,
  inPipeline = false,
  calls: CallExpression[] = [],
): CallExpression[] {
  if (!node || typeof node !== "object") return calls;
  if (isAstNode(node)) {
    if (node.kind === "PipelineExpression") {
      let curr: Expression = node;
      const stages: Expression[] = [];
      while (curr.kind === "PipelineExpression") {
        stages.unshift(curr.right);
        curr = curr.left;
      }
      stages.unshift(curr);
      collectDirectCalls(stages[0], inPipeline, calls);
      for (let i = 1; i < stages.length; i++) {
        collectDirectCalls(stages[i], true, calls);
      }
      return calls;
    }
    if (node.kind === "CallExpression") {
      if (!inPipeline) calls.push(node);
      collectDirectCalls(node.callee, inPipeline, calls);
      for (const arg of node.args) collectDirectCalls(arg, inPipeline, calls);
      return calls;
    }
  }
  for (const child of Object.values(node)) {
    if (Array.isArray(child)) {
      for (const item of child) collectDirectCalls(item, inPipeline, calls);
    } else if (child && typeof child === "object") {
      collectDirectCalls(child, inPipeline, calls);
    }
  }
  return calls;
}

/**
 * Finds the source and stage types of every pipeline and direct comparison call
 * using TypeScript's type checker before final emission.
 */
export function inferPipelineCompanions(
  ast: Program,
  context: TypeScriptCompilationContext,
  importedRecordFunctions?: ReadonlyMap<string, ReadonlySet<number>>,
  importedRecordContracts?: ReadonlyMap<
    string,
    import("../../ast/types.js").RecordTypeNode
  >,
  importedGenericDataSchemas?: ReadonlyMap<string, number>,
  importedIdentitySchemas?: ReadonlySet<string>,
  importedDataSchemas?: ReadonlySet<string>,
  tolerateUnresolvedStages = false,
  importedNullishSchemas?: ReadonlyMap<
    string,
    ReadonlyMap<string, import("../../ast/types.js").TypeNode>
  >,
  importedTaggedUnionVariants?: ReadonlyMap<string, ReadonlySet<string>>,
  importedSchemaFields?: EmitterOptions["importedSchemaFields"],
): PipelineCompanionMap {
  const schemaNames = new Set<string>();
  const localBindings = new Set<string>();

  for (const decl of ast.body) {
    if (decl.kind === "SchemaDeclaration") {
      schemaNames.add(decl.id.name);
    } else if (
      decl.kind === "ExportDeclaration" &&
      decl.declaration.kind === "SchemaDeclaration"
    ) {
      schemaNames.add(decl.declaration.id.name);
    } else if (decl.kind === "BindingDeclaration") {
      addBindingNames(decl.id, localBindings);
    } else if (
      decl.kind === "ExportDeclaration" &&
      decl.declaration.kind === "BindingDeclaration"
    ) {
      addBindingNames(decl.declaration.id, localBindings);
    } else if (decl.kind === "ImportDeclaration") {
      if (decl.defaultBinding) localBindings.add(decl.defaultBinding.name);
      if (decl.namespaceBinding) localBindings.add(decl.namespaceBinding.name);
      for (const spec of decl.specifiers) {
        localBindings.add(spec.local.name);
      }
    }
  }

  const schemaCodecMembers = new Set<number>();
  const buildMarkedSource = (
    prevCompanions?: PipelineCompanionMap,
    prevStageResolutions?: ReadonlyMap<number, StageResolution>,
  ): string =>
    new Emitter(ast, undefined, {
      allowAmbiguousPipeline: true,
      markPipelineSources: true,
      markCallCallees: true,
      schemaCodecMembers,
      pipelineCompanions: prevCompanions,
      stageResolutions: prevStageResolutions,
      importedRecordFunctions,
      importedRecordContracts,
      importedGenericDataSchemas,
      importedIdentitySchemas,
      importedDataSchemas,
      importedNullishSchemas,
      importedTaggedUnionVariants,
      importedSchemaFields,
    }).emit();

  const initialMarked = buildMarkedSource();

  const emptyResult = new Map<number, PipelineCompanionModule>() as Map<
    number,
    PipelineCompanionModule
  > & {
    pipelineCompanions: ReadonlyMap<number, PipelineCompanionModule>;
    stageResolutions: ReadonlyMap<number, StageResolution>;
    stageInputCompanions: ReadonlyMap<number, string>;
    bareStageResolutions: ReadonlyMap<number, StageResolution>;
    directCallResolutions: ReadonlyMap<number, StageResolution>;
    constructorCalls: ReadonlySet<number>;
    schemaCodecMembers: ReadonlySet<number>;
  };
  emptyResult.pipelineCompanions = emptyResult;
  emptyResult.stageResolutions = new Map();
  emptyResult.stageInputCompanions = new Map();
  emptyResult.bareStageResolutions = new Map();
  emptyResult.directCallResolutions = new Map();
  emptyResult.constructorCalls = new Set();
  emptyResult.schemaCodecMembers = schemaCodecMembers;

  if (
    !initialMarked.includes("__funkscriptPipelineSource(") &&
    !initialMarked.includes("__funkscriptDirectCall(") &&
    !initialMarked.includes("__funkscriptCallCallee(") &&
    !initialMarked.includes("__funkscriptCodecReceiver(")
  ) {
    return emptyResult;
  }

  // Bare stages are selected from the input type below, so they do not need
  // every possible companion namespace in scope. Rewrite Effect's barrel
  // imports in the checker-only source to module subpaths; loading `effect`
  // pulls its entire export graph into the TypeScript program.
  const toCheckerSource = (marked: string): string => {
    const checkerMarked = marked.replace(
      /import\s*\{([\s\S]*?)\}\s*from\s*(["'])effect\2\s*;?/g,
      (_match, bindings: string) => {
        const namespaces: string[] = [];
        const remaining: string[] = [];
        for (const binding of bindings
          .split(",")
          .map((item: string) => item.trim())
          .filter(Boolean)) {
          const parsed =
            /^(type\s+)?([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(
              binding,
            );
          if (!parsed || (parsed[2] !== "pipe" && !/^[A-Z]/.test(parsed[2]))) {
            remaining.push(binding);
            continue;
          }
          const [, typeOnly, imported, local = imported] = parsed;
          const subpath =
            imported === "pipe"
              ? "effect/Function"
              : COMPANION_IMPORT_SOURCE[imported];
          if (subpath) {
            const spec =
              local === imported ? imported : `${imported} as ${local}`;
            namespaces.push(
              `import ${typeOnly ?? ""}{ ${spec} } from ${JSON.stringify(subpath)};`,
            );
          } else {
            namespaces.push(
              `import ${typeOnly ?? ""}* as ${local} from "effect/${imported}";`,
            );
          }
        }
        if (remaining.length)
          namespaces.push(`import { ${remaining.join(", ")} } from "effect";`);
        return namespaces.join("\n");
      },
    );
    return `declare const decode: any;
const __funkscriptPipelineSource = <T,>(_id: number, value: T): T => value;
const __funkscriptPipelineStage = <A, B>(_id: number, stage: (value: A) => B, input: A): B => stage(input);
const __funkscriptDirectCall = <T,>(_id: number, value: T): T => value;
const __funkscriptCodecReceiver = <T,>(_id: number, value: T): T => value;
const __funkscriptCallCallee = <T,>(_id: number, value: T): T => value;
${checkerMarked}`;
  };

  let companions = new Map<number, PipelineCompanionModule>();
  let stageResolutions = new Map<number, StageResolution>();
  let stageInputCompanions = new Map<number, string>();
  let bareStageResolutions = new Map<number, StageResolution>();
  let directCallResolutions = new Map<number, StageResolution>();
  let constructorCalls = new Set<number>();

  let prevCompanions: PipelineCompanionMap | undefined;
  let prevStageResolutions: ReadonlyMap<number, StageResolution> | undefined;
  let prevProgressScore = -1;
  let checkedResult:
    { sourceFile: ts.SourceFile; checker: Checker } | undefined;
  const pipelineSourceNodes = new Map<number, ts.CallExpression>();
  const pipelineStageNodes = new Map<number, ts.CallExpression>();
  const directCallNodes = new Map<number, ts.CallExpression>();
  const callCalleeNodes = new Map<number, ts.CallExpression>();
  const pipelineBindingNames = new Map<
    number,
    { name: string; scopeId: number; isAssignment: boolean }
  >();
  const scopeParent = new Map<number, number>();
  const scopeDeclaredNames = new Map<number, Set<string>>();
  const pipelineScopeIds = new Map<number, number>();
  const bindingCompanions = new Map<number, Map<string, CompanionModule>>();
  const pipelineScopeBindings = new Map<number, Set<string>>();
  let nextScopeId = 1;

  const isShadowed = (offset: number, name: string): boolean =>
    localBindings.has(name) ||
    Boolean(pipelineScopeBindings.get(offset)?.has(name));

  const immediateBlockBindings = (
    node: BlockStatement | EffectBlockExpression | MatchArm,
  ): Set<string> => {
    const names = new Set<string>();
    const visit = (cur: unknown): void => {
      if (!cur || typeof cur !== "object") return;
      if (Array.isArray(cur)) {
        cur.forEach(visit);
        return;
      }
      if (isAstNode(cur)) {
        if (
          cur !== node &&
          (cur.kind === "FunctionExpression" ||
            cur.kind === "BlockStatement" ||
            cur.kind === "EffectBlockExpression" ||
            cur.kind === "MatchArm")
        ) {
          return;
        }
        if (cur.kind === "BindingDeclaration") {
          addBindingNames(cur.id, names);
        }
      }
      for (const [k, v] of Object.entries(cur)) {
        if (k !== "span") visit(v);
      }
    };
    if (node.kind === "MatchArm" && node.pattern) {
      addPatternNames(node.pattern, names);
    }
    visit(node);
    return names;
  };

  const functionBindings = (fn: FunctionExpression): Set<string> => {
    const names = new Set<string>();
    for (const param of fn.params ?? []) addBindingNames(param.name, names);
    walkAst(fn.body, (node) => {
      if (
        node !== fn.body &&
        (node.kind === "FunctionExpression" ||
          node.kind === "BlockStatement" ||
          node.kind === "EffectBlockExpression" ||
          node.kind === "MatchArm")
      ) {
        return false;
      }
      if (node.kind === "BindingDeclaration") {
        addBindingNames(node.id, names);
      }
    });
    return names;
  };
  scopeDeclaredNames.set(0, new Set(localBindings));

  const collectPipelineScopes = (
    node: unknown,
    inherited: ReadonlySet<string> = new Set(),
    currentScopeId = 0,
  ): void => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach((child) =>
        collectPipelineScopes(child, inherited, currentScopeId),
      );
      return;
    }
    let scope = inherited;
    let nextScope = currentScopeId;
    if (isAstNode(node)) {
      if (node.kind === "FunctionExpression") {
        nextScope = nextScopeId++;
        scopeParent.set(nextScope, currentScopeId);
        const declared = functionBindings(node);
        scopeDeclaredNames.set(nextScope, declared);
        scope = new Set([...inherited, ...declared]);
      } else if (
        node.kind === "BlockStatement" ||
        node.kind === "EffectBlockExpression" ||
        node.kind === "MatchArm"
      ) {
        nextScope = nextScopeId++;
        scopeParent.set(nextScope, currentScopeId);
        const declared = immediateBlockBindings(node);
        scopeDeclaredNames.set(nextScope, declared);
        scope = new Set([...inherited, ...declared]);
      }

      if (
        node.kind === "BindingDeclaration" &&
        node.id.kind === "Identifier" &&
        node.init.kind === "PipelineExpression"
      ) {
        pipelineBindingNames.set(node.init.span.start.offset, {
          name: node.id.name,
          scopeId: nextScope,
          isAssignment: false,
        });
      } else if (
        node.kind === "AssignmentStatement" &&
        node.target.kind === "Identifier" &&
        node.value.kind === "PipelineExpression"
      ) {
        pipelineBindingNames.set(node.value.span.start.offset, {
          name: node.target.name,
          scopeId: nextScope,
          isAssignment: true,
        });
      }

      if (node.kind === "PipelineExpression") {
        pipelineScopeIds.set(node.span.start.offset, nextScope);
        for (const stage of unrollPipeline(node).slice(1)) {
          const names =
            pipelineScopeBindings.get(stage.span.start.offset) ??
            new Set<string>();
          for (const name of scope) names.add(name);
          pipelineScopeBindings.set(stage.span.start.offset, names);
        }
      } else if (node.kind === "CallExpression") {
        const offset = node.span.start.offset;
        const names = pipelineScopeBindings.get(offset) ?? new Set<string>();
        for (const name of scope) names.add(name);
        pipelineScopeBindings.set(offset, names);
      }
    }
    for (const [key, child] of Object.entries(node)) {
      if (key === "span") continue;
      if (Array.isArray(child))
        child.forEach((item) => collectPipelineScopes(item, scope, nextScope));
      else if (child && typeof child === "object")
        collectPipelineScopes(child, scope, nextScope);
    }
  };
  collectPipelineScopes(ast, new Set(localBindings), 0);

  const lookupBindingCompanion = (
    startScopeId: number,
    name: string,
  ): CompanionModule | undefined => {
    let sid: number | undefined = startScopeId;
    while (sid !== undefined) {
      const map = bindingCompanions.get(sid);
      if (map?.has(name)) return map.get(name);
      if (scopeDeclaredNames.get(sid)?.has(name)) return undefined;
      sid = scopeParent.get(sid);
    }
    return undefined;
  };

  const pipelines = collectPipelines(ast);
  let isDateTimeType!: (type: Type) => boolean;
  let companionForType!: (type: Type) => string | undefined;

  const probe = createTypeScript7Probe(context);
  try {
    for (let pass = 0; pass < 4; pass++) {
      const marked =
        pass === 0
          ? initialMarked
          : buildMarkedSource(prevCompanions, prevStageResolutions);
      const checkerSource = toCheckerSource(marked);
      const checked = probe.check(checkerSource);
      if (!checked) return emptyResult;
      context.setCurrentSource(checkerSource);
      checkedResult = checked;
      const { sourceFile, checker } = checked;

      companions = new Map<number, PipelineCompanionModule>();
      stageResolutions = new Map<number, StageResolution>();
      stageInputCompanions = new Map<number, string>();
      bareStageResolutions = new Map<number, StageResolution>();
      directCallResolutions = new Map<number, StageResolution>();
      constructorCalls = new Set<number>();
      bindingCompanions.clear();
      pipelineSourceNodes.clear();
      pipelineStageNodes.clear();
      directCallNodes.clear();
      callCalleeNodes.clear();

      const isSchemaType = (type: Type): boolean => {
        if (
          checker.getPropertyOfType(type, "ast") &&
          checker.getPropertyOfType(type, "Type")
        )
          return true;
        const printed = checker.typeToString(type);
        return /^Schema(?:<|$)/.test(printed) || /^Struct(?:<|$)/.test(printed);
      };

      isDateTimeType = (type: Type): boolean => {
        if (type.flags & (TypeFlags.Any | TypeFlags.Unknown | TypeFlags.Never))
          return false;
        const name = type.getAliasSymbol()?.name ?? type.getSymbol()?.name;
        if (
          name === "DateTime" ||
          name === "Utc" ||
          name === "Zoned" ||
          name === "TimeZone"
        )
          return true;
        const printed = checker.typeToString(type);
        if (/^DateTime(?:<|$)/.test(printed) || /^Utc(?:<|$)/.test(printed))
          return true;
        const decl = type.getSymbol()?.declarations[0];
        const fileName = decl?.path ?? "";
        return /DateTime(?:\.d)?\.ts$/.test(fileName);
      };

      companionForType = (type: Type): string | undefined => {
        if (type.getAliasSymbol()?.name === "Option") return "Option";
        if (type.getAliasSymbol()?.name === "Result") return "Result";
        if (type.getAliasSymbol()?.name === "Effect") return "Effect";
        if (type.isUnionType()) {
          const tag = checker.getPropertyOfType(type, "_tag");
          if (tag) {
            const tagType = checker.getTypeOfSymbolAtLocation(tag, sourceFile);
            const tagNames = new Set(
              (tagType.isUnionType() ? tagType.getTypes() : [tagType]).flatMap(
                (member) =>
                  member.isStringLiteralType() ? [member.value] : [],
              ),
            );
            if (
              tagNames.has("None") &&
              tagNames.has("Some") &&
              tagNames.size === 2
            )
              return "Option";
            if (
              tagNames.has("Success") &&
              tagNames.has("Failure") &&
              tagNames.size === 2
            )
              return "Result";
          }
          const members = type.getTypes().map(companionForType);
          const first = members[0];
          return first && members.every((member) => member === first)
            ? first
            : undefined;
        }
        if (type.isIntersectionType()) {
          const members = type.getTypes();
          if (
            members.some((member) =>
              Boolean(member.flags & TypeFlags.StringLike),
            )
          )
            return "String";
          if (
            members.some((member) =>
              Boolean(member.flags & TypeFlags.NumberLike),
            )
          )
            return "Number";
          if (
            members.some((member) =>
              Boolean(member.flags & TypeFlags.BooleanLike),
            )
          )
            return "Boolean";
        }
        const printed = checker.typeToString(type);
        if (/^Option(?:<|$)/.test(printed)) return "Option";
        if (/^Result(?:<|$)/.test(printed)) return "Result";
        if (/^Chunk(?:<|$)/.test(printed)) return "Chunk";
        // Effect v4 APIs may print the aliased type as `Effect.Effect<...>`
        // when the namespace import is preserved by the probe.
        if (/^(?:Effect\.)?Effect(?:<|$)/.test(printed)) return "Effect";
        if (/^Schedule(?:<|$)/.test(printed)) return "Schedule";
        if (/^Layer(?:<|$)/.test(printed)) return "Layer";
        if (/^Stream(?:<|$)/.test(printed)) return "Stream";
        if (/^Schema(?:<|$)/.test(printed) || isSchemaType(type))
          return "Schema";
        if (type.flags & (TypeFlags.Any | TypeFlags.Unknown)) return undefined;
        if (
          checker.isArrayType(type) ||
          checker.isTupleType(type) ||
          /^(?:Readonly)?Array(?:<|$)/.test(printed)
        )
          return "Array";
        if (type.flags & TypeFlags.NumberLike) return "Number";
        if (type.flags & TypeFlags.StringLike) return "String";
        if (type.flags & TypeFlags.BooleanLike) return "Boolean";
        if (isDateTimeType(type)) return "DateTime";

        const symbol = type.getAliasSymbol() ?? type.getSymbol();
        const symName = symbol?.name;
        if (symName && symName in PIPELINE_COMPANION_CATALOG) {
          return symName;
        }
        if (type.getProperty("~effect/Effect")) return "Effect";
        const declFile = symbol?.declarations[0]?.path;
        if (declFile) {
          const effectMatch =
            /[/\\]effect[/\\]dist[/\\](?:http[/\\])?([A-Za-z0-9_]+)\.d\.ts$/.exec(
              declFile,
            );
          if (effectMatch && effectMatch[1] in PIPELINE_COMPANION_CATALOG) {
            return effectMatch[1];
          }
        }
        if (symName && !symName.startsWith("__")) {
          return symName;
        }
        return undefined;
      };

      const isFunctionType = (type: Type): boolean => {
        if (
          type.flags &
          (TypeFlags.Any | TypeFlags.Unknown | TypeFlags.Never)
        ) {
          return false;
        }
        if (type.isUnionType()) {
          return (
            type.getTypes().length > 0 &&
            type.getTypes().every((member) => isFunctionType(member))
          );
        }
        return type.getCallSignatures().length > 0;
      };

      const isRecordOrStructType = (type: Type): boolean => {
        if (
          type.flags &
          (TypeFlags.Any |
            TypeFlags.Unknown |
            TypeFlags.Never |
            TypeFlags.Void |
            TypeFlags.Undefined |
            TypeFlags.Null |
            TypeFlags.BooleanLike |
            TypeFlags.NumberLike |
            TypeFlags.StringLike |
            TypeFlags.BigIntLike |
            TypeFlags.ESSymbolLike)
        ) {
          return false;
        }
        const companion = companionForType(type);
        if (companion) {
          if (companion === "Record" || companion === "Struct") return true;
          if (
            companion in PIPELINE_COMPANION_CATALOG ||
            companion === "Number" ||
            companion === "Duration" ||
            companion === "DateTime" ||
            companion === "Boolean" ||
            companion === "String"
          ) {
            return false;
          }
        }
        if (type.isUnionType()) {
          return (
            type.getTypes().length > 0 &&
            type.getTypes().every((member) => isRecordOrStructType(member))
          );
        }
        if (type.isIntersectionType()) {
          return (
            type.getTypes().length > 0 &&
            type.getTypes().every((member) => isRecordOrStructType(member))
          );
        }
        if (
          checker.isArrayType(type) ||
          checker.isTupleType(type) ||
          /^(?:Readonly)?Array(?:<|$)/.test(checker.typeToString(type))
        )
          return false;
        if (type.getCallSignatures().length > 0) return false;
        return Boolean(type.flags & TypeFlags.Object);
      };

      const knownCodecs = schemaCodecMembers.size;
      const visitNodes = (node: ts.Node): void => {
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
          if (
            node.expression.text === "__funkscriptPipelineSource" &&
            node.arguments.length === 2 &&
            ts.isNumericLiteral(node.arguments[0])
          ) {
            pipelineSourceNodes.set(Number(node.arguments[0].text), node);
          } else if (
            node.expression.text === "__funkscriptPipelineStage" &&
            node.arguments.length >= 2 &&
            ts.isNumericLiteral(node.arguments[0])
          ) {
            pipelineStageNodes.set(Number(node.arguments[0].text), node);
          } else if (
            node.expression.text === "__funkscriptDirectCall" &&
            node.arguments.length === 2 &&
            ts.isNumericLiteral(node.arguments[0])
          ) {
            directCallNodes.set(Number(node.arguments[0].text), node);
          } else if (
            node.expression.text === "__funkscriptCallCallee" &&
            node.arguments.length === 2 &&
            ts.isNumericLiteral(node.arguments[0])
          ) {
            callCalleeNodes.set(Number(node.arguments[0].text), node);
          } else if (
            node.expression.text === "__funkscriptCodecReceiver" &&
            node.arguments.length === 2 &&
            ts.isNumericLiteral(node.arguments[0])
          ) {
            const type = checker.getTypeAtLocation(node.arguments[1]);
            if (checker.getPropertyOfType(type, "~effect/Schema/Schema"))
              schemaCodecMembers.add(Number(node.arguments[0].text));
          }
        }
        node.forEachChild(visitNodes);
      };
      visitNodes(sourceFile);
      // Recheck only newly discovered schema expressions so downstream stages
      // see the codec result instead of an unresolved property.
      if (schemaCodecMembers.size > knownCodecs && pass < 3) continue;

      let pendingDiagnostic: PipelineResolutionError | undefined;

      // 1. Process pipelines stage-by-stage
      for (const pipeline of pipelines) {
        const stages = unrollPipeline(pipeline);
        const deferredStages = new Set<number>();
        let pipeNode: Expression = pipeline;
        while (pipeNode.kind === "PipelineExpression") {
          if (pipeNode.deferred)
            deferredStages.add(pipeNode.right.span.start.offset);
          pipeNode = pipeNode.left;
        }
        const s0 = stages[0];
        const sourceNode = pipelineSourceNodes.get(s0.span.start.offset);
        if (!sourceNode) continue;

        let currentType = checker.getTypeAtLocation(sourceNode.arguments[1]);
        let currentCompanion = companionForType(currentType);
        if (
          s0.kind === "Identifier" &&
          !currentCompanion &&
          (currentType.flags &
            (TypeFlags.Any | TypeFlags.Unknown | TypeFlags.Never)) !==
            0
        ) {
          const pipeScopeId =
            pipelineScopeIds.get(pipeline.span.start.offset) ?? 0;
          currentCompanion = lookupBindingCompanion(pipeScopeId, s0.name);
        }

        // Schema constructors such as Schema.String are values whose inferred
        // TypeScript type is the decoded value (string), not the schema module.
        // Preserve the syntactic proof so schema combinators can resolve.
        if (
          s0.kind === "MemberExpression" &&
          s0.object.kind === "UpperIdentifier" &&
          s0.object.name === "Schema"
        ) {
          currentCompanion = "Schema";
        }

        if (!currentCompanion && ts.isCallExpression(sourceNode.parent)) {
          for (const stage of sourceNode.parent.arguments.slice(1)) {
            if (
              ts.isCallExpression(stage) &&
              ((ts.isIdentifier(stage.expression) &&
                stage.expression.text === "decode") ||
                (ts.isPropertyAccessExpression(stage.expression) &&
                  (stage.expression.name.text === "decode" ||
                    stage.expression.name.text === "decodeUnknown"))) &&
              stage.arguments.length >= 1
            ) {
              const targetArg = stage.arguments[0];
              if (
                (ts.isIdentifier(targetArg) &&
                  schemaNames.has(targetArg.text)) ||
                isSchemaType(checker.getTypeAtLocation(targetArg))
              ) {
                currentCompanion = "Schema";
                break;
              }
            }
          }
        }

        if (
          currentCompanion &&
          currentCompanion in PIPELINE_COMPANION_CATALOG
        ) {
          companions.set(
            s0.span.start.offset,
            currentCompanion as PipelineCompanionModule,
          );
        }

        // Resolve subsequent stages
        for (let i = 1; i < stages.length; i++) {
          try {
            const stage = stages[i];
            const stageNode = pipelineStageNodes.get(stage.span.start.offset);
            if (stageNode) {
              // The third argument is the pipe value flowing into the stage. Its
              // type is the pipeline value type (unlike the stage's own contextual
              // parameter type, which may be refined by the callee, e.g. join).
              // Keeping the stage beside it lets data-last callbacks still infer
              // their parameters from the preceding value.
              const stageInputNode = stageNode.arguments[2];
              let stageInputType: Type | undefined;
              if (stageInputNode) {
                stageInputType = checker.getTypeAtLocation(stageInputNode);
              } else {
                const stageInput = checker
                  .getContextualType(stageNode)
                  ?.getCallSignatures()[0]
                  ?.getParameters()[0];
                if (stageInput)
                  stageInputType = checker.getTypeOfSymbolAtLocation(
                    stageInput,
                    stageNode,
                  );
              }
              if (stageInputType) {
                currentCompanion =
                  companionForType(stageInputType) ?? currentCompanion;
                if (
                  !(stageInputType.flags & (TypeFlags.Any | TypeFlags.Unknown))
                )
                  currentType = stageInputType;
              }
              stageInputCompanions.set(
                stage.span.start.offset,
                currentCompanion ?? "Unknown",
              );
            } else if (currentCompanion)
              stageInputCompanions.set(
                stage.span.start.offset,
                currentCompanion,
              );
            let fnName: string | undefined;
            let isExplicit = false;
            let explicitModule: string | undefined;

            if (
              stage.kind === "Identifier" ||
              stage.kind === "UpperIdentifier"
            ) {
              fnName = stage.name;
            } else if (
              stage.kind === "CallExpression" &&
              (stage.callee.kind === "Identifier" ||
                stage.callee.kind === "UpperIdentifier")
            ) {
              fnName = stage.callee.name;
            } else if (
              stage.kind === "CallExpression" &&
              stage.callee.kind === "MemberExpression" &&
              (stage.callee.object.kind === "UpperIdentifier" ||
                stage.callee.object.kind === "Identifier")
            ) {
              explicitModule = stage.callee.object.name;
              fnName = stage.callee.property.name;
              isExplicit = true;
            } else if (
              stage.kind === "MemberExpression" &&
              (stage.object.kind === "UpperIdentifier" ||
                stage.object.kind === "Identifier")
            ) {
              explicitModule = stage.object.name;
              fnName = stage.property.name;
              isExplicit = true;
            }

            if (deferredStages.has(stage.span.start.offset)) {
              currentCompanion = undefined;
              if (
                !isExplicit &&
                fnName &&
                stage.kind === "Identifier" &&
                [
                  "sync",
                  "suspend",
                  "promise",
                  "try",
                  "tryPromise",
                  "failSync",
                ].includes(fnName) &&
                !isShadowed(stage.span.start.offset, fnName)
              ) {
                stageResolutions.set(stage.span.start.offset, {
                  module: "Effect",
                  method: fnName,
                });
                currentCompanion = "Effect";
                continue;
              }
            }

            if (
              !isExplicit &&
              currentCompanion === "Effect" &&
              fnName &&
              !isShadowed(stage.span.start.offset, fnName) &&
              (fnName === "catchAll" || fnName === "fork")
            ) {
              const replacement = fnName === "catchAll" ? "catch" : "forkChild";
              throw new PipelineResolutionError(
                `${fnName} was removed; use ${replacement} instead.`,
                stage.span,
              );
            }

            if (isExplicit && explicitModule) {
              if (
                explicitModule === "Math" &&
                fnName &&
                (ES_TOOLKIT_MATH_DATA_LAST.has(fnName) ||
                  ES_TOOLKIT_MATH_COLLECTION.has(fnName))
              ) {
                if (fnName === "inRange") {
                  currentCompanion = "Boolean";
                  currentType = checker.getBooleanType();
                } else {
                  currentCompanion = "Number";
                  currentType = checker.getNumberType();
                }
                continue;
              }
              if (
                explicitModule === "String" &&
                fnName &&
                ES_TOOLKIT_STRING_METHODS.has(fnName)
              ) {
                currentCompanion = "String";
                currentType = checker.getStringType();
                continue;
              }
              if (
                explicitModule === "Struct" &&
                fnName &&
                STRUCT_COMPANION_METHODS.has(fnName)
              ) {
                currentCompanion = "Struct";
                continue;
              }
              stageResolutions.set(stage.span.start.offset, {
                module: explicitModule,
                method: fnName,
              });
              if (
                fnName &&
                !isShadowed(stage.span.start.offset, fnName) &&
                currentCompanion === explicitModule &&
                PIPELINE_COMPANION_CATALOG[
                  currentCompanion as PipelineCompanionModule
                ]?.includes(fnName)
              ) {
                bareStageResolutions.set(stage.span.start.offset, {
                  module: currentCompanion,
                  method: fnName,
                });
              }
              const sym = checker.resolveName(
                explicitModule,
                SymbolFlags.Value | SymbolFlags.Namespace,
                sourceFile,
                false,
              );
              if (sym && fnName) {
                const symType = checker.getTypeOfSymbolAtLocation(
                  sym,
                  sourceFile,
                );
                const prop =
                  checker.getPropertyOfType(symType, fnName) ??
                  sym.getExports().get(ts.escapeLeadingUnderscores(fnName));
                if (prop) {
                  const propType = checker.getTypeOfSymbolAtLocation(
                    prop,
                    sourceFile,
                  );
                  let ret = propType.getCallSignatures()[0]?.getReturnType();
                  if (ret && ret.getCallSignatures().length > 0) {
                    ret = ret.getCallSignatures()[0].getReturnType();
                  }
                  if (ret) {
                    currentType = ret;
                    currentCompanion = companionForType(ret);
                  }
                }
              }
              continue;
            }

            if (!fnName) continue;

            // `js`, `runPromise`, and `runSync` are language pipeline runners handled directly by the emitter;
            // their input is intentionally an Effect, not a companion operation.
            // Built-in codec helpers (decodeJson, encodeJson) are handled directly by emitter.
            if (
              fnName === "js" ||
              fnName === "runPromise" ||
              fnName === "runSync" ||
              codecMethods.has(fnName)
            )
              continue;

            // User scope wins: local bindings and explicit imports take precedence
            // over type-directed companion dispatch.
            if (isShadowed(stage.span.start.offset, fnName)) continue;

            // 0. Universal 'dbg' stage: inspects value in place without altering companion or type
            if (fnName === "dbg") continue;
            if (fnName === "test" && stage.kind === "CallExpression") {
              currentCompanion = "Boolean";
              currentType = checker.getBooleanType();
              continue;
            }

            // 1. Comparison operations (isLessThan, isGreaterThan, between, etc.)
            if (Object.hasOwn(COMPARISON_METHOD_MAP, fnName)) {
              const method = COMPARISON_METHOD_MAP[fnName];
              if (
                currentCompanion === "Number" ||
                Boolean(currentType.flags & TypeFlags.NumberLike)
              ) {
                stageResolutions.set(stage.span.start.offset, {
                  module: "Number",
                  method,
                  isComparison: true,
                });
                currentCompanion = "Boolean";
                currentType = checker.getBooleanType();
                continue;
              }
              if (
                currentCompanion === "DateTime" ||
                isDateTimeType(currentType)
              ) {
                stageResolutions.set(stage.span.start.offset, {
                  module: "DateTime",
                  method,
                  isComparison: true,
                });
                currentCompanion = "Boolean";
                currentType = checker.getBooleanType();
                continue;
              }
              const isUnprovenOrOrderedUnion =
                !currentType ||
                Boolean(
                  currentType.flags &
                  (TypeFlags.Any | TypeFlags.Unknown | TypeFlags.Never),
                ) ||
                (currentType.isUnionType() &&
                  currentType
                    .getTypes()
                    .some(
                      (member) =>
                        Boolean(member.flags & TypeFlags.NumberLike) ||
                        isDateTimeType(member),
                    ));
              if (tolerateUnresolvedStages) {
                currentCompanion = undefined;
                continue;
              }
              if (isUnprovenOrOrderedUnion) {
                throw new PipelineResolutionError(
                  `${fnName} is ambiguous for this pipeline; write Number.${method}(...) or DateTime.${method}(...)`,
                  stage.span,
                );
              }
              const typeStr = checker.typeToString(currentType);
              throw new PipelineResolutionError(
                `< or comparison '${fnName}' is only available for supported ordered types (Number, DateTime); this operand has type ${typeStr}. Use Order.isLessThan(...) or an explicit domain Order. See docs/syntax.md#42-equality-and-comparisons.`,
                stage.span,
              );
            }

            // 1b. Non-comparison Number companion operations (increment, decrement)
            if (NUMBER_COMPANION_METHODS.has(fnName)) {
              if (
                currentCompanion === "Number" ||
                Boolean(currentType.flags & TypeFlags.NumberLike)
              ) {
                stageResolutions.set(stage.span.start.offset, {
                  module: "Number",
                  method: fnName,
                });
                currentCompanion = "Number";
                currentType = checker.getNumberType();
                continue;
              }
              if (tolerateUnresolvedStages) {
                currentCompanion = undefined;
                continue;
              }
              const typeStr = checker.typeToString(currentType);
              throw new PipelineResolutionError(
                `${fnName} requires a proven Number receiver type (received ${typeStr}); write Number.${fnName}(...) explicitly or type the receiver.`,
                stage.span,
              );
            }

            // 2. String companion operations
            if (
              currentCompanion === "String" &&
              STRING_COMPANION_METHODS.has(fnName) &&
              !ES_TOOLKIT_STRING_METHODS.has(fnName)
            ) {
              const method = fnName === "lines" ? "linesIterator" : fnName;
              stageResolutions.set(stage.span.start.offset, {
                module: "String",
                method,
              });
              if (fnName === "lines" || fnName === "split") {
                currentCompanion = "Array";
              } else if (fnName === "match" || fnName === "search") {
                currentCompanion = "Option";
              } else if (fnName === "matchAll") {
                currentCompanion = undefined;
              } else {
                currentCompanion = "String";
              }
              continue;
            }

            // 3. Duration operations
            if (DURATION_COMPANION_METHODS.has(fnName)) {
              if (
                currentCompanion === "Number" ||
                Boolean(currentType.flags & TypeFlags.NumberLike)
              ) {
                stageResolutions.set(stage.span.start.offset, {
                  module: "Duration",
                  method: fnName,
                });
                currentCompanion = "Duration";
                continue;
              }
              if (tolerateUnresolvedStages) {
                currentCompanion = undefined;
                continue;
              }
              const typeStr = checker.typeToString(currentType);
              throw new PipelineResolutionError(
                `${fnName} requires a proven Number receiver type (received ${typeStr}); write Duration.${fnName}(...) explicitly or type the receiver.`,
                stage.span,
              );
            }

            // 3b. Struct filtering operations (pick, omit)
            if (STRUCT_COMPANION_METHODS.has(fnName)) {
              if (
                currentCompanion === "Struct" ||
                isRecordOrStructType(currentType)
              ) {
                stageInputCompanions.set(stage.span.start.offset, "Struct");
                currentCompanion = "Struct";
                continue;
              }
              if (tolerateUnresolvedStages) {
                currentCompanion = undefined;
                continue;
              }
              const typeStr = checker.typeToString(currentType);
              throw new PipelineResolutionError(
                `${fnName} requires a proven record or Struct receiver type (received ${typeStr}); write Struct.${fnName}(...) explicitly or type the receiver.`,
                stage.span,
              );
            }

            // 4. Catalog module operations (Array, Option, Effect, etc.)
            if (
              currentCompanion &&
              currentCompanion in PIPELINE_COMPANION_CATALOG
            ) {
              const catalog =
                PIPELINE_COMPANION_CATALOG[
                  currentCompanion as PipelineCompanionModule
                ];
              if (
                !ES_TOOLKIT_STRING_METHODS.has(fnName) &&
                catalog.includes(fnName)
              ) {
                const method = fnName;
                stageResolutions.set(stage.span.start.offset, {
                  module: currentCompanion,
                  method,
                });
                if (currentCompanion === "Array") {
                  if (
                    fnName === "head" ||
                    fnName === "last" ||
                    fnName === "findFirst" ||
                    fnName === "findLast" ||
                    fnName === "findFirstIndex" ||
                    fnName === "findLastIndex" ||
                    fnName === "get" ||
                    fnName === "min" ||
                    fnName === "max"
                  ) {
                    currentCompanion = "Option";
                    currentType = checker.getAnyType();
                  } else if (fnName === "length" || fnName === "countBy") {
                    currentCompanion = "Number";
                    currentType = checker.getNumberType();
                  } else if (fnName === "join") {
                    currentCompanion = "String";
                    currentType = checker.getStringType();
                  } else if (
                    fnName === "some" ||
                    fnName === "every" ||
                    fnName === "contains" ||
                    fnName === "containsWith" ||
                    fnName === "isEmptyArray" ||
                    fnName === "isNonEmptyArray"
                  ) {
                    currentCompanion = "Boolean";
                    currentType = checker.getBooleanType();
                  } else if (
                    fnName === "headNonEmpty" ||
                    fnName === "lastNonEmpty" ||
                    fnName === "getUnsafe" ||
                    fnName === "reduce" ||
                    fnName === "reduceRight" ||
                    fnName === "match" ||
                    fnName === "matchLeft" ||
                    fnName === "matchRight"
                  ) {
                    currentCompanion = undefined;
                    currentType = checker.getAnyType();
                  }
                } else if (currentCompanion === "Option") {
                  if (fnName === "toArray") {
                    currentCompanion = "Array";
                    currentType = checker.getAnyType();
                  } else if (fnName === "orElseResult") {
                    currentCompanion = "Result";
                    currentType = checker.getAnyType();
                  } else if (
                    fnName === "isSome" ||
                    fnName === "isNone" ||
                    fnName === "contains" ||
                    fnName === "exists"
                  ) {
                    currentCompanion = "Boolean";
                    currentType = checker.getBooleanType();
                  } else if (
                    fnName === "getOrElse" ||
                    fnName === "getOrNull" ||
                    fnName === "getOrUndefined" ||
                    fnName === "getOrThrow" ||
                    fnName === "getOrThrowWith" ||
                    fnName === "match" ||
                    fnName === "reduceCompact"
                  ) {
                    currentCompanion = undefined;
                    currentType = checker.getAnyType();
                  }
                } else if (currentCompanion === "Result") {
                  if (fnName === "getSuccess" || fnName === "getFailure") {
                    currentCompanion = "Option";
                    currentType = checker.getAnyType();
                  } else if (
                    fnName === "getOrElse" ||
                    fnName === "getOrNull" ||
                    fnName === "getOrUndefined" ||
                    fnName === "getOrThrow" ||
                    fnName === "getOrThrowWith" ||
                    fnName === "merge" ||
                    fnName === "match"
                  ) {
                    currentCompanion = undefined;
                    currentType = checker.getAnyType();
                  }
                } else if (currentCompanion === "Chunk") {
                  if (
                    fnName === "head" ||
                    fnName === "last" ||
                    fnName === "get" ||
                    fnName === "findFirst" ||
                    fnName === "findLast" ||
                    fnName === "findFirstIndex" ||
                    fnName === "findLastIndex"
                  ) {
                    currentCompanion = "Option";
                    currentType = checker.getAnyType();
                  } else if (
                    fnName === "toArray" ||
                    fnName === "toReadonlyArray"
                  ) {
                    currentCompanion = "Array";
                    currentType = checker.getAnyType();
                  } else if (fnName === "size") {
                    currentCompanion = "Number";
                    currentType = checker.getNumberType();
                  } else if (fnName === "containsWith") {
                    currentCompanion = "Boolean";
                    currentType = checker.getBooleanType();
                  } else if (
                    fnName === "headNonEmpty" ||
                    fnName === "lastNonEmpty" ||
                    fnName === "headUnsafe" ||
                    fnName === "lastUnsafe" ||
                    fnName === "getUnsafe"
                  ) {
                    currentCompanion = undefined;
                    currentType = checker.getAnyType();
                  }
                }
                continue;
              }
            }

            // 4b. es-toolkit operations (pure string, math data-last, timing)
            if (
              ES_TOOLKIT_METHODS.has(fnName) &&
              !isShadowed(stage.span.start.offset, fnName)
            ) {
              if (ES_TOOLKIT_STRING_METHODS.has(fnName)) {
                if (
                  currentCompanion === "String" ||
                  Boolean(currentType.flags & TypeFlags.StringLike)
                ) {
                  stageInputCompanions.set(stage.span.start.offset, "String");
                  currentCompanion = "String";
                  currentType = checker.getStringType();
                  continue;
                }
                if (tolerateUnresolvedStages) {
                  currentCompanion = undefined;
                  continue;
                }
                const typeStr = checker.typeToString(currentType);
                throw new PipelineResolutionError(
                  `${fnName} requires a proven String receiver type (received ${typeStr}); write String.${fnName}(...) explicitly or type the receiver.`,
                  stage.span,
                );
              }
              if (ES_TOOLKIT_MATH_DATA_LAST.has(fnName)) {
                if (
                  currentCompanion === "Number" ||
                  Boolean(currentType.flags & TypeFlags.NumberLike)
                ) {
                  stageInputCompanions.set(stage.span.start.offset, "Number");
                  if (fnName === "inRange") {
                    currentCompanion = "Boolean";
                    currentType = checker.getBooleanType();
                  } else {
                    currentCompanion = "Number";
                    currentType = checker.getNumberType();
                  }
                  continue;
                }
                if (tolerateUnresolvedStages) {
                  currentCompanion = undefined;
                  continue;
                }
                if (fnName === "clamp") {
                  throw new PipelineResolutionError(
                    `clamp is ambiguous for this pipeline; write Math.clamp(...) or DateTime.clamp(...)`,
                    stage.span,
                  );
                }
                const typeStr = checker.typeToString(currentType);
                throw new PipelineResolutionError(
                  `${fnName} requires a proven Number receiver type (received ${typeStr}); write Math.${fnName}(...) explicitly or type the receiver.`,
                  stage.span,
                );
              }
              if (ES_TOOLKIT_MATH_COLLECTION.has(fnName)) {
                if (
                  currentCompanion === "Array" ||
                  checker.isArrayType(currentType) ||
                  checker.isTupleType(currentType) ||
                  /^(?:Readonly)?Array(?:<|$)/.test(
                    checker.typeToString(currentType),
                  )
                ) {
                  stageInputCompanions.set(stage.span.start.offset, "Array");
                  currentCompanion = "Number";
                  currentType = checker.getNumberType();
                  continue;
                }
                if (tolerateUnresolvedStages) {
                  currentCompanion = undefined;
                  continue;
                }
                const typeStr = checker.typeToString(currentType);
                throw new PipelineResolutionError(
                  `${fnName} requires a proven Array receiver type (received ${typeStr}); write Math.${fnName}(...) explicitly or type the receiver.`,
                  stage.span,
                );
              }
              if (ES_TOOLKIT_TIMING_DATA_LAST.has(fnName)) {
                if (isFunctionType(currentType)) {
                  stageInputCompanions.set(stage.span.start.offset, "Function");
                  currentCompanion = undefined;
                  currentType = checker.getAnyType();
                  continue;
                }
                if (tolerateUnresolvedStages) {
                  currentCompanion = undefined;
                  continue;
                }
                throw new PipelineResolutionError(
                  `${fnName} is ambiguous for this pipeline; write Stream.${fnName}(...) or type the receiver as a function`,
                  stage.span,
                );
              }
            }

            // 5. Custom Abstractions (e.g. HttpClient, HttpResponse)
            if (currentCompanion) {
              const sym =
                checker.resolveName(
                  currentCompanion,
                  SymbolFlags.Value | SymbolFlags.Namespace,
                  sourceFile,
                  false,
                ) ??
                checker.resolveName(
                  currentCompanion,
                  SymbolFlags.Type,
                  sourceFile,
                  false,
                );
              if (sym) {
                const symType = checker.getTypeOfSymbolAtLocation(
                  sym,
                  sourceFile,
                );
                const prop =
                  checker.getPropertyOfType(symType, fnName) ??
                  sym.getExports().get(ts.escapeLeadingUnderscores(fnName));
                if (prop) {
                  stageResolutions.set(stage.span.start.offset, {
                    module: currentCompanion,
                    method: fnName,
                  });
                  const propType = checker.getTypeOfSymbolAtLocation(
                    prop,
                    sourceFile,
                  );
                  let ret = propType.getCallSignatures()[0]?.getReturnType();
                  if (ret && ret.getCallSignatures().length > 0) {
                    ret = ret.getCallSignatures()[0].getReturnType();
                  }
                  if (ret) {
                    currentType = ret;
                    currentCompanion = companionForType(ret);
                  }
                  continue;
                }
              }
              if (!isShadowed(stage.span.start.offset, fnName)) {
                if (tolerateUnresolvedStages) {
                  currentCompanion = undefined;
                  continue;
                }
                throw new PipelineResolutionError(
                  `${fnName} cannot be resolved for ${currentCompanion}. Explicit Module.${fnName} qualification is available.`,
                  stage.span,
                );
              }
            }

            // 6. Undefined companion: check candidate ambiguity
            if (!currentCompanion) {
              if (
                fnName === "retry" &&
                stage.kind === "CallExpression" &&
                stage.args.length === 1 &&
                stage.args[0].kind === "RecordExpression"
              ) {
                stageResolutions.set(stage.span.start.offset, {
                  module: "Effect",
                  method: "retry",
                });
                currentCompanion = "Effect";
                continue;
              }
              if (Object.hasOwn(COMPARISON_METHOD_MAP, fnName)) continue;
              const candidates = pipelineCompanionCandidates(fnName);
              if (candidates.length > 1) {
                if (tolerateUnresolvedStages) continue;
                const receiverIsProven =
                  (currentType.flags &
                    (TypeFlags.Any | TypeFlags.Unknown | TypeFlags.Never)) ===
                  0;
                const receiverType = receiverIsProven
                  ? checker.typeToString(currentType)
                  : undefined;
                const members = currentType.isUnionType()
                  ? currentType.getTypes()
                  : [currentType];
                const matched = receiverIsProven
                  ? candidates.filter((candidate) =>
                      members.some(
                        (member) => companionForType(member) === candidate,
                      ),
                    )
                  : [];
                const nullable =
                  receiverIsProven &&
                  /(?:^|[|&(\s])(?:null|undefined)(?:$|[|&)\s])/.test(
                    receiverType ?? "",
                  );
                throw new PipelineResolutionError(
                  ambiguousPipelineStageMessage(fnName, candidates, {
                    receiverType,
                    matched,
                    nullable,
                  }),
                  stage.span,
                );
              } else if (candidates.length === 1) {
                stageResolutions.set(stage.span.start.offset, {
                  module: candidates[0],
                  method: fnName,
                });
                currentCompanion = candidates[0];
                continue;
              }
            }
          } catch (err) {
            if (
              err instanceof PipelineResolutionError &&
              !tolerateUnresolvedStages
            ) {
              pendingDiagnostic ??= err;
              break;
            }
            throw err;
          }
        }

        const bindingInfo = pipelineBindingNames.get(
          pipeline.span.start.offset,
        );
        if (
          bindingInfo &&
          currentCompanion &&
          (currentCompanion in PIPELINE_COMPANION_CATALOG ||
            currentCompanion === "Number" ||
            currentCompanion === "Duration" ||
            currentCompanion === "Struct")
        ) {
          let targetScopeId = bindingInfo.scopeId;
          if (bindingInfo.isAssignment) {
            let sid: number | undefined = bindingInfo.scopeId;
            while (sid !== undefined) {
              if (scopeDeclaredNames.get(sid)?.has(bindingInfo.name)) {
                targetScopeId = sid;
                break;
              }
              sid = scopeParent.get(sid);
            }
          }
          let scopeMap = bindingCompanions.get(targetScopeId);
          if (!scopeMap) {
            scopeMap = new Map();
            bindingCompanions.set(targetScopeId, scopeMap);
          }
          scopeMap.set(bindingInfo.name, currentCompanion as CompanionModule);
        }
      }

      if (!pendingDiagnostic) break;
      let progressScore = stageResolutions.size;
      for (const value of stageInputCompanions.values()) {
        if (value !== "Unknown") progressScore++;
      }
      if (progressScore <= prevProgressScore || pass === 3) {
        throw pendingDiagnostic;
      }
      prevProgressScore = progressScore;
      prevStageResolutions = new Map(stageResolutions);
      const snapshot: PipelineCompanionMap = Object.assign(companions, {
        pipelineCompanions: companions,
        stageResolutions,
        stageInputCompanions,
        bareStageResolutions,
        directCallResolutions,
        constructorCalls,
        schemaCodecMembers,
      });
      prevCompanions = snapshot;
    }

    if (!checkedResult) return emptyResult;
    const { sourceFile, checker } = checkedResult;

    // 2. Process direct calls
    const directCalls = collectDirectCalls(ast);
    for (const call of directCalls) {
      if (call.callee.kind !== "Identifier") continue;
      const name = call.callee.name;
      const directNode = directCallNodes.get(call.span.start.offset);
      if (!directNode || isShadowed(call.span.start.offset, name)) continue;
      const argType = checker.getTypeAtLocation(directNode.arguments[1]);

      if (Object.hasOwn(COMPARISON_METHOD_MAP, name)) {
        const method = COMPARISON_METHOD_MAP[name];
        if (argType.flags & TypeFlags.NumberLike) {
          directCallResolutions.set(call.span.start.offset, {
            module: "Number",
            method,
            isComparison: true,
          });
          continue;
        }
        if (isDateTimeType(argType)) {
          directCallResolutions.set(call.span.start.offset, {
            module: "DateTime",
            method,
            isComparison: true,
          });
          continue;
        }
        const typeStr = checker.typeToString(argType);
        throw new FunkScriptError(
          `comparison '${name}' is only available for supported ordered types (Number, DateTime); this operand has type ${typeStr}. Use Order.isLessThan(...) or an explicit domain Order. See docs/syntax.md#42-equality-and-comparisons.`,
          call.span,
        );
      }

      const comp = companionForType(argType);
      if (comp) {
        const sym = checker.resolveName(
          comp,
          SymbolFlags.Value | SymbolFlags.Namespace,
          sourceFile,
          false,
        );
        if (sym) {
          const symType = checker.getTypeOfSymbolAtLocation(sym, sourceFile);
          const prop =
            checker.getPropertyOfType(symType, name) ??
            sym.getExports().get(ts.escapeLeadingUnderscores(name));
          if (prop) {
            directCallResolutions.set(call.span.start.offset, {
              module: comp,
              method: name,
            });
          }
        }
      }
    }

    for (const [offset, node] of callCalleeNodes) {
      const type = checker.getTypeAtLocation(node.arguments[1]);
      if (type.flags & (TypeFlags.Any | TypeFlags.Unknown | TypeFlags.Never))
        continue;
      if (
        type.getConstructSignatures().length > 0 &&
        type.getCallSignatures().length === 0
      ) {
        constructorCalls.add(offset);
      }
    }

    const result = companions as Map<number, PipelineCompanionModule> & {
      pipelineCompanions: ReadonlyMap<number, PipelineCompanionModule>;
      stageResolutions: ReadonlyMap<number, StageResolution>;
      stageInputCompanions: ReadonlyMap<number, string>;
      bareStageResolutions: ReadonlyMap<number, StageResolution>;
      directCallResolutions: ReadonlyMap<number, StageResolution>;
      constructorCalls: ReadonlySet<number>;
      schemaCodecMembers: ReadonlySet<number>;
    };
    result.pipelineCompanions = companions;
    result.stageResolutions = stageResolutions;
    result.stageInputCompanions = stageInputCompanions;
    result.bareStageResolutions = bareStageResolutions;
    result.directCallResolutions = directCallResolutions;
    result.constructorCalls = constructorCalls;
    result.schemaCodecMembers = schemaCodecMembers;
    return result;
  } finally {
    probe.close();
  }
}
