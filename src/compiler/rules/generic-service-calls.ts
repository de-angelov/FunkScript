import * as path from "node:path";
import type { Program, ServiceDeclaration } from "../../ast/types.js";
import { walkAst } from "../../ast/walk.js";
import {
  createModuleIndex,
  type ModuleIndex,
  type RuleModule,
} from "./module-exports.js";
import type { RuleDiagnostic } from "./diagnostic.js";

export type GenericServiceCheckModule = RuleModule;

function declaredGenericServices(
  ast: Program | undefined,
  exportedOnly = false,
): Map<string, ServiceDeclaration> {
  const services = new Map<string, ServiceDeclaration>();
  for (const decl of ast?.body ?? []) {
    if (exportedOnly && decl.kind !== "ExportDeclaration") continue;
    const inner = decl.kind === "ExportDeclaration" ? decl.declaration : decl;
    if (inner?.kind === "ServiceDeclaration" && inner.typeParams?.length) {
      services.set(inner.id.name, inner);
    }
  }
  return services;
}

/**
 * Generic services have one runtime tag; the type parameter only lives in the
 * shape type. A direct `Service.method(...)` call therefore resolves through an
 * untyped instance. Require an explicit bound instance with a typed parameter.
 */
export function checkGenericServiceCalls(
  ast: Program,
  addAstDiag: RuleDiagnostic,
  modules: readonly GenericServiceCheckModule[] = [],
  funPath = "",
  sharedIndex?: ModuleIndex,
): void {
  const index = sharedIndex ?? createModuleIndex(modules);
  const genericServices = declaredGenericServices(ast);
  if (funPath) {
    for (const [name, service] of index.importedEntries(
      ast,
      path.resolve(funPath),
      (module) => declaredGenericServices(module, true),
    )) {
      genericServices.set(name, service);
    }
  }
  if (genericServices.size === 0) return;

  walkAst(ast, (node) => {
    if (node.kind !== "CallExpression") return;
    const callee = node.callee;
    if (
      callee.kind !== "MemberExpression" ||
      callee.object.kind !== "UpperIdentifier"
    ) {
      return;
    }
    const name = callee.object.name;
    const service = genericServices.get(name);
    if (
      !service?.members.some(
        (member) => member.name.name === callee.property.name,
      )
    )
      return;

    const binding = name.charAt(0).toLowerCase() + name.slice(1);
    addAstDiag(
      node.span,
      "GENERIC_SERVICE_DIRECT_CALL",
      `Generic service '${name}' has a single runtime tag, so '${name}.${callee.property.name}(...)' resolves through an untyped instance. Bind the service and pass it to a function annotated with '${name}<T>' to keep the success type.`,
      "error",
      "Effect v4 removed static service accessors. Direct calls cannot preserve a service's generic type parameters and silently widen the result to `any`.",
      `Replace the direct call with '${binding} <- ${name}' inside an effect block and pass '${binding}' to a typed helper.`,
    );
  });
}
