import * as ts from "typescript71/ast";
import { TypeFlags, type Type, type Checker } from "typescript71/sync";
import { type TypeScriptCompilationContext } from "./typescript-context.js";
import { withTypeScript7Probe } from "./typescript7-probe.js";

/** Resolve the adapter by its import symbol so local aliases and shadowing
 * have the same meaning in the nullability and effect checks. */
export function jsInteropReference(
  file: ts.SourceFile,
  checker: Checker,
  generatedAlias?: string,
) {
  const aliases = new Map<string, number>();
  for (const statement of file.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier) ||
      statement.moduleSpecifier.text !== "funkscript/js"
    )
      continue;
    const clause = statement.importClause;
    const bindings = clause?.namedBindings;
    if (
      clause?.phaseModifier === ts.SyntaxKind.TypeKeyword ||
      !bindings ||
      !ts.isNamedImports(bindings)
    )
      continue;
    for (const spec of bindings.elements) {
      if (
        spec.isTypeOnly ||
        (generatedAlias !== undefined && spec.name.text !== generatedAlias) ||
        (spec.propertyName ?? spec.name).text !== "jsInterop"
      )
        continue;
      const symbol = checker.getSymbolAtLocation(spec.name);
      if (symbol) aliases.set(spec.name.text, symbol.id);
    }
  }
  return (node: ts.Node): boolean => {
    if (!ts.isIdentifier(node)) return false;
    const id = aliases.get(node.text);
    return id !== undefined && checker.getSymbolAtLocation(node)?.id === id;
  };
}

export type JsInteropNullabilityFlag = "true" | "false" | '"unknown"';

interface JsInteropReplacement {
  start: number;
  end: number;
  value: JsInteropNullabilityFlag;
}

function collectJsInteropReplacements(
  typescript: string,
  context: TypeScriptCompilationContext,
  generatedAlias: string,
): JsInteropReplacement[] {
  return (
    withTypeScript7Probe(context, typescript, (sourceFile, checker) => {
      const isInterop = jsInteropReference(sourceFile, checker, generatedAlias);
      const replacements: JsInteropReplacement[] = [];

      const includesNullish = (type: Type): boolean => {
        if (type.isUnionType()) return type.getTypes().some(includesNullish);
        return Boolean(type.flags & (TypeFlags.Null | TypeFlags.Undefined));
      };
      const isUntrusted = (type: Type): boolean => {
        if (type.isUnionType()) return type.getTypes().some(isUntrusted);
        return Boolean(type.flags & (TypeFlags.Any | TypeFlags.Unknown));
      };
      const visit = (node: ts.Node): void => {
        if (
          ts.isCallExpression(node) &&
          isInterop(node.expression) &&
          node.arguments.length === 2 &&
          node.arguments[0] &&
          node.arguments[1] &&
          ts.isArrowFunction(node.arguments[0])
        ) {
          const arrow = node.arguments[0];
          const flagNode = node.arguments[1];
          const returnType =
            checker
              .getTypeAtLocation(arrow)
              .getCallSignatures()[0]
              ?.getReturnType() ?? checker.getTypeAtLocation(arrow.body);
          const awaited = checker.getAwaitedType(returnType);
          const targetType = awaited ?? returnType;
          const flag: JsInteropNullabilityFlag =
            !targetType || isUntrusted(targetType)
              ? '"unknown"'
              : includesNullish(targetType)
                ? "true"
                : "false";
          replacements.push({
            start: flagNode.getStart(sourceFile),
            end: flagNode.getEnd(),
            value: flag,
          });
        }
        node.forEachChild(visit);
      };
      visit(sourceFile);
      return replacements;
    }) ?? []
  );
}

/**
 * Resolve nullability flags keyed by source JsExpression offset during analysis.
 */
export function resolveJsInteropNullabilityFlags(
  typescript: string,
  context: TypeScriptCompilationContext,
  generatedAlias: string | undefined,
  jsOffsets: readonly number[],
): ReadonlyMap<number, JsInteropNullabilityFlag> {
  const result = new Map<number, JsInteropNullabilityFlag>();
  if (!generatedAlias || jsOffsets.length === 0) return result;
  const replacements = collectJsInteropReplacements(
    typescript,
    context,
    generatedAlias,
  );
  for (let i = 0; i < replacements.length && i < jsOffsets.length; i++) {
    const offset = jsOffsets[i];
    const replacement = replacements[i];
    if (offset !== undefined && replacement !== undefined) {
      result.set(offset, replacement.value);
    }
  }
  return result;
}

/**
 * Resolves the awaited TypeScript type of each generated js interop call. The
 * emitter deliberately keeps its interface small: it always emits the same
 * adapter and this pass supplies the one runtime fact that TypeScript erases —
 * whether the resolved native value can be null or undefined.
 */
export function applyJsInteropNullability(
  typescript: string,
  context: TypeScriptCompilationContext,
  generatedAlias: string | undefined,
): string {
  // Calls through an authored import already have an explicit nullability flag.
  if (!generatedAlias) return typescript;

  const replacements = collectJsInteropReplacements(
    typescript,
    context,
    generatedAlias,
  );
  for (const replacement of replacements.sort((a, b) => b.start - a.start)) {
    typescript =
      typescript.slice(0, replacement.start) +
      replacement.value +
      typescript.slice(replacement.end);
  }
  return typescript;
}
