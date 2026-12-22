import type {
  BindingDeclaration,
  Expression,
  Identifier,
  RecordEntry,
  TypeNode,
} from "../../ast/types.js";
import {
  PIPELINE_COMPANION_CATALOG,
  pipelineCompanionCandidates,
  type PipelineCompanionModule,
} from "./catalog.js";

export const STRING_COMPANION_METHODS = new Set([
  ...PIPELINE_COMPANION_CATALOG.String,
  "lines",
]);

export type CompanionModule =
  | PipelineCompanionModule
  | "Number"
  | "Duration"
  | "Struct"
  | "DateTime"
  | "Boolean"
  | "Function";

export const NUMBER_COMPANION_METHODS = new Set([
  "isGreaterThan",
  "isGreaterThanOrEqualTo",
  "isLessThan",
  "isLessThanOrEqualTo",
  "greaterThan",
  "greaterThanOrEqualTo",
  "lessThan",
  "lessThanOrEqualTo",
  "between",
  "increment",
  "decrement",
]);

export const COMPARISON_METHOD_MAP: Readonly<Record<string, string>> = {
  lessThan: "isLessThan",
  lessThanOrEqualTo: "isLessThanOrEqualTo",
  greaterThan: "isGreaterThan",
  greaterThanOrEqualTo: "isGreaterThanOrEqualTo",
  between: "between",
  isLessThan: "isLessThan",
  isLessThanOrEqualTo: "isLessThanOrEqualTo",
  isGreaterThan: "isGreaterThan",
  isGreaterThanOrEqualTo: "isGreaterThanOrEqualTo",
};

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
function companionOperationName(
  name: string,
  companion: CompanionModule,
): string {
  if (name === "lines") return "linesIterator";
  if (name === "decode") return "decodeUnknown";
  if (
    (companion === "Number" || companion === "DateTime") &&
    name in COMPARISON_METHOD_MAP
  )
    return COMPARISON_METHOD_MAP[name];
  return name;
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
  receiverType?: string;
  matched?: readonly string[];
  nullable?: boolean;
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
  pipelineCompanions?: ReadonlyMap<number, PipelineCompanionModule> & {
    readonly stageInputCompanions?: ReadonlyMap<number, string>;
  };
  allowAmbiguousPipeline?: boolean;
  sourceType(source: Expression): TypeNode | undefined;
  isLocalName(name: string): boolean;
  isUserBinding(name: string): boolean;
  effectImports: Set<string>;
  esToolkitImports: Set<string>;
  requireDecodeUnknown(): void;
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

  public resolvePipelineStage(
    stage: Expression,
    preferredCompanion?: CompanionModule,
  ): Expression {
    // 0. 'runPromise' / 'runSync' pipeline stage:
    //    eff |> runPromise => pipe(eff, Effect.runPromise)
    //    eff |> runSync => pipe(eff, Effect.runSync)
    if (stage.kind === "Identifier" && stage.name === "js") {
      throw new PipelineResolutionError(
        "The |> js pipeline alias was removed; use |> runPromise instead.",
        stage.span,
      );
    }
    const isRunnerIdentifier =
      stage.kind === "Identifier" &&
      (stage.name === "runPromise" || stage.name === "runSync");

    const isRunnerCall =
      stage.kind === "CallExpression" &&
      stage.callee.kind === "Identifier" &&
      (stage.callee.name === "runPromise" || stage.callee.name === "runSync") &&
      stage.args.length === 0;

    if (isRunnerIdentifier || isRunnerCall) {
      const runnerName =
        stage.kind === "Identifier"
          ? stage.name
          : (stage.callee as Identifier).name;
      this.context.effectImports.add("Effect");
      return {
        kind: "MemberExpression",
        object: { kind: "UpperIdentifier", name: "Effect", span: stage.span },
        property: { kind: "Identifier", name: runnerName, span: stage.span },
        span: stage.span,
      };
    }

    // 0b. 'retry({ backoff, max, jitter? })' with jittered exponential backoff default
    const isRetryCall =
      stage.kind === "CallExpression" &&
      ((stage.callee.kind === "Identifier" && stage.callee.name === "retry") ||
        (stage.callee.kind === "MemberExpression" &&
          stage.callee.object.kind === "UpperIdentifier" &&
          stage.callee.object.name === "Effect" &&
          stage.callee.property.name === "retry"));

    if (
      isRetryCall &&
      stage.kind === "CallExpression" &&
      stage.args.length === 1 &&
      stage.args[0].kind === "RecordExpression"
    ) {
      const record = stage.args[0];
      let backoffExpr: Expression | undefined;
      let maxExpr: Expression | undefined;
      let jitterExpr: Expression | undefined;
      const otherEntries: RecordEntry[] = [];

      for (const entry of record.entries) {
        if (entry.kind === "FieldEntry") {
          if (entry.key.name === "backoff") {
            backoffExpr = entry.value;
          } else if (entry.key.name === "max" || entry.key.name === "times") {
            maxExpr = entry.value;
          } else if (entry.key.name === "jitter") {
            jitterExpr = entry.value;
          } else {
            otherEntries.push(entry);
          }
        } else {
          otherEntries.push(entry);
        }
      }

      if (backoffExpr) {
        this.context.effectImports.add("Effect");
        this.context.effectImports.add("Schedule");

        const isJitterDisabled =
          jitterExpr?.kind === "BooleanLiteral" && jitterExpr.value === false;

        let scheduleExpr: Expression = {
          kind: "CallExpression",
          callee: {
            kind: "MemberExpression",
            object: {
              kind: "UpperIdentifier",
              name: "Schedule",
              span: stage.span,
            },
            property: {
              kind: "Identifier",
              name: "exponential",
              span: stage.span,
            },
            span: stage.span,
          },
          args: [backoffExpr],
          span: stage.span,
        };

        if (!isJitterDisabled) {
          scheduleExpr = {
            kind: "CallExpression",
            callee: {
              kind: "MemberExpression",
              object: {
                kind: "UpperIdentifier",
                name: "Schedule",
                span: stage.span,
              },
              property: {
                kind: "Identifier",
                name: "jittered",
                span: stage.span,
              },
              span: stage.span,
            },
            args: [scheduleExpr],
            span: stage.span,
          };
        }

        const retryEntries: RecordEntry[] = [
          {
            kind: "FieldEntry",
            key: { kind: "Identifier", name: "schedule", span: stage.span },
            value: scheduleExpr,
            span: stage.span,
          },
          ...(maxExpr
            ? [
                {
                  kind: "FieldEntry" as const,
                  key: {
                    kind: "Identifier" as const,
                    name: "times",
                    span: stage.span,
                  },
                  value: maxExpr,
                  span: stage.span,
                },
              ]
            : []),
          ...otherEntries,
        ];

        return {
          kind: "CallExpression",
          callee: {
            kind: "MemberExpression",
            object: {
              kind: "UpperIdentifier",
              name: "Effect",
              span: stage.span,
            },
            property: { kind: "Identifier", name: "retry", span: stage.span },
            span: stage.span,
          },
          args: [
            {
              kind: "RecordExpression",
              entries: retryEntries,
              span: stage.span,
            },
          ],
          span: stage.span,
        };
      }
    }

    const stageCompanion = this.getStageCompanion(stage, preferredCompanion);

    // 1. Bare CallExpression: reduce(acc, f), map(f), lessThanOrEqualTo(0), orDie()
    if (stage.kind === "CallExpression" && stage.callee.kind === "Identifier") {
      const name = stage.callee.name;
      if (
        name === "decodeJson" ||
        name === "decodeJsonSync" ||
        name === "encodeJson" ||
        name === "encodeJsonSync"
      ) {
        return stage;
      }
      if (!this.context.isUserBinding(name)) {
        if (isEsToolkitCompanionMatch(name, stageCompanion)) {
          return this.applyEsToolkitStage(stage, name);
        }
        const companion = this.getCompanionModule(name, stageCompanion);
        if (companion) {
          this.context.effectImports.add(companion);
          if (companion === "Schema" && name === "decode") {
            this.context.requireDecodeUnknown();
          }
          return {
            ...stage,
            args:
              companion === "Struct" && STRUCT_COMPANION_METHODS.has(name)
                ? [
                    {
                      kind: "ArrayExpression",
                      elements: stage.args,
                      span: stage.span,
                    },
                  ]
                : stage.args,
            callee: {
              kind: "MemberExpression",
              object: {
                kind: "UpperIdentifier",
                name: companion,
                span: stage.callee.span,
              },
              property: {
                ...stage.callee,
                name: companionOperationName(name, companion),
              },
              span: stage.callee.span,
            },
          };
        }
      }
      // Explicitly imported es-toolkit bindings still receive data-last placeholder lowering.
      if (
        this.context.isUserBinding(name) &&
        !this.context.bindings.has(name) &&
        ES_TOOLKIT_METHODS.has(name)
      ) {
        return this.applyEsToolkitStage(stage, name);
      }
    }

    // 1b. CallExpression with MemberExpression companion call: Array.map(f), Option.getOrElse(f), etc.
    if (
      stage.kind === "CallExpression" &&
      stage.callee.kind === "MemberExpression"
    ) {
      const obj = stage.callee.object;
      const prop = stage.callee.property;
      if (obj.kind === "UpperIdentifier") {
        if (obj.name === "Math" && ES_TOOLKIT_MATH_DATA_LAST.has(prop.name)) {
          this.context.esToolkitImports.add(prop.name);
          if (stage.args.length === 0) {
            return prop;
          }
          if (!this.hasPlaceholder(stage)) {
            return {
              ...stage,
              callee: prop,
              args: [{ kind: "Placeholder", span: stage.span }, ...stage.args],
            };
          }
          return { ...stage, callee: prop };
        }
        if (obj.name === "String" && ES_TOOLKIT_STRING_METHODS.has(prop.name)) {
          this.context.esToolkitImports.add(prop.name);
          return stage.args.length === 0 ? prop : { ...stage, callee: prop };
        }
        const companion = obj.name as CompanionModule;
        if (this.isCompanionOperation(companion, prop.name)) {
          this.context.effectImports.add(companion);
          if (companion === "Schema" && prop.name === "decode") {
            this.context.requireDecodeUnknown();
            return {
              ...stage,
              callee: {
                ...stage.callee,
                property: { ...prop, name: "decodeUnknown" },
              },
            };
          }
          if (
            companion === "Struct" &&
            STRUCT_COMPANION_METHODS.has(prop.name) &&
            !(
              stage.args.length === 1 &&
              stage.args[0].kind === "ArrayExpression"
            )
          ) {
            return {
              ...stage,
              args: [
                {
                  kind: "ArrayExpression",
                  elements: stage.args,
                  span:
                    stage.args.length > 0
                      ? {
                          start: stage.args[0].span.start,
                          end: stage.args[stage.args.length - 1].span.end,
                        }
                      : stage.span,
                },
              ],
            };
          }
        }
      }
    }

    // 2. Bare Identifier in pipeline: orDie, length, etc.
    if (stage.kind === "Identifier") {
      const name = stage.name;
      if (!this.context.isUserBinding(name)) {
        if (isEsToolkitCompanionMatch(name, stageCompanion)) {
          return this.applyEsToolkitStage(stage, name);
        }
        const companion = this.getCompanionModule(name, stageCompanion);
        if (companion) {
          this.context.effectImports.add(companion);
          return {
            kind: "MemberExpression",
            object: {
              kind: "UpperIdentifier",
              name: companion,
              span: stage.span,
            },
            property: {
              ...stage,
              name: name === "lines" ? "linesIterator" : name,
            },
            span: stage.span,
          };
        }
      }
      if (
        this.context.isUserBinding(name) &&
        !this.context.bindings.has(name) &&
        ES_TOOLKIT_METHODS.has(name)
      ) {
        return this.applyEsToolkitStage(stage, name);
      }
    }

    // 2b. Bare MemberExpression in pipeline: String.camelCase, Math.round, etc.
    if (
      stage.kind === "MemberExpression" &&
      stage.object.kind === "UpperIdentifier"
    ) {
      if (
        stage.object.name === "String" &&
        ES_TOOLKIT_STRING_METHODS.has(stage.property.name)
      ) {
        this.context.esToolkitImports.add(stage.property.name);
        return stage.property;
      }
      if (
        stage.object.name === "Math" &&
        (ES_TOOLKIT_MATH_DATA_LAST.has(stage.property.name) ||
          ES_TOOLKIT_MATH_COLLECTION.has(stage.property.name))
      ) {
        this.context.esToolkitImports.add(stage.property.name);
        return stage.property;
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
    if (NUMBER_COMPANION_METHODS.has(name) || name in COMPARISON_METHOD_MAP) {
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
    if (module === "DateTime" && operation in COMPARISON_METHOD_MAP) {
      return true;
    }
    return PIPELINE_COMPANION_CATALOG[module]?.includes(operation) ?? false;
  }

  public assertPipelineStageIsNotAmbiguous(
    stage: Expression,
    preferredCompanion?: CompanionModule,
  ): void {
    if (this.context.allowAmbiguousPipeline) return;
    const name = bareStageName(stage);
    if (!name) return;
    if (
      name === "js" ||
      name === "runPromise" ||
      name === "runSync" ||
      name === "decodeJson" ||
      name === "decodeJsonSync" ||
      name === "encodeJson" ||
      name === "encodeJsonSync" ||
      (name === "retry" &&
        stage.kind === "CallExpression" &&
        stage.args.length === 1 &&
        stage.args[0].kind === "RecordExpression")
    )
      return;
    if (this.context.isUserBinding(name)) return;

    const stageCompanion = this.getStageCompanion(stage, preferredCompanion);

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

    if (NUMBER_COMPANION_METHODS.has(name) || name in COMPARISON_METHOD_MAP) {
      if (
        stageCompanion === "Number" ||
        (stageCompanion === "DateTime" && name in COMPARISON_METHOD_MAP)
      ) {
        return;
      }
      if (name in COMPARISON_METHOD_MAP) {
        const numMethod = companionOperationName(name, "Number");
        const dtMethod = companionOperationName(name, "DateTime");
        throw new PipelineResolutionError(
          `${name} is ambiguous for this pipeline; write Number.${numMethod}(...) or DateTime.${dtMethod}(...)`,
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
