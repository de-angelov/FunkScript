import { unrollPipeline } from "./collection.js";
import type { analyzePipelineScopes } from "./scopes.js";
import { classifyTypes } from "./type-inference.js";
import * as ts from "typescript71/ast";
import {
  SymbolFlags,
  TypeFlags,
  type Checker,
  type Symbol as TypeScriptSymbol,
  type Type,
} from "typescript71/sync";
import { type Expression, type PipelineExpression } from "../../ast/types.js";
import {
  COMPARISON_METHOD_MAP,
  ES_TOOLKIT_MATH_COLLECTION,
  ES_TOOLKIT_MATH_DATA_LAST,
  ES_TOOLKIT_METHODS,
  ES_TOOLKIT_STRING_METHODS,
  ES_TOOLKIT_TIMING_DATA_LAST,
  PipelineResolutionError,
} from "../../semantic/pipeline-resolution.js";
import {
  isPipelineRunner,
  DURATION_COMPANION_METHODS,
  NUMBER_COMPANION_METHODS,
  STRING_COMPANION_METHODS,
  STRUCT_COMPANION_METHODS,
  ambiguousPipelineStageMessage,
} from "../../semantic/pipeline-resolution.js";
import {
  type PipelineCompanionModule,
  codecMethods,
  PIPELINE_COMPANION_CATALOG,
  pipelineCompanionCandidates,
} from "../../semantic/pipeline-catalog.js";
import type { indexProbe } from "./probe-source.js";
import type { createResult } from "./companions.js";
export function inferStages(
  pipelines: readonly PipelineExpression[],
  scopes: ReturnType<typeof analyzePipelineScopes>,
  nodes: ReturnType<typeof indexProbe>,
  result: ReturnType<typeof createResult>,
  checker: Checker,
  sourceFile: ts.SourceFile,
  tolerateUnresolvedStages: boolean,
) {
  const { schemaNames, isShadowed, lookupBindingCompanion, recordBinding } =
    scopes;
  const { pipelineSourceNodes, pipelineStageNodes } = nodes;
  const {
    pipelineCompanions: companions,
    stageResolutions,
    stageInputCompanions,
    bareStageResolutions,
  } = result;
  const {
    isDateTimeType,
    companionForType,
    isSchemaType,
    isFunctionType,
    isRecordOrStructType,
  } = classifyTypes(checker, sourceFile);
  let pendingDiagnostic: PipelineResolutionError | undefined;

  function companionProperty(sym: TypeScriptSymbol, fnName: string) {
    const symType = checker.getTypeOfSymbolAtLocation(sym, sourceFile);
    return (
      checker.getPropertyOfType(symType, fnName) ??
      sym.getExports().get(ts.escapeLeadingUnderscores(fnName))
    );
  }

  function stageReturnType(prop: TypeScriptSymbol) {
    const type = checker.getTypeOfSymbolAtLocation(prop, sourceFile);
    const resultType = type.getCallSignatures()[0]?.getReturnType();
    // A data-last method returns a function waiting for the piped value.
    return resultType?.getCallSignatures()[0]?.getReturnType() ?? resultType;
  }

  function resolveModuleReturnCompanion(
    moduleName: string,
    methodName: string,
  ): { type: Type; companion: string | undefined } | undefined {
    const sym =
      checker.resolveName(
        moduleName,
        SymbolFlags.Value | SymbolFlags.Namespace,
        sourceFile,
        false,
      ) ?? checker.resolveName(moduleName, SymbolFlags.Type, sourceFile, false);
    if (!sym) return undefined;
    const declPath = sym.declarations[0]?.path ?? "";
    if (/lib\.[^/\\]+\.d\.ts$/.test(declPath)) return undefined;
    const prop = companionProperty(sym, methodName);
    if (!prop) return undefined;
    const ret = stageReturnType(prop);
    if (!ret) return undefined;
    return { type: ret, companion: companionForType(ret) };
  }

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
    if (!s0) continue;
    const sourceNode = pipelineSourceNodes.get(s0.span.start.offset);
    const sourceArg = sourceNode?.arguments[1];
    if (!sourceNode || !sourceArg) continue;

    let currentType = checker.getTypeAtLocation(sourceArg);
    let currentCompanion = companionForType(currentType);
    if (
      s0.kind === "Identifier" &&
      !currentCompanion &&
      (currentType.flags &
        (TypeFlags.Any | TypeFlags.Unknown | TypeFlags.Never)) !==
        0
    ) {
      currentCompanion = lookupBindingCompanion(
        pipeline.span.start.offset,
        s0.name,
      );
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
            targetArg &&
            ((ts.isIdentifier(targetArg) && schemaNames.has(targetArg.text)) ||
              isSchemaType(checker.getTypeAtLocation(targetArg)))
          ) {
            currentCompanion = "Schema";
            break;
          }
        }
      }
    }

    if (currentCompanion && currentCompanion in PIPELINE_COMPANION_CATALOG) {
      companions.set(
        s0.span.start.offset,
        currentCompanion as PipelineCompanionModule,
      );
    }

    // Resolve subsequent stages
    for (let i = 1; i < stages.length; i++) {
      try {
        const stage = stages[i];
        if (!stage) continue;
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
            if (!(stageInputType.flags & (TypeFlags.Any | TypeFlags.Unknown)))
              currentType = stageInputType;
          }
          stageInputCompanions.set(
            stage.span.start.offset,
            currentCompanion ?? "Unknown",
          );
        } else if (currentCompanion)
          stageInputCompanions.set(stage.span.start.offset, currentCompanion);
        let fnName: string | undefined;
        let isExplicit = false;
        let explicitModule: string | undefined;

        if (stage.kind === "Identifier" || stage.kind === "UpperIdentifier") {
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
          if (fnName) {
            const next = resolveModuleReturnCompanion(explicitModule, fnName);
            if (next) {
              currentType = next.type;
              currentCompanion = next.companion;
            }
          }
          continue;
        }

        if (!fnName) continue;

        // `js`, `runPromise`, and `runSync` are handled by the pipeline resolver;
        // their input is intentionally an Effect, not a companion operation.
        // Built-in codec helpers (decodeJson, encodeJson) are handled directly by emitter.
        if (
          fnName === "js" ||
          isPipelineRunner(fnName) ||
          codecMethods.has(fnName)
        ) {
          if (fnName === "decodeJson" || fnName === "encodeJson") {
            currentCompanion = "Effect";
          } else {
            currentCompanion = undefined;
          }
          currentType = checker.getAnyType();
          continue;
        }

        // User scope wins: local bindings and explicit imports take precedence
        // over type-directed companion dispatch.
        if (isShadowed(stage.span.start.offset, fnName)) continue;

        if (fnName === "fromNullishOr" || fnName === "fromNullishOrElse") {
          currentCompanion = "Option";
          currentType = checker.getAnyType();
          continue;
        }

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
          if (currentCompanion === "DateTime" || isDateTimeType(currentType)) {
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
          } else if (
            fnName === "match" ||
            fnName === "search" ||
            fnName === "charCodeAt" ||
            fnName === "codePointAt" ||
            fnName === "indexOf" ||
            fnName === "lastIndexOf"
          ) {
            currentCompanion = "Option";
          } else if (fnName === "length") {
            currentCompanion = "Number";
            currentType = checker.getNumberType();
          } else if (
            fnName === "isEmpty" ||
            fnName === "isNonEmpty" ||
            fnName === "includes" ||
            fnName === "startsWith" ||
            fnName === "endsWith"
          ) {
            currentCompanion = "Boolean";
            currentType = checker.getBooleanType();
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
              } else if (fnName === "groupBy") {
                currentCompanion = "Record";
                currentType = checker.getAnyType();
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
              } else if (fnName === "isSuccess" || fnName === "isFailure") {
                currentCompanion = "Boolean";
                currentType = checker.getBooleanType();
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
              } else if (fnName === "toArray" || fnName === "toReadonlyArray") {
                currentCompanion = "Array";
                currentType = checker.getAnyType();
              } else if (fnName === "size") {
                currentCompanion = "Number";
                currentType = checker.getNumberType();
              } else if (
                fnName === "isEmpty" ||
                fnName === "isNonEmpty" ||
                fnName === "some" ||
                fnName === "every" ||
                fnName === "contains" ||
                fnName === "containsWith"
              ) {
                currentCompanion = "Boolean";
                currentType = checker.getBooleanType();
              } else if (
                fnName === "headNonEmpty" ||
                fnName === "lastNonEmpty" ||
                fnName === "headUnsafe" ||
                fnName === "lastUnsafe" ||
                fnName === "getUnsafe" ||
                fnName === "reduce" ||
                fnName === "reduceRight" ||
                fnName === "match"
              ) {
                currentCompanion = undefined;
                currentType = checker.getAnyType();
              }
            } else if (currentCompanion === "Stream") {
              const next = resolveModuleReturnCompanion("Stream", method);
              if (next) {
                currentType = next.type;
                currentCompanion = next.companion;
              } else if (
                fnName.startsWith("run") ||
                fnName === "toReadableStream"
              ) {
                currentCompanion = "Effect";
                currentType = checker.getAnyType();
              }
            } else {
              const next = resolveModuleReturnCompanion(
                currentCompanion,
                method,
              );
              if (next) {
                currentType = next.type;
                currentCompanion = next.companion;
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
            const prop = companionProperty(sym, fnName);
            if (prop) {
              stageResolutions.set(stage.span.start.offset, {
                module: currentCompanion,
                method: fnName,
              });
              const ret = stageReturnType(prop);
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
            stage.args[0]?.kind === "RecordExpression"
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
            const candidate = candidates[0]!;
            stageResolutions.set(stage.span.start.offset, {
              module: candidate,
              method: fnName,
            });
            currentCompanion = candidate;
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

    recordBinding(pipeline, currentCompanion);
  }

  return pendingDiagnostic;
}
