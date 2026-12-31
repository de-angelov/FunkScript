import type { Program, MemberExpression } from "../../ast/types.js";
import { walkAst } from "../../ast/walk.js";
import { FunkScriptError } from "../../errors.js";
import { PIPELINE_COMPANION_CATALOG } from "../../semantic/pipeline-catalog.js";
/** Reject reserved names and banned legacy or unsafe types. */
export function validateNoBannedTypes(ast: Program): void {
  walkAst(ast, (node) => {
    if (
      (node.kind === "SchemaDeclaration" ||
        node.kind === "ErrorDeclaration" ||
        node.kind === "ServiceDeclaration") &&
      node.id.name === "JSNullish"
    ) {
      throw new FunkScriptError(
        "'JSNullish' is a built-in interop type and cannot be redeclared",
        node.span,
      );
    }
    if (node.kind === "ImportDeclaration") {
      if (
        node.defaultBinding?.name === "JSNullish" ||
        node.namespaceBinding?.name === "JSNullish" ||
        node.specifiers.some(
          (specifier) => specifier.local.name === "JSNullish",
        )
      ) {
        throw new FunkScriptError(
          "'JSNullish' is a built-in interop type and cannot be imported as a local name",
          node.span,
        );
      }
    }
    if (node.kind === "TypeReferenceNode") {
      const typeName = node.name.name;
      if (typeName === "Any") {
        throw new FunkScriptError(
          "The 'Any' type is disabled in FunkScript; use 'Unknown' and decode with Schema, or specify a concrete type",
          node.span,
        );
      }
      if (typeName === "Unit") {
        throw new FunkScriptError(
          "The 'Unit' type has been unified to 'Void' in FunkScript; use 'Void' instead",
          node.span,
        );
      }
      if (typeName === "Null") {
        throw new FunkScriptError(
          "The 'Null' type is disabled in FunkScript; model absence using 'Option<T>' instead",
          node.span,
        );
      }
      if (typeName === "Undefined") {
        throw new FunkScriptError(
          "The 'Undefined' type is disabled in FunkScript; model absence using 'Option<T>' instead",
          node.span,
        );
      }
    }
  });
}

/** Reject unfinished typed holes ('???') unless allowHoles is explicitly enabled. */
export function validateNoHoles(ast: Program): void {
  walkAst(ast, (node) => {
    if (node.kind === "TypedHole") {
      const label = node.label || "???";
      throw new FunkScriptError(
        `Typed hole '${label}' is unfinished code. Implement this expression before building or type-checking.`,
        node.span,
      );
    }
  });
}

/** Reject early returns ('when (...) =>') unless allowEarlyReturns is explicitly enabled. */
export function validateNoEarlyReturns(ast: Program): void {
  walkAst(ast, (node) => {
    if (node.kind === "WhenStatement" && node.isEarlyReturn) {
      throw new FunkScriptError(
        "Early returns ('when (...) =>') are disabled by default; use 'match' for conditional branching or 'effect' blocks for sequential workflows, or enable 'allowEarlyReturns' in funkscript.config.fun",
        node.span,
      );
    }
  });
}

/** Block redundant companion prefixes in pipeline stages when barePipelines policy is active. */
export function validateBarePipelines(ast: Program): void {
  walkAst(ast, (node) => {
    if (node.kind === "PipelineExpression") {
      const stage = node.right;
      let target: MemberExpression | null = null;
      if (stage.kind === "MemberExpression") {
        target = stage;
      } else if (
        stage.kind === "CallExpression" &&
        stage.callee.kind === "MemberExpression"
      ) {
        target = stage.callee;
      }
      if (
        target &&
        target.object.kind === "UpperIdentifier" &&
        target.property.kind === "Identifier"
      ) {
        const modName = target.object.name;
        const methodName = target.property.name;
        const catalogEntries = (
          PIPELINE_COMPANION_CATALOG as Record<string, readonly string[]>
        )[modName];
        if (catalogEntries && catalogEntries.includes(methodName)) {
          throw new FunkScriptError(
            `Redundant pipeline prefix '${modName}.${methodName}'. FunkScript infers the piped companion automatically; use '|> ${methodName}' instead to reduce noise`,
            target.span,
          );
        }
      }
    }
  });
}
