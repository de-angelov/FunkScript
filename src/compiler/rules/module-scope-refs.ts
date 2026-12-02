import type { Expression, Program } from "../../ast/types.js";
import type { RuleDiagnostic } from "./diagnostic.js";

/** Reject shared mutable references allocated at module scope. */
export function checkModuleScopeRefs(
  ast: Program,
  addAstDiag: RuleDiagnostic,
): void {
  for (const decl of ast.body || []) {
    const binding = decl.kind === "ExportDeclaration" ? decl.declaration : decl;
    if (binding && binding.kind === "BindingDeclaration" && binding.init) {
      const isRefMake = (expr: Expression): boolean => {
        if (expr.kind === "CallExpression") {
          const callee = expr.callee;
          if (callee.kind === "MemberExpression") {
            const obj =
              callee.object.kind === "Identifier" ||
              callee.object.kind === "UpperIdentifier"
                ? callee.object.name
                : undefined;
            const prop = callee.property.name;
            if (
              (obj === "Ref" ||
                obj === "SynchronizedRef" ||
                obj === "SubscriptionRef") &&
              (prop === "make" || prop === "unsafeMake")
            ) {
              return true;
            }
            if (
              obj === "Effect" &&
              (prop === "runSync" || prop === "runPromise") &&
              expr.args[0]
            ) {
              return isRefMake(expr.args[0]);
            }
          } else if (
            callee.kind === "Identifier" &&
            callee.name === "unsafeMake"
          ) {
            return true;
          }
        } else if (expr.kind === "PipelineExpression") {
          return isRefMake(expr.right);
        }
        return false;
      };
      if (isRefMake(binding.init)) {
        const name = "name" in binding.id ? binding.id.name : "binding";
        addAstDiag(
          binding.span || decl.span,
          "TOP_LEVEL_REF",
          `Top-level '${name}' allocates a mutable Ref at module scope. This creates ambient shared mutable state across concurrent fibers. Allocate Refs inside an effect block (e.g. 'ref <- Ref.make(...)') or provide them via a Layer service.`,
          "error",
          "Global mutable Refs introduce hidden shared state across fibers and requests, breaking concurrency isolation and testing.",
          "Allocate Refs inside an `effect { ... }` block or provide them via a `Layer` service.",
        );
      }
    }
  }
}
