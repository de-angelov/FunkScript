import type {
  BindingDeclaration,
  Expression,
  CallExpression,
  MemberExpression,
  RecordExpression,
  RecordEntry,
  TypeNode,
} from "../ast/types.js";
import {
  codecMethods,
  PIPELINE_COMPANION_CATALOG,
  pipelineCompanionCandidates,
  type PipelineCompanionModule,
} from "./pipeline-catalog.js";

export const STRING_COMPANION_METHODS = new Set([
  ...PIPELINE_COMPANION_CATALOG.String,
  "lines",
]);

export interface StageResolution {
  module: string;
  method?: string | undefined;
  isComparison?: boolean | undefined;
}

export type CompanionModule =
  | PipelineCompanionModule
  | "Number"
  | "Duration"
  | "Struct"
  | "DateTime"
  | "Boolean"
  | "Function";

export const COMPARISON_METHOD_MAP: Readonly<Record<string, string>> = {
  isLessThan: "isLessThan",
  isLessThanOrEqualTo: "isLessThanOrEqualTo",
  isGreaterThan: "isGreaterThan",
  isGreaterThanOrEqualTo: "isGreaterThanOrEqualTo",
  between: "between",
};

export const NUMBER_COMPANION_METHODS = new Set([
  ...Object.keys(COMPARISON_METHOD_MAP),
  "increment",
  "decrement",
]);

export const DURATION_COMPANION_METHODS = new Set([
  "seconds",
  "millis",
  "minutes",
  "hours",
  "days",
]);

export const STRUCT_COMPANION_METHODS = new Set(["pick", "omit"]);

export const ES_TOOLKIT_STRING_METHODS = new Set([
  "slug",
  "camelCase",
  "snakeCase",
  "kebabCase",
  "pascalCase",
  "constantCase",
  "capitalize",
  "lowerCase",
  "upperCase",
  "deburr",
  "words",
]);

export const ES_TOOLKIT_MATH_DATA_LAST = new Set(["clamp", "round", "inRange"]);

export const ES_TOOLKIT_MATH_COLLECTION = new Set(["sum", "mean", "median"]);

export const ES_TOOLKIT_TIMING_DATA_LAST = new Set(["debounce", "throttle"]);

export const ES_TOOLKIT_DATA_LAST_CALLS = new Set([
  ...ES_TOOLKIT_MATH_DATA_LAST,
  ...ES_TOOLKIT_TIMING_DATA_LAST,
]);

export const ES_TOOLKIT_METHODS = new Set([
  ...ES_TOOLKIT_STRING_METHODS,
  ...ES_TOOLKIT_MATH_DATA_LAST,
  ...ES_TOOLKIT_MATH_COLLECTION,
  ...ES_TOOLKIT_TIMING_DATA_LAST,
]);

/** Translate FunkScript stage names to their Effect companion operations. */
function companionOperationName(name: string): string {
  if (name === "lines") return "linesIterator";
  if (name === "decode") return "decodeUnknownEffect";
  return name;
}

function moduleMember(
  module: string,
  method: string,
  span: Expression["span"],
): MemberExpression {
  return {
    kind: "MemberExpression",
    object: { kind: "UpperIdentifier", name: module, span },
    property: { kind: "Identifier", name: method, span },
    span,
  };
}

export function isPipelineRunner(
  name: string | undefined,
): name is "runPromise" | "runSync" {
  return name === "runPromise" || name === "runSync";
}

function bareStageName(stage: Expression): string | undefined {
  if (stage.kind === "Identifier") return stage.name;
  if (stage.kind === "CallExpression" && stage.callee.kind === "Identifier")
    return stage.callee.name;
  return undefined;
}

const AMBIGUITY_EXAMPLE_ORDER = [
  "Array",
  "Effect",
  "Option",
  "Result",
  "Stream",
  "Layer",
  "Chunk",
  "Schedule",
  "Record",
  "HashMap",
  "HashSet",
  "Config",
  "Cause",
  "Exit",
];

function ambiguousExampleList(
  name: string,
  candidates: readonly string[],
): string {
  const ordered = [
    ...AMBIGUITY_EXAMPLE_ORDER.filter((module) => candidates.includes(module)),
    ...candidates.filter((module) => !AMBIGUITY_EXAMPLE_ORDER.includes(module)),
  ].slice(0, 3);
  const written = ordered.map((module) => `${module}.${name}(...)`);
  if (written.length <= 1) return written.join("");
  if (written.length === 2) return `${written[0]} or ${written[1]}`;
  return `${written[0]}, ${written[1]}, or ${written[2]}`;
}

export interface AmbiguousPipelineHints {
  receiverType?: string | undefined;
  matched?: readonly string[] | undefined;
  nullable?: boolean | undefined;
}

export function ambiguousPipelineStageMessage(
  name: string,
  candidates: readonly string[],
  hints: AmbiguousPipelineHints = {},
): string {
  const matched = (hints.matched ?? []).filter((module) =>
    candidates.includes(module),
  );
  if (matched.length > 0) {
    const receiver = hints.receiverType
      ? `the receiver type ${hints.receiverType} matches ${matched.join(" or ")}`
      : `the receiver matches ${matched.join(" or ")}`;
    const lift =
      hints.nullable && matched.includes("Option")
        ? " (or lift nullable JS values with fromNullishOr(...) first)"
        : "";
    const qualified = matched
      .map((module) => `${module}.${name}(...)`)
      .join(" or ");
    return `${name} is ambiguous for this pipeline; ${receiver}. Write ${qualified} explicitly or narrow the receiver${lift}.`;
  }
  const receiver = hints.receiverType
    ? `the receiver type ${hints.receiverType} does not match a unique companion`
    : "the receiver type does not prove a companion";
  return `${name} is ambiguous for this pipeline; ${receiver}. Type or decode the receiver, or write a qualified stage such as ${ambiguousExampleList(name, candidates)}.`;
}

export class PipelineResolutionError extends Error {
  constructor(
    message: string,
    readonly span: Expression["span"],
  ) {
    super(message);
    this.name = "PipelineResolutionError";
  }
}

interface PipelineResolutionContext {
  bindings: ReadonlyMap<string, BindingDeclaration>;
  pipelineCompanions?:
    | (ReadonlyMap<number, PipelineCompanionModule> & {
        readonly stageInputCompanions?: ReadonlyMap<number, string>;
      })
    | undefined;
  allowAmbiguousPipeline?: boolean | undefined;
  sourceType(source: Expression): TypeNode | undefined;
  isLocalName(name: string): boolean;
  isEffectModule(name: string): boolean;
  isUserBinding(name: string, siteOffset?: number): boolean;
  effectImports: Set<string>;
  esToolkitImports: Set<string>;
  requireEffect(siteOffset?: number): string;
  qualifiedToolkitName(name: string, siteOffset?: number): string;
}

function isEsToolkitCompanionMatch(
  name: string,
  stageCompanion?: CompanionModule,
): boolean {
  if (ES_TOOLKIT_STRING_METHODS.has(name)) {
    return stageCompanion === "String";
  }
  if (ES_TOOLKIT_MATH_DATA_LAST.has(name)) {
    return stageCompanion === "Number";
  }
  if (ES_TOOLKIT_MATH_COLLECTION.has(name)) {
    return stageCompanion === "Array";
  }
  if (ES_TOOLKIT_TIMING_DATA_LAST.has(name)) {
    return stageCompanion === "Function";
  }
  return false;
}

function isKnownCompanionModule(name: string): name is CompanionModule {
  return (
    name in PIPELINE_COMPANION_CATALOG ||
    name === "Number" ||
    name === "Duration" ||
    name === "Struct" ||
    name === "DateTime" ||
    name === "Boolean"
  );
}

/** Resolves pipeline stages and records the imports required by their lowering. */
export class PipelineResolver {
  constructor(private readonly context: PipelineResolutionContext) {}

  private getStageCompanion(
    stage: Expression,
    preferredCompanion?: CompanionModule,
  ): CompanionModule | undefined {
    const stageCompanion =
      this.context.pipelineCompanions?.stageInputCompanions?.get(
        stage.span.start.offset,
      );
    if (stageCompanion !== undefined) {
      return stageCompanion === "Unknown"
        ? undefined
        : (stageCompanion as CompanionModule);
    }
    return preferredCompanion;
  }

  private applyEsToolkitStage(stage: Expression, name: string): Expression {
    this.context.esToolkitImports.add(name);
    if (stage.kind === "CallExpression") {
      if (stage.args.length === 0) {
        return stage.callee;
      }
      if (ES_TOOLKIT_DATA_LAST_CALLS.has(name) && !this.hasPlaceholder(stage)) {
        return {
          ...stage,
          args: [{ kind: "Placeholder", span: stage.span }, ...stage.args],
        };
      }
    }
    return stage;
  }

  public inferPipelineCompanion(
    source: Expression,
    seen = new Set<string>(),
  ): CompanionModule | undefined {
    const inferred = this.context.pipelineCompanions?.get(
      source.span.start.offset,
    );
    if (inferred) return inferred;
    if (source.kind === "ArrayExpression") return "Array";
    if (source.kind === "StringLiteral" || source.kind === "TemplateLiteral")
      return "String";
    if (source.kind === "NumberLiteral") return "Number";
    if (source.kind === "BooleanLiteral") return "Boolean";
    if (source.kind === "RecordExpression") return "Record";
    if (source.kind === "FunctionExpression") return "Function";
    if (
      source.kind === "EffectBlockExpression" ||
      source.kind === "JsExpression"
    )
      return "Effect";
    const type = this.context.sourceType(source);
    if (type?.kind === "EffectTypeNode") return "Effect";
    if (type?.kind === "ArrayTypeNode") return "Array";
    if (type?.kind === "RecordTypeNode") return "Record";
    if (type?.kind === "FunctionTypeNode") return "Function";
    if (type?.kind === "TypeReferenceNode") {
      const module = type.name.name;
      if (module === "ReadonlyArray") return "Array";
      if (isKnownCompanionModule(module)) return module;
    }
    const symbol = source.kind === "CallExpression" ? source.callee : source;
    if (
      symbol.kind === "Identifier" &&
      !this.context.isLocalName(symbol.name) &&
      !seen.has(symbol.name)
    ) {
      const init = this.context.bindings.get(symbol.name)?.init;
      if (init) {
        seen.add(symbol.name);
        if (source.kind !== "CallExpression")
          return this.inferPipelineCompanion(init, seen);
        if (
          init.kind === "FunctionExpression" &&
          init.params.length === 0 &&
          init.body.kind !== "BlockStatement"
        ) {
          return this.inferPipelineCompanion(init.body, seen);
        }
      }
    }
    const member = source.kind === "CallExpression" ? source.callee : source;
    if (
      member.kind === "MemberExpression" &&
      member.object.kind === "UpperIdentifier"
    ) {
      const module = member.object.name;
      if (isKnownCompanionModule(module)) return module;
    }
    return undefined;
  }

  public hasPlaceholder(expr: Expression): boolean {
    switch (expr.kind) {
      case "Placeholder":
        return true;
      case "BinaryExpression":
        return (
          this.hasPlaceholder(expr.left) || this.hasPlaceholder(expr.right)
        );
      case "UnaryExpression":
        return this.hasPlaceholder(expr.argument);
      case "CallExpression":
        return (
          this.hasPlaceholder(expr.callee) ||
          expr.args.some((a) => this.hasPlaceholder(a))
        );
      case "ServiceLayerExpression":
        return (
          expr.implementation.kind === "RecordExpression" &&
          this.hasPlaceholder(expr.implementation)
        );
      case "MemberExpression":
        return this.hasPlaceholder(expr.object);
      case "IndexExpression":
        return (
          this.hasPlaceholder(expr.object) || this.hasPlaceholder(expr.index)
        );
      case "RecordExpression":
        return expr.entries.some((e) => {
          if (e.kind === "SpreadEntry") return this.hasPlaceholder(e.argument);
          if (e.kind === "FieldEntry") return this.hasPlaceholder(e.value);
          if (e.kind === "DotPathEntry") return this.hasPlaceholder(e.value);
          return false;
        });
      case "ArrayExpression":
        return expr.elements.some((e) => this.hasPlaceholder(e));
      case "PipelineExpression":
        return (
          this.hasPlaceholder(expr.left) || this.hasPlaceholder(expr.right)
        );
      case "JsExpression":
        return this.hasPlaceholder(expr.expression);
      case "SpreadElement":
        return this.hasPlaceholder(expr.argument);
      case "TemplateLiteral":
        return expr.parts.some(
          (p) =>
            p.kind === "StringInterpolationPart" &&
            this.hasPlaceholder(p.expression),
        );
      case "TaggedTemplateExpression":
        return (
          this.hasPlaceholder(expr.tag) ||
          expr.template.parts.some(
            (p) =>
              p.kind === "StringInterpolationPart" &&
              this.hasPlaceholder(p.expression),
          )
        );
      default:
        return false;
    }
  }

  private lowerRetry(
    stage: CallExpression,
    record: RecordExpression,
  ): CallExpression {
    const entries: RecordEntry[] = [];
    const options = new Map<string, Expression>();
    for (const entry of record.entries) {
      if (entry.kind !== "FieldEntry" && entry.kind !== "ShorthandEntry") {
        entries.push(entry);
        continue;
      }
      const key = entry.key.name;
      if (key === "max") {
        throw new PipelineResolutionError(
          "The retry option 'max' was removed. Use 'times' instead.",
          entry.span,
        );
      }
      if (options.has(key)) {
        throw new PipelineResolutionError(
          `Duplicate retry option '${key}'.`,
          entry.span,
        );
      }
      options.set(key, entry.kind === "FieldEntry" ? entry.value : entry.key);
      if (key !== "backoff" && key !== "jitter") entries.push(entry);
    }
    const backoff = options.get("backoff");
    const jitter = options.get("jitter");
    if (jitter && !backoff) {
      throw new PipelineResolutionError(
        "The retry option 'jitter' requires 'backoff'.",
        jitter.span,
      );
    }
    if (!backoff) return stage;
    if (options.has("schedule")) {
      throw new PipelineResolutionError(
        "Use either 'backoff' or 'schedule' for retry.",
        backoff.span,
      );
    }
    if (jitter && jitter.kind !== "BooleanLiteral") {
      throw new PipelineResolutionError(
        "Retry jitter must be a literal true or false.",
        jitter.span,
      );
    }
    this.context.effectImports.add("Schedule");
    const schedule = (method: string, arg: Expression): CallExpression => ({
      kind: "CallExpression",
      callee: moduleMember("Schedule", method, stage.span),
      args: [arg],
      span: stage.span,
    });
    const exponential = schedule("exponential", backoff);
    const value =
      jitter?.value === false ? exponential : schedule("jittered", exponential);
    entries.unshift({
      kind: "FieldEntry",
      key: { kind: "Identifier", name: "schedule", span: stage.span },
      value,
      span: stage.span,
    });
    return { ...stage, args: [{ ...record, entries }] };
  }

  public resolvePipelineStage(
    stage: Expression,
    preferredCompanion?: CompanionModule,
    resolution?: StageResolution,
  ): Expression {
    const name = bareStageName(stage);
    const userBinding =
      name !== undefined &&
      this.context.isUserBinding(name, stage.span.start.offset);
    if (!userBinding && stage.kind === "Identifier" && name === "js") {
      throw new PipelineResolutionError(
        "The |> js pipeline alias was removed; use |> runPromise instead.",
        stage.span,
      );
    }
    const callee = stage.kind === "CallExpression" ? stage.callee : stage;
    const explicitEffect =
      callee.kind === "MemberExpression" &&
      callee.object.kind === "UpperIdentifier" &&
      callee.object.name === "Effect";
    const operation = explicitEffect
      ? callee.property.name
      : userBinding
        ? undefined
        : name;
    if (isPipelineRunner(operation)) {
      if (stage.kind === "CallExpression" && stage.args.length === 0) {
        throw new PipelineResolutionError(
          `Empty runner calls were removed. Use |> ${explicitEffect ? "Effect." : ""}${operation} instead.`,
          stage.span,
        );
      }
      if (stage.kind === "Identifier")
        resolution = { module: "Effect", method: operation };
    }
    if (
      operation === "retry" &&
      stage.kind === "CallExpression" &&
      stage.args.length === 1 &&
      stage.args[0]?.kind === "RecordExpression" &&
      (explicitEffect || !resolution || resolution.module === "Effect")
    ) {
      const lowered = this.lowerRetry(stage, stage.args[0]);
      if (lowered !== stage) {
        stage = lowered;
        resolution = { module: "Effect", method: "retry" };
      }
    }
    // Use the same qualification and emission for inferred and catalog stages.
    if (name && !resolution) {
      if (stage.kind === "CallExpression" && codecMethods.has(name))
        return stage;
      if (userBinding) {
        // Explicit es-toolkit imports still need data-last placeholder lowering.
        return !this.context.bindings.has(name) && ES_TOOLKIT_METHODS.has(name)
          ? this.applyEsToolkitStage(stage, name)
          : stage;
      }
      const input = this.getStageCompanion(stage, preferredCompanion);
      this.assertPipelineStageIsNotAmbiguous(stage, name, input);
      if (isEsToolkitCompanionMatch(name, input))
        return this.applyEsToolkitStage(stage, name);
      const module = this.getCompanionModule(name, input);
      if (module) resolution = { module, method: companionOperationName(name) };
    }
    if (resolution && !userBinding) {
      const { module } = resolution;
      const method = resolution.method ?? name;
      if (method) {
        if (
          module !== "Effect" &&
          (module === "Struct" || this.context.isEffectModule(module))
        )
          this.context.effectImports.add(module);
        const member = moduleMember(
          module === "Effect"
            ? this.context.requireEffect(callee.span.start.offset)
            : module,
          module === "Schema" && method === "decode"
            ? "decodeUnknownEffect"
            : method,
          callee.span,
        );
        if (stage.kind === "CallExpression") {
          if (
            module === "Struct" &&
            STRUCT_COMPANION_METHODS.has(method) &&
            name
          ) {
            return {
              ...stage,
              callee: member,
              args: [
                {
                  kind: "ArrayExpression",
                  elements: stage.args,
                  span: stage.span,
                },
              ],
            };
          }
          return { ...stage, callee: member };
        }
        if (stage.kind === "Identifier" || stage.kind === "UpperIdentifier")
          return member;
      }
    }

    // CallExpression with MemberExpression companion call: Array.map(f), Option.getOrElse(f), etc.
    if (
      stage.kind === "CallExpression" &&
      stage.callee.kind === "MemberExpression"
    ) {
      const obj = stage.callee.object;
      const prop = stage.callee.property;
      if (obj.kind === "UpperIdentifier") {
        const math =
          obj.name === "Math" && ES_TOOLKIT_MATH_DATA_LAST.has(prop.name);
        if (
          math ||
          (obj.name === "String" && ES_TOOLKIT_STRING_METHODS.has(prop.name))
        ) {
          const callee = {
            ...prop,
            name: this.context.qualifiedToolkitName(
              prop.name,
              prop.span.start.offset,
            ),
          };
          if (!stage.args.length) return callee;
          if (math && !this.hasPlaceholder(stage))
            return {
              ...stage,
              callee,
              args: [{ kind: "Placeholder", span: stage.span }, ...stage.args],
            };
          return { ...stage, callee };
        }
        const companion = obj.name as CompanionModule;
        if (this.isCompanionOperation(companion, prop.name)) {
          this.context.effectImports.add(companion);
          if (companion === "Schema" && prop.name === "decode") {
            return {
              ...stage,
              callee: {
                ...stage.callee,
                property: { ...prop, name: "decodeUnknownEffect" },
              },
            };
          }
          if (
            companion === "Struct" &&
            STRUCT_COMPANION_METHODS.has(prop.name) &&
            !(
              stage.args.length === 1 &&
              stage.args[0]?.kind === "ArrayExpression"
            )
          ) {
            return {
              ...stage,
              args: [
                {
                  kind: "ArrayExpression",
                  elements: stage.args,
                  span:
                    stage.args.length > 0 &&
                    stage.args[0] &&
                    stage.args[stage.args.length - 1]
                      ? {
                          start: stage.args[0].span.start,
                          end: stage.args[stage.args.length - 1]!.span.end,
                        }
                      : stage.span,
                },
              ],
            };
          }
        }
      }
    }

    // Bare MemberExpression in pipeline: String.camelCase, Math.round, etc.
    if (
      stage.kind === "MemberExpression" &&
      stage.object.kind === "UpperIdentifier"
    ) {
      const { object, property } = stage;
      if (
        (object.name === "String" &&
          ES_TOOLKIT_STRING_METHODS.has(property.name)) ||
        (object.name === "Math" &&
          (ES_TOOLKIT_MATH_DATA_LAST.has(property.name) ||
            ES_TOOLKIT_MATH_COLLECTION.has(property.name)))
      ) {
        return {
          ...property,
          name: this.context.qualifiedToolkitName(
            property.name,
            property.span.start.offset,
          ),
        };
      }
    }

    return stage;
  }

  private getCompanionModule(
    name: string,
    preferredCompanion?: CompanionModule,
  ): CompanionModule | undefined {
    if (STRUCT_COMPANION_METHODS.has(name)) {
      return preferredCompanion === "Struct" || preferredCompanion === "Record"
        ? "Struct"
        : undefined;
    }
    if (DURATION_COMPANION_METHODS.has(name)) {
      return preferredCompanion === "Number" ? "Duration" : undefined;
    }
    if (
      preferredCompanion &&
      this.isCompanionOperation(preferredCompanion, name)
    ) {
      return preferredCompanion;
    }
    if (NUMBER_COMPANION_METHODS.has(name)) {
      return undefined;
    }
    if (ES_TOOLKIT_METHODS.has(name)) {
      return undefined;
    }
    const candidates = pipelineCompanionCandidates(name).filter(
      (module) =>
        module !== "Schema" ||
        name === "decode" ||
        preferredCompanion === "Schema",
    );
    if (
      preferredCompanion &&
      (candidates as readonly string[]).includes(preferredCompanion)
    ) {
      return preferredCompanion;
    }
    if (candidates.length === 1) return candidates[0];
    // The caller turns an ambiguous core companion into a source diagnostic.
    // Keeping the sentinel local avoids silently reintroducing priority order.
    if (candidates.length > 1) return undefined;
    return undefined;
  }

  private isCompanionOperation(
    module: CompanionModule,
    operation: string,
  ): boolean {
    if (module === "Number") return NUMBER_COMPANION_METHODS.has(operation);
    if (module === "Duration") return DURATION_COMPANION_METHODS.has(operation);
    if (module === "Struct") return STRUCT_COMPANION_METHODS.has(operation);
    if (module === "Boolean" || module === "Function") return false;
    if (
      module === "DateTime" &&
      Object.hasOwn(COMPARISON_METHOD_MAP, operation)
    ) {
      return true;
    }
    return PIPELINE_COMPANION_CATALOG[module]?.includes(operation) ?? false;
  }

  private assertPipelineStageIsNotAmbiguous(
    stage: Expression,
    name: string,
    stageCompanion?: CompanionModule,
  ): void {
    if (this.context.allowAmbiguousPipeline) return;
    if (
      name === "js" ||
      isPipelineRunner(name) ||
      codecMethods.has(name) ||
      (name === "retry" &&
        stage.kind === "CallExpression" &&
        stage.args.length === 1 &&
        stage.args[0]?.kind === "RecordExpression")
    )
      return;

    if (STRUCT_COMPANION_METHODS.has(name)) {
      if (stageCompanion !== "Struct" && stageCompanion !== "Record") {
        throw new PipelineResolutionError(
          `${name} requires a proven record or Struct receiver type; write Struct.${name}(...) explicitly or type the receiver.`,
          stage.span,
        );
      }
      return;
    }

    if (DURATION_COMPANION_METHODS.has(name)) {
      if (stageCompanion !== "Number") {
        throw new PipelineResolutionError(
          `${name} requires a proven Number receiver type; write Duration.${name}(...) explicitly or type the receiver.`,
          stage.span,
        );
      }
      return;
    }

    if (NUMBER_COMPANION_METHODS.has(name)) {
      if (
        stageCompanion === "Number" ||
        (stageCompanion === "DateTime" &&
          Object.hasOwn(COMPARISON_METHOD_MAP, name))
      ) {
        return;
      }
      if (Object.hasOwn(COMPARISON_METHOD_MAP, name)) {
        throw new PipelineResolutionError(
          `${name} is ambiguous for this pipeline; write Number.${name}(...) or DateTime.${name}(...)`,
          stage.span,
        );
      }
      throw new PipelineResolutionError(
        `${name} requires a proven Number receiver type; write Number.${name}(...) explicitly or type the receiver.`,
        stage.span,
      );
    }

    if (ES_TOOLKIT_METHODS.has(name)) {
      if (isEsToolkitCompanionMatch(name, stageCompanion)) return;
      if (name === "clamp" && stageCompanion === "DateTime") return;
      if (
        (name === "debounce" || name === "throttle") &&
        stageCompanion === "Stream"
      )
        return;
      if (name === "clamp") {
        throw new PipelineResolutionError(
          `${name} is ambiguous for this pipeline; write Math.clamp(...) or DateTime.clamp(...)`,
          stage.span,
        );
      }
      if (name === "debounce" || name === "throttle") {
        throw new PipelineResolutionError(
          `${name} is ambiguous for this pipeline; write Stream.${name}(...) or type the receiver as a function`,
          stage.span,
        );
      }
      const expected = ES_TOOLKIT_STRING_METHODS.has(name)
        ? "String"
        : ES_TOOLKIT_MATH_COLLECTION.has(name)
          ? "Array"
          : "Number";
      throw new PipelineResolutionError(
        `${name} requires a proven ${expected} receiver type; type the receiver or qualify explicitly.`,
        stage.span,
      );
    }

    if (stageCompanion) return;
    const candidates = pipelineCompanionCandidates(name);
    if (candidates.length > 1) {
      throw new PipelineResolutionError(
        ambiguousPipelineStageMessage(name, candidates),
        stage.span,
      );
    }
  }
}
