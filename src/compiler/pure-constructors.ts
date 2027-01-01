import type { Program } from "../ast/types.js";
import {
  astChild,
  astChildren,
  astName,
  getMemberNames,
  type AstInspectNode,
} from "./ast-inspection-dynamic.js";
import { PURE_DATA_CONSTRUCTORS } from "./ast-safety-specs.js";
import type { ModuleIndex } from "./rules/module-exports.js";

function collectDeclaredPureConstructors(
  program: Program | undefined,
  exportedOnly: boolean,
): Set<string> {
  const names = new Set<string>();
  for (const item of program?.body ?? []) {
    if (exportedOnly && item.kind !== "ExportDeclaration") continue;
    const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
    if (
      decl.kind === "SchemaDeclaration" &&
      decl.body.kind === "TaggedUnionSchema"
    ) {
      for (const variant of decl.body.variants) {
        names.add(variant.name.name);
      }
    } else if (decl.kind === "ErrorDeclaration") {
      names.add(decl.id.name);
    }
  }
  return names;
}

function collectTopLevelUserBindings(program: Program): Set<string> {
  const names = new Set<string>();
  for (const item of program.body) {
    const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
    if (decl.kind === "BindingDeclaration") {
      if (decl.id.kind === "Identifier" || decl.id.kind === "UpperIdentifier") {
        names.add(decl.id.name);
      }
    } else if (decl.kind === "ImportDeclaration" && !decl.isTypeOnly) {
      if (decl.defaultBinding) names.add(decl.defaultBinding.name);
      if (decl.namespaceBinding) names.add(decl.namespaceBinding.name);
      for (const spec of decl.specifiers) {
        if (!spec.isTypeOnly) names.add(spec.local.name);
      }
    }
  }
  return names;
}

export type PureConstructorPredicate = (expr: AstInspectNode | null) => boolean;

/**
 * Returns a predicate identifying pure data-constructor calls (Effect pure
 * constructors, built-in `Some`, local/imported tagged union variants, and
 * `error` constructors) whose arguments contain no arbitrary calls.
 */
export function createPureDataConstructorChecker(
  ast: Program,
  isLocal: (name: string, offset: number) => boolean,
  moduleIndex?: ModuleIndex,
  currentPath?: string,
): PureConstructorPredicate {
  const pureConstructors = collectDeclaredPureConstructors(ast, false);
  if (moduleIndex && currentPath) {
    const importedPure = moduleIndex.importedEntries(
      ast,
      currentPath,
      (modAst) =>
        [...collectDeclaredPureConstructors(modAst, true)].map(
          (name) => [name, true] as const,
        ),
    );
    for (const name of importedPure.keys()) {
      pureConstructors.add(name);
    }
  }
  const topLevelUserBindings = collectTopLevelUserBindings(ast);

  const isPureExpression = (expr: AstInspectNode | null): boolean => {
    if (!expr) return true;
    switch (expr.kind) {
      case "NumberLiteral":
      case "BooleanLiteral":
      case "RegexLiteral":
      case "Identifier":
      case "UpperIdentifier":
      case "Placeholder":
      case "FunctionExpression":
        return true;
      case "StringLiteral":
      case "TemplateLiteral":
        return astChildren(expr, "parts").every(
          (part) =>
            part.kind !== "StringExprPart" ||
            isPureExpression(astChild(part, "expression")),
        );
      case "ArrayExpression":
        return astChildren(expr, "elements").every(isPureExpression);
      case "SpreadElement":
        return isPureExpression(astChild(expr, "argument"));
      case "RecordExpression":
        return astChildren(expr, "entries").every((entry) => {
          if (entry.kind === "ShorthandEntry") return true;
          if (entry.kind === "SpreadEntry") {
            return isPureExpression(astChild(entry, "argument"));
          }
          return isPureExpression(astChild(entry, "value"));
        });
      case "BinaryExpression":
        return (
          isPureExpression(astChild(expr, "left")) &&
          isPureExpression(astChild(expr, "right"))
        );
      case "UnaryExpression":
        return isPureExpression(astChild(expr, "argument"));
      case "MemberExpression":
        return isPureExpression(astChild(expr, "object"));
      case "IndexExpression":
        return (
          isPureExpression(astChild(expr, "object")) &&
          isPureExpression(astChild(expr, "index"))
        );
      case "CallExpression":
        return isPureConstructorCall(expr);
      default:
        return false;
    }
  };

  const isPureConstructorCall = (expr: AstInspectNode | null): boolean => {
    if (!expr || expr.kind !== "CallExpression") return false;
    const callee = astChild(expr, "callee");
    if (!callee) return false;

    let knownPure = false;
    const member = getMemberNames(callee);
    if (
      member?.object &&
      member.property &&
      PURE_DATA_CONSTRUCTORS.get(member.object)?.has(member.property)
    ) {
      knownPure = true;
    } else if (callee.kind === "UpperIdentifier") {
      const name = astName(callee);
      const offset = callee.span?.start.offset ?? 0;
      if (name && !isLocal(name, offset)) {
        if (pureConstructors.has(name)) {
          knownPure = true;
        } else if (name === "Some" && !topLevelUserBindings.has("Some")) {
          knownPure = true;
        }
      }
    }

    if (!knownPure) return false;
    return astChildren(expr, "args").every(isPureExpression);
  };

  return isPureConstructorCall;
}
