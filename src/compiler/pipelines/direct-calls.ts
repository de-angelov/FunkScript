import * as ts from "typescript71/ast";
import { SymbolFlags, TypeFlags, type Checker } from "typescript71/sync";
import { type Program } from "../../ast/types.js";
import { COMPARISON_METHOD_MAP } from "../../semantic/pipeline-resolution.js";
import { type StageResolution } from "../../semantic/pipeline-resolution.js";
import { FunkScriptError } from "../../errors.js";
import { collectDirectCalls } from "./collection.js";
import { classifyTypes } from "./type-inference.js";

export function resolveDirectCalls(
  ast: Program,
  checker: Checker,
  sourceFile: ts.SourceFile,
  directCallNodes: ReadonlyMap<number, ts.CallExpression>,
  callCalleeNodes: ReadonlyMap<number, ts.CallExpression>,
  isShadowed: (offset: number, name: string) => boolean,
  directCallResolutions: Map<number, StageResolution>,
  constructorCalls: Set<number>,
) {
  const { isDateTimeType, companionForType } = classifyTypes(
    checker,
    sourceFile,
  );
  // 2. Process direct calls
  const directCalls = collectDirectCalls(ast);
  for (const call of directCalls) {
    if (call.callee.kind !== "Identifier") continue;
    const name = call.callee.name;
    const directNode = directCallNodes.get(call.span.start.offset);
    const directArg = directNode?.arguments[1];
    if (!directNode || !directArg || isShadowed(call.span.start.offset, name))
      continue;
    const argType = checker.getTypeAtLocation(directArg);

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
    const calleeArg = node.arguments[1];
    if (!calleeArg) continue;
    const type = checker.getTypeAtLocation(calleeArg);
    if (type.flags & (TypeFlags.Any | TypeFlags.Unknown | TypeFlags.Never))
      continue;
    if (
      type.getConstructSignatures().length > 0 &&
      type.getCallSignatures().length === 0
    ) {
      constructorCalls.add(offset);
    }
  }
}
