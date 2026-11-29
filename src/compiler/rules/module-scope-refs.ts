import type { Program } from "../../ast/types.js";
import type { RuleDiagnostic } from "./diagnostic.js";

/** Reject shared mutable references allocated at module scope. */
export function checkModuleScopeRefs(
  ast: Program,
  addAstDiag: RuleDiagnostic,
): void {
  for (const decl of ast.body || []) {
    const binding = decl.kind === "ExportDeclaration" ? decl.declaration : decl;
    if (binding && binding.kind === "BindingDeclaration" && binding.init) {
      const isRefMake = (expr: unknown): boolean => {
        if (!expr || typeof expr !== "object") return false;
        const e = expr as Record<string, unknown>;
        if (e.kind === "CallExpression") {
          const c = e.callee as Record<string, unknown> | undefined;
          if (c?.kind === "MemberExpression") {
            const obj = (c.object as { name?: string } | undefined)?.name;
            const prop = (c.property as { name?: string } | undefined)?.name;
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
              Array.isArray(e.args) &&
              e.args[0]
            ) {
              return isRefMake(e.args[0]);
            }
          } else if (
            c?.kind === "Identifier" &&
            (c as { name?: string }).name === "unsafeMake"
          ) {
            return true;
          }
        } else if (e.kind === "PipelineExpression") {
          return isRefMake(e.right);
        }
        return false;
      };
      if (isRefMake(binding.init)) {
        const name =
          "name" in binding.id
            ? ((binding.id as { name?: string }).name ?? "binding")
            : "binding";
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
