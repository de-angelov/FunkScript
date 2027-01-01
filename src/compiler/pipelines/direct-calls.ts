import type * as ts from "typescript71/ast";
import {
  TypeFlags,
  type API,
  type Checker,
  type Type,
} from "typescript71/sync";
import { type Program } from "../../ast/types.js";
import { COMPARISON_METHOD_MAP } from "../../semantic/pipeline-resolution.js";
import { type StageResolution } from "../../semantic/pipeline-resolution.js";
import { FunkScriptError } from "../../errors.js";
import { collectDirectCalls } from "./collection.js";
import { classifyTypes, resolveCompanionMember } from "./type-inference.js";

const NON_CONSTRUCTIBLE_FLAGS =
  TypeFlags.Any |
  TypeFlags.Unknown |
  TypeFlags.Never |
  TypeFlags.Void |
  TypeFlags.Null |
  TypeFlags.Undefined |
  TypeFlags.StringLike |
  TypeFlags.NumberLike |
  TypeFlags.BooleanLike |
  TypeFlags.BigIntLike |
  TypeFlags.ESSymbolLike;

export function resolveDirectCalls(
  ast: Program,
  checker: Checker,
  sourceFile: ts.SourceFile,
  directCallNodes: ReadonlyMap<number, ts.CallExpression>,
  callCalleeNodes: ReadonlyMap<number, ts.CallExpression>,
  isShadowed: (offset: number, name: string) => boolean,
  directCallResolutions: Map<number, StageResolution>,
  constructorCalls: Set<number>,
  api?: API,
) {
  const { isDateTimeType, companionForType } = classifyTypes(
    checker,
    sourceFile,
  );
  // 2. Process direct calls (batch type lookup across direct calls and call callees)
  const directCalls = collectDirectCalls(ast);
  const directEntries: Array<{
    call: (typeof directCalls)[number];
    name: string;
    arg: ts.Expression;
  }> = [];
  for (const call of directCalls) {
    if (call.callee.kind !== "Identifier") continue;
    const name = call.callee.name;
    const directNode = directCallNodes.get(call.span.start.offset);
    const directArg = directNode?.arguments[1];
    if (!directNode || !directArg || isShadowed(call.span.start.offset, name))
      continue;
    directEntries.push({ call, name, arg: directArg });
  }
  const calleeEntries: Array<{ offset: number; arg: ts.Expression }> = [];
  for (const [offset, node] of callCalleeNodes) {
    const calleeArg = node.arguments[1];
    if (calleeArg) calleeEntries.push({ offset, arg: calleeArg });
  }

  const allNodes: ts.Expression[] = [
    ...directEntries.map((e) => e.arg),
    ...calleeEntries.map((e) => e.arg),
  ];
  if (allNodes.length === 0) return;
  const allTypes = checker.getTypeAtLocation(allNodes);

  for (let i = 0; i < directEntries.length; i++) {
    const { call, name } = directEntries[i]!;
    const argType = allTypes[i]!;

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
      const prop = resolveCompanionMember(checker, sourceFile, comp, name);
      if (prop) {
        directCallResolutions.set(call.span.start.offset, {
          module: comp,
          method: name,
        });
      }
    }
  }

  const baseIdx = directEntries.length;
  const uniqueCalleeTypes: Type[] = [];
  const seenTypeIds = new Set<number>();
  for (let i = 0; i < calleeEntries.length; i++) {
    const type = allTypes[baseIdx + i]!;
    if (type.flags & NON_CONSTRUCTIBLE_FLAGS) continue;
    if (!seenTypeIds.has(type.id)) {
      seenTypeIds.add(type.id);
      uniqueCalleeTypes.push(type);
    }
  }
  const isConstructorById = new Map<number, boolean>();
  if (uniqueCalleeTypes.length > 0) {
    if (api) {
      const sigResults = api.batch(
        ...uniqueCalleeTypes.flatMap((t) => [
          t.getConstructSignatures.gen(),
          t.getCallSignatures.gen(),
        ]),
      );
      for (let i = 0; i < uniqueCalleeTypes.length; i++) {
        const constructSigs = sigResults[i * 2]!;
        const callSigs = sigResults[i * 2 + 1]!;
        isConstructorById.set(
          uniqueCalleeTypes[i]!.id,
          constructSigs.length > 0 && callSigs.length === 0,
        );
      }
    } else {
      for (const t of uniqueCalleeTypes) {
        isConstructorById.set(
          t.id,
          t.getConstructSignatures().length > 0 &&
            t.getCallSignatures().length === 0,
        );
      }
    }
  }
  for (let i = 0; i < calleeEntries.length; i++) {
    const type = allTypes[baseIdx + i]!;
    if (isConstructorById.get(type.id)) {
      constructorCalls.add(calleeEntries[i]!.offset);
    }
  }
}
