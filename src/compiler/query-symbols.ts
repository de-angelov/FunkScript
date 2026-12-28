import { bindingNames } from "../ast/bindings.js";
import type * as ts from "typescript71/ast";
import { TypeFormatFlags, type Checker, type Type } from "typescript71/sync";
import type {
  BindingDeclaration,
  ErrorDeclaration,
  SchemaDeclaration,
  ServiceDeclaration,
} from "../ast/types.js";
import {
  cleanTypeString,
  decomposeEffectType,
  formatType,
  getEffectTypeArguments,
} from "./query-helpers.js";
import type { findTopLevelDeclarationsInTs } from "./query-helpers.js";
import type {
  QueriedSymbol,
  QueriedSymbolKind,
  TopLevelDeclEntry,
} from "./query-types.js";

export function resolveSchemaSymbol(
  entry: TopLevelDeclEntry & { decl: SchemaDeclaration },
  funPath: string,
  checker: Checker,
  tsDecls: ReturnType<typeof findTopLevelDeclarationsInTs>,
): QueriedSymbol {
  const name = entry.decl.id.name;
  const kind: QueriedSymbolKind =
    entry.decl.body.kind === "TypeSignatureSchema" &&
    !entry.decl.body.runtimeAlias
      ? "type"
      : "schema";

  const typeAlias = tsDecls.typeAliases.get(name);
  const binding = tsDecls.variables.get(name);
  const node: ts.Node | undefined = typeAlias ?? binding;

  let resolvedType: Type | undefined;
  if (typeAlias) {
    resolvedType =
      kind === "type"
        ? checker.getTypeFromTypeNode(typeAlias.type)
        : checker.getTypeAtLocation(typeAlias);
  } else if (binding) {
    resolvedType = checker.getTypeAtLocation(binding);
  }

  let typeStr = resolvedType
    ? formatType(checker, resolvedType, node)
    : "unknown";
  const effect =
    resolvedType && kind === "type"
      ? decomposeEffectType(resolvedType, checker, node)
      : undefined;

  if (kind === "type" && resolvedType && typeStr === name) {
    if (effect) {
      const reqs =
        effect.requirements.length > 0
          ? effect.requirements.join(" | ")
          : "never";
      typeStr = `Effect<${effect.success}, ${effect.error}, ${reqs}>`;
    } else if (
      resolvedType.getCallSignatures().length > 0 &&
      resolvedType.getConstructSignatures().length === 0
    ) {
      typeStr = cleanTypeString(
        checker.typeToString(
          resolvedType,
          node,
          TypeFormatFlags.NoTruncation | TypeFormatFlags.InTypeAlias,
        ),
      );
    } else if (typeAlias) {
      typeStr = cleanTypeString(typeAlias.type.getText());
    }
  }

  return {
    name,
    kind,
    exported: entry.exported,
    file: funPath,
    line: entry.decl.id.span.start.line,
    column: entry.decl.id.span.start.column,
    type: typeStr,
    ...(effect ? { effect } : {}),
  };
}

export function resolveErrorSymbol(
  entry: TopLevelDeclEntry & { decl: ErrorDeclaration },
  funPath: string,
  checker: Checker,
  tsDecls: ReturnType<typeof findTopLevelDeclarationsInTs>,
): QueriedSymbol {
  const name = entry.decl.id.name;
  const classDecl = tsDecls.classes.get(`${name}$Class`);
  const typeAlias = tsDecls.typeAliases.get(name);

  let typeStr = name;
  if (classDecl) {
    const classType = checker.getTypeAtLocation(classDecl);
    const baseTypes = classType.getBaseTypes();
    if (baseTypes && baseTypes.length > 0) {
      typeStr = formatType(checker, baseTypes[0], classDecl);
    } else {
      typeStr = formatType(checker, classType, classDecl);
    }
  } else if (typeAlias) {
    const aliasType = checker.getTypeAtLocation(typeAlias);
    typeStr = formatType(checker, aliasType, typeAlias);
  }

  return {
    name,
    kind: "error",
    exported: entry.exported,
    file: funPath,
    line: entry.decl.id.span.start.line,
    column: entry.decl.id.span.start.column,
    type: typeStr,
  };
}

export function resolveServiceSymbol(
  entry: TopLevelDeclEntry & { decl: ServiceDeclaration },
  funPath: string,
  checker: Checker,
  tsDecls: ReturnType<typeof findTopLevelDeclarationsInTs>,
): QueriedSymbol {
  const name = entry.decl.id.name;
  const classDecl = tsDecls.classes.get(name);

  let typeStr = name;
  if (classDecl) {
    const classType = checker.getTypeAtLocation(classDecl);
    const baseTypes = classType.getBaseTypes();
    if (baseTypes && baseTypes.length > 0) {
      const base = baseTypes[0];
      const shapeArgs = base.isTypeReference()
        ? checker.getTypeArguments(base)
        : [];
      if (shapeArgs.length >= 2) {
        typeStr = formatType(checker, shapeArgs[1], classDecl);
      } else {
        typeStr = formatType(checker, baseTypes[0], classDecl);
      }
    } else {
      typeStr = formatType(checker, classType, classDecl);
    }
  }

  return {
    name,
    kind: "service",
    exported: entry.exported,
    file: funPath,
    line: entry.decl.id.span.start.line,
    column: entry.decl.id.span.start.column,
    type: typeStr,
  };
}

export function resolveBindingSymbols(
  entry: TopLevelDeclEntry & { decl: BindingDeclaration },
  funPath: string,
  checker: Checker,
  tsDecls: ReturnType<typeof findTopLevelDeclarationsInTs>,
): QueriedSymbol[] {
  const targets = bindingNames(entry.decl.id);
  const isSimpleTarget =
    entry.decl.id.kind === "Identifier" ||
    entry.decl.id.kind === "UpperIdentifier";

  return targets.map(({ name, span }) => {
    const binding = tsDecls.variables.get(name);
    const resolvedType = binding
      ? checker.getTypeAtLocation(binding)
      : undefined;

    const isFuncFromAst =
      isSimpleTarget &&
      (entry.decl.init.kind === "FunctionExpression" ||
        entry.decl.typeAnnotation?.kind === "FunctionTypeNode");
    const isFuncFromTs =
      resolvedType !== undefined &&
      !getEffectTypeArguments(resolvedType, checker) &&
      resolvedType.getCallSignatures().length > 0 &&
      resolvedType.getConstructSignatures().length === 0;

    const kind: QueriedSymbolKind =
      isFuncFromAst || isFuncFromTs ? "function" : "binding";

    const typeStr = resolvedType
      ? formatType(checker, resolvedType, binding)
      : "unknown";
    const effect = resolvedType
      ? decomposeEffectType(resolvedType, checker, binding)
      : undefined;

    return {
      name,
      kind,
      exported: entry.exported,
      file: funPath,
      line: span.start.line,
      column: span.start.column,
      type: typeStr,
      ...(effect ? { effect } : {}),
    };
  });
}
