import * as Effect from "effect/Effect";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import ts from "typescript";
import type {
  BindingDeclaration,
  BindingTarget,
  ErrorDeclaration,
  Pattern,
  Program,
  SchemaDeclaration,
  ServiceDeclaration,
  Span,
  StringLiteral,
  TypedHole,
} from "../ast/types.js";
import { compileString, CompilerError } from "../compiler.js";
import { walkAst } from "../ast/walk.js";
import { toErrorMessage } from "../errors.js";
import { resolveFunModule, sourceFileExists } from "./modules/resolution.js";
import { collectFunSourceGraph } from "./modules/source-graph.js";
import { createVirtualFunProgram, loadTsCompilerOptions } from "./ts-host.js";

export interface EffectChannelInfo {
  success: string;
  error: string;
  requirements: string[];
}

export type QueriedSymbolKind =
  "binding" | "function" | "schema" | "error" | "service" | "type";

export interface QueriedSymbol {
  name: string;
  kind: QueriedSymbolKind;
  exported: boolean;
  file: string;
  line: number;
  column: number;
  type: string;
  effect?: EffectChannelInfo;
}

export interface QueriedHole {
  file: string;
  line: number;
  column: number;
  message?: string;
  expectedType?: string;
}

export interface FileQueryReport {
  file: string;
  imports: string[];
  symbols: QueriedSymbol[];
  holes: QueriedHole[];
}

export interface QueryReport {
  schemaVersion: 1;
  files: FileQueryReport[];
}

export interface QueryOptions {
  cwd?: string;
  symbol?: string;
}

interface CompiledVirtualFile {
  funPath: string;
  virtualTsPath: string;
  ast: Program;
  typescript: string;
}

interface TsHoleMatch {
  call: ts.CallExpression;
  rawMessage: string;
}

interface TopLevelDeclEntry {
  exported: boolean;
  decl:
    | SchemaDeclaration
    | ErrorDeclaration
    | ServiceDeclaration
    | BindingDeclaration;
}

function toVirtualTsPath(fullFunPath: string): string {
  const ext = fullFunPath.endsWith(".funx") ? ".tsx" : ".ts";
  return `${fullFunPath}${ext}`;
}

function cleanTypeString(typeText: string): string {
  return typeText.replace(/\b([A-Z][A-Za-z0-9_]*)\$Class\b/g, "$1");
}

function formatType(
  checker: ts.TypeChecker,
  type: ts.Type,
  enclosingNode?: ts.Node,
): string {
  return cleanTypeString(
    checker.typeToString(type, enclosingNode, ts.TypeFormatFlags.NoTruncation),
  );
}

function extractStringLiteralValue(lit: StringLiteral): string {
  const fromParts = lit.parts
    .map((p) => (p.kind === "StringRawPart" ? p.value : ""))
    .join("");
  if (fromParts.length > 0) return fromParts;
  if (
    (lit.raw.startsWith('"') && lit.raw.endsWith('"')) ||
    (lit.raw.startsWith("'") && lit.raw.endsWith("'"))
  ) {
    return lit.raw.slice(1, -1);
  }
  return lit.raw;
}

function collectImports(ast: Program): string[] {
  const imports: string[] = [];
  for (const item of ast.body) {
    if (item.kind === "ImportDeclaration") {
      imports.push(extractStringLiteralValue(item.source));
    }
  }
  return imports;
}

function collectModuleSpecifiers(ast: Program): string[] {
  const specifiers: string[] = [];
  for (const item of ast.body) {
    if (
      item.kind === "ImportDeclaration" ||
      item.kind === "ExportFromDeclaration"
    ) {
      specifiers.push(extractStringLiteralValue(item.source));
    }
  }
  return specifiers;
}

function assertLocalImportsResolvable(options: {
  filePath: string;
  fullFunPath: string;
  virtualTsPath: string;
  ast: Program;
  virtualSources: ReadonlyMap<string, string>;
  compilerOptions: ts.CompilerOptions;
  cwd: string;
}): void {
  for (const specifier of collectModuleSpecifiers(options.ast)) {
    if (!specifier.startsWith(".")) continue;

    const target = resolveFunModule(
      options.fullFunPath,
      specifier,
      (candidate) =>
        options.virtualSources.has(path.normalize(candidate)) ||
        sourceFileExists(candidate),
      { directories: true },
    );
    if (target) {
      if (!options.virtualSources.has(path.normalize(target))) {
        const displayTarget =
          path.relative(options.cwd, target) || path.basename(target);
        throw new Error(
          `Failed to query '${options.filePath}': local import '${specifier}' resolves to '${displayTarget}', which is missing from virtualInputFiles. Include it or use queryFiles() to load the module graph from disk.`,
        );
      }
      continue;
    }

    const resolved = ts.resolveModuleName(
      specifier,
      options.virtualTsPath,
      options.compilerOptions,
      ts.sys,
    ).resolvedModule;
    if (!resolved) {
      throw new Error(
        `Failed to query '${options.filePath}': local import '${specifier}' could not be resolved from virtualInputFiles or disk. Include the imported source or use queryFiles() to load the module graph from disk.`,
      );
    }
  }
}

function collectTopLevelDeclarations(ast: Program): TopLevelDeclEntry[] {
  const entries: TopLevelDeclEntry[] = [];
  for (const item of ast.body) {
    if (item.kind === "ExportDeclaration") {
      entries.push({ exported: true, decl: item.declaration });
    } else if (
      item.kind === "SchemaDeclaration" ||
      item.kind === "ErrorDeclaration" ||
      item.kind === "ServiceDeclaration" ||
      item.kind === "BindingDeclaration"
    ) {
      entries.push({ exported: false, decl: item });
    }
  }
  return entries;
}

function collectBindingTargetLocations(
  target: BindingTarget | Pattern,
): Array<{ name: string; span: Span }> {
  switch (target.kind) {
    case "Identifier":
    case "UpperIdentifier":
      return [{ name: target.name, span: target.span }];
    case "VariablePattern":
      return [{ name: target.name.name, span: target.name.span }];
    case "RestPattern":
      return collectBindingTargetLocations(target.argument);
    case "RecordPattern":
      return target.fields.flatMap((field) =>
        field.pattern
          ? collectBindingTargetLocations(field.pattern)
          : [{ name: field.key.name, span: field.key.span }],
      );
    case "ArrayPattern":
      return target.elements.flatMap((elem) =>
        collectBindingTargetLocations(elem),
      );
    case "OrPattern":
      return target.patterns.flatMap((part) =>
        collectBindingTargetLocations(part),
      );
    case "WildcardPattern":
    case "LiteralPattern":
    case "ConstructorPattern":
      return [];
  }
}

function isEffectType(type: ts.Type, checker: ts.TypeChecker): boolean {
  const symbol = type.symbol ?? type.aliasSymbol;
  if (!symbol || symbol.getName() !== "Effect") {
    return false;
  }
  const typeArgs = checker.getTypeArguments(type as ts.TypeReference);
  if (typeArgs.length !== 3) {
    return false;
  }
  const decls = symbol.declarations;
  if (!decls || decls.length === 0) {
    return true;
  }
  return decls.some((d) => {
    const fileName = d.getSourceFile().fileName;
    return fileName.includes("effect") || Boolean(type.getProperty("pipe"));
  });
}

function collectUnionMembers(
  type: ts.Type,
  checker: ts.TypeChecker,
  enclosingNode?: ts.Node,
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();

  const visit = (t: ts.Type): void => {
    if ((t.flags & ts.TypeFlags.Never) !== 0) {
      return;
    }
    if (t.isUnion()) {
      for (const member of t.types) {
        visit(member);
      }
      return;
    }
    const formatted = formatType(checker, t, enclosingNode);
    if (formatted === "never" || seen.has(formatted)) {
      return;
    }
    seen.add(formatted);
    out.push(formatted);
  };

  visit(type);
  return out;
}

function decomposeEffectType(
  type: ts.Type,
  checker: ts.TypeChecker,
  enclosingNode?: ts.Node,
): EffectChannelInfo | undefined {
  if (isEffectType(type, checker)) {
    const [successType, errorType, reqType] = checker.getTypeArguments(
      type as ts.TypeReference,
    );
    return {
      success: successType
        ? formatType(checker, successType, enclosingNode)
        : "unknown",
      error: errorType
        ? formatType(checker, errorType, enclosingNode)
        : "never",
      requirements: reqType
        ? collectUnionMembers(reqType, checker, enclosingNode)
        : [],
    };
  }

  const callSignatures = type.getCallSignatures();
  if (callSignatures.length > 0 && type.getConstructSignatures().length === 0) {
    const returnType = callSignatures[0].getReturnType();
    if (isEffectType(returnType, checker)) {
      return decomposeEffectType(returnType, checker, enclosingNode);
    }
  }

  return undefined;
}

function collectBindingNamesFromTsNode(
  nameNode: ts.BindingName,
  decl: ts.VariableDeclaration,
  variables: Map<string, ts.VariableDeclaration>,
): void {
  if (ts.isIdentifier(nameNode)) {
    variables.set(nameNode.text, decl);
    return;
  }
  for (const element of nameNode.elements) {
    if (ts.isBindingElement(element)) {
      collectBindingNamesFromTsNode(element.name, decl, variables);
    }
  }
}

function findTopLevelDeclarationsInTs(sourceFile: ts.SourceFile): {
  variables: Map<string, ts.VariableDeclaration>;
  typeAliases: Map<string, ts.TypeAliasDeclaration>;
  classes: Map<string, ts.ClassDeclaration>;
} {
  const variables = new Map<string, ts.VariableDeclaration>();
  const typeAliases = new Map<string, ts.TypeAliasDeclaration>();
  const classes = new Map<string, ts.ClassDeclaration>();

  for (const stmt of sourceFile.statements) {
    if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        collectBindingNamesFromTsNode(decl.name, decl, variables);
      }
    } else if (ts.isTypeAliasDeclaration(stmt)) {
      typeAliases.set(stmt.name.text, stmt);
    } else if (ts.isClassDeclaration(stmt) && stmt.name) {
      classes.set(stmt.name.text, stmt);
    }
  }

  return { variables, typeAliases, classes };
}

function resolveSchemaSymbol(
  entry: TopLevelDeclEntry & { decl: SchemaDeclaration },
  funPath: string,
  checker: ts.TypeChecker,
  tsDecls: ReturnType<typeof findTopLevelDeclarationsInTs>,
): QueriedSymbol {
  const name = entry.decl.id.name;
  const kind: QueriedSymbolKind =
    entry.decl.body.kind === "TypeSignatureSchema" ? "type" : "schema";

  const typeAlias = tsDecls.typeAliases.get(name);
  const varDecl = tsDecls.variables.get(name);
  const node: ts.Node | undefined = typeAlias ?? varDecl;

  let resolvedType: ts.Type | undefined;
  if (typeAlias) {
    resolvedType =
      kind === "type"
        ? checker.getTypeFromTypeNode(typeAlias.type)
        : checker.getTypeAtLocation(typeAlias);
  } else if (varDecl) {
    resolvedType = checker.getTypeAtLocation(varDecl);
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
        checker.signatureToString(
          resolvedType.getCallSignatures()[0],
          node,
          ts.TypeFormatFlags.NoTruncation |
            ts.TypeFormatFlags.WriteArrowStyleSignature,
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

function resolveErrorSymbol(
  entry: TopLevelDeclEntry & { decl: ErrorDeclaration },
  funPath: string,
  checker: ts.TypeChecker,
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

function resolveServiceSymbol(
  entry: TopLevelDeclEntry & { decl: ServiceDeclaration },
  funPath: string,
  checker: ts.TypeChecker,
  tsDecls: ReturnType<typeof findTopLevelDeclarationsInTs>,
): QueriedSymbol {
  const name = entry.decl.id.name;
  const classDecl = tsDecls.classes.get(name);

  let typeStr = name;
  if (classDecl) {
    const classType = checker.getTypeAtLocation(classDecl);
    const baseTypes = classType.getBaseTypes();
    if (baseTypes && baseTypes.length > 0) {
      const shapeArgs = checker.getTypeArguments(
        baseTypes[0] as ts.TypeReference,
      );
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

function resolveBindingSymbols(
  entry: TopLevelDeclEntry & { decl: BindingDeclaration },
  funPath: string,
  checker: ts.TypeChecker,
  tsDecls: ReturnType<typeof findTopLevelDeclarationsInTs>,
): QueriedSymbol[] {
  const targets = collectBindingTargetLocations(entry.decl.id);
  const isSimpleTarget =
    entry.decl.id.kind === "Identifier" ||
    entry.decl.id.kind === "UpperIdentifier";

  return targets.map(({ name, span }) => {
    const varDecl = tsDecls.variables.get(name);
    let resolvedType: ts.Type | undefined;
    if (varDecl) {
      if (ts.isIdentifier(varDecl.name)) {
        resolvedType = checker.getTypeAtLocation(varDecl);
      } else {
        const symbol = checker.getSymbolsInScope(
          varDecl,
          ts.SymbolFlags.BlockScopedVariable,
        );
        const match = symbol.find((sym) => sym.getName() === name);
        if (match) {
          resolvedType = checker.getTypeOfSymbolAtLocation(match, varDecl);
        }
      }
    }

    const isFuncFromAst =
      isSimpleTarget &&
      (entry.decl.init.kind === "FunctionExpression" ||
        entry.decl.typeAnnotation?.kind === "FunctionTypeNode");
    const isFuncFromTs =
      resolvedType !== undefined &&
      !isEffectType(resolvedType, checker) &&
      resolvedType.getCallSignatures().length > 0 &&
      resolvedType.getConstructSignatures().length === 0;

    const kind: QueriedSymbolKind =
      isFuncFromAst || isFuncFromTs ? "function" : "binding";

    const typeStr = resolvedType
      ? formatType(checker, resolvedType, varDecl)
      : "unknown";
    const effect = resolvedType
      ? decomposeEffectType(resolvedType, checker, varDecl)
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

function collectAstTypedHoles(ast: Program): TypedHole[] {
  const holes: TypedHole[] = [];
  walkAst(ast, (node) => {
    if (node.kind === "TypedHole") {
      holes.push(node);
      return false;
    }
  });
  return holes;
}

function extractTypedHoleCallMessage(node: ts.Node): string | undefined {
  if (!ts.isCallExpression(node) || node.arguments.length !== 0) {
    return undefined;
  }
  if (!ts.isParenthesizedExpression(node.expression)) {
    return undefined;
  }
  const arrow = node.expression.expression;
  if (!ts.isArrowFunction(arrow) || arrow.parameters.length !== 0) {
    return undefined;
  }
  if (!ts.isBlock(arrow.body) || arrow.body.statements.length !== 1) {
    return undefined;
  }
  const stmt = arrow.body.statements[0];
  if (!ts.isThrowStatement(stmt) || !stmt.expression) {
    return undefined;
  }
  if (!ts.isNewExpression(stmt.expression)) {
    return undefined;
  }
  const ctor = stmt.expression.expression;
  if (!ts.isIdentifier(ctor) || ctor.text !== "Error") {
    return undefined;
  }
  const args = stmt.expression.arguments;
  if (!args || args.length !== 1 || !ts.isStringLiteral(args[0])) {
    return undefined;
  }
  const prefix = "Typed hole reached: ";
  if (!args[0].text.startsWith(prefix)) {
    return undefined;
  }
  return args[0].text.slice(prefix.length);
}

function collectTsHoleCalls(sourceFile: ts.SourceFile): TsHoleMatch[] {
  const matches: TsHoleMatch[] = [];

  const visit = (node: ts.Node): void => {
    const rawMessage = extractTypedHoleCallMessage(node);
    if (rawMessage !== undefined) {
      matches.push({ call: node as ts.CallExpression, rawMessage });
      return;
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return matches;
}

function findEnclosingOuterFunctionReturnType(
  node: ts.Node,
  checker: ts.TypeChecker,
): ts.Type | undefined {
  let cur: ts.Node | undefined = node.parent;
  while (cur) {
    if (ts.isFunctionLike(cur) && cur.type) {
      return checker.getTypeFromTypeNode(cur.type);
    }
    if (ts.isVariableDeclaration(cur) && cur.type) {
      return checker.getTypeFromTypeNode(cur.type);
    }
    cur = cur.parent;
  }
  return undefined;
}

function unwrapEffectSuccessFromOuterCall(
  effectCall: ts.CallExpression,
  checker: ts.TypeChecker,
): ts.Type | undefined {
  let outerCall: ts.CallExpression = effectCall;
  if (
    ts.isCallExpression(outerCall.parent) &&
    outerCall.parent.expression.getText().endsWith("Effect.scoped")
  ) {
    outerCall = outerCall.parent;
  }

  const contextual = checker.getContextualType(outerCall);
  const candidate =
    contextual ?? findEnclosingOuterFunctionReturnType(outerCall, checker);
  if (candidate && isEffectType(candidate, checker)) {
    const args = checker.getTypeArguments(candidate as ts.TypeReference);
    return args[0];
  }
  return undefined;
}

function unwrapEffectSuccessIfReturnInEffectGen(
  holeCall: ts.CallExpression,
  checker: ts.TypeChecker,
): ts.Type | undefined {
  if (ts.isArrowFunction(holeCall.parent)) {
    const parentCall = holeCall.parent.parent;
    if (
      ts.isCallExpression(parentCall) &&
      parentCall.expression.getText().endsWith("Effect.map")
    ) {
      return unwrapEffectSuccessFromOuterCall(parentCall, checker);
    }
  }

  if (!ts.isReturnStatement(holeCall.parent)) {
    return undefined;
  }
  let genFn: ts.Node | undefined = holeCall.parent.parent;
  while (genFn && !ts.isFunctionLike(genFn)) {
    genFn = genFn.parent;
  }
  if (!genFn || !ts.isCallExpression(genFn.parent)) {
    return undefined;
  }
  const effectCall = genFn.parent;
  const calleeText = effectCall.expression.getText();
  if (
    !calleeText.endsWith("Effect.gen") &&
    calleeText !== "gen" &&
    !calleeText.endsWith("Effect.map")
  ) {
    return undefined;
  }

  return unwrapEffectSuccessFromOuterCall(effectCall, checker);
}

function unwrapMatchChainExpectedType(
  holeCall: ts.CallExpression,
  checker: ts.TypeChecker,
): ts.Type | undefined {
  if (!ts.isArrowFunction(holeCall.parent)) {
    return undefined;
  }
  const armArrow = holeCall.parent;
  if (!ts.isCallExpression(armArrow.parent)) {
    return undefined;
  }
  let chainCall: ts.CallExpression = armArrow.parent;
  while (
    ts.isPropertyAccessExpression(chainCall.parent) &&
    ts.isCallExpression(chainCall.parent.parent)
  ) {
    chainCall = chainCall.parent.parent;
  }

  const chainCtx = checker.getContextualType(chainCall);
  if (chainCtx && (chainCtx.flags & ts.TypeFlags.Never) === 0) {
    return chainCtx;
  }
  if (ts.isReturnStatement(chainCall.parent)) {
    return findEnclosingOuterFunctionReturnType(chainCall, checker);
  }
  return undefined;
}

function resolveHoleExpectedType(
  holeCall: ts.CallExpression,
  checker: ts.TypeChecker,
): string | undefined {
  const contextual = checker.getContextualType(holeCall);
  if (contextual && (contextual.flags & ts.TypeFlags.Never) === 0) {
    return formatType(checker, contextual, holeCall);
  }

  const effectSuccess = unwrapEffectSuccessIfReturnInEffectGen(
    holeCall,
    checker,
  );
  if (effectSuccess && (effectSuccess.flags & ts.TypeFlags.Never) === 0) {
    return formatType(checker, effectSuccess, holeCall);
  }

  const matchType = unwrapMatchChainExpectedType(holeCall, checker);
  if (matchType && (matchType.flags & ts.TypeFlags.Never) === 0) {
    return formatType(checker, matchType, holeCall);
  }

  return undefined;
}

function resolveFileHoles(
  ast: Program,
  funPath: string,
  sourceFile: ts.SourceFile,
  checker: ts.TypeChecker,
): QueriedHole[] {
  const astHoles = collectAstTypedHoles(ast);
  if (astHoles.length === 0) {
    return [];
  }

  const tsHoles = collectTsHoleCalls(sourceFile);
  const usedTsIndices = new Set<number>();
  const queriedHoles: QueriedHole[] = [];

  for (const astHole of astHoles) {
    const targetMsg = astHole.label || "???";
    let matchedIdx = tsHoles.findIndex(
      (h, idx) => !usedTsIndices.has(idx) && h.rawMessage === targetMsg,
    );
    if (matchedIdx === -1) {
      matchedIdx = tsHoles.findIndex((_, idx) => !usedTsIndices.has(idx));
    }

    let expectedType: string | undefined;
    if (matchedIdx !== -1) {
      usedTsIndices.add(matchedIdx);
      expectedType = resolveHoleExpectedType(tsHoles[matchedIdx].call, checker);
    }

    queriedHoles.push({
      file: funPath,
      line: astHole.span.start.line,
      column: astHole.span.start.column,
      ...(astHole.label !== undefined ? { message: astHole.label } : {}),
      ...(expectedType !== undefined ? { expectedType } : {}),
    });
  }

  return queriedHoles;
}

function inspectCompiledFile(
  compiled: CompiledVirtualFile,
  program: ts.Program,
  checker: ts.TypeChecker,
  symbolFilter?: string,
): FileQueryReport {
  const sourceFile = program.getSourceFile(compiled.virtualTsPath);
  const imports = collectImports(compiled.ast);
  const declEntries = collectTopLevelDeclarations(compiled.ast);

  let symbols: QueriedSymbol[] = [];
  let holes: QueriedHole[] = [];

  if (sourceFile) {
    const tsDecls = findTopLevelDeclarationsInTs(sourceFile);
    for (const entry of declEntries) {
      switch (entry.decl.kind) {
        case "SchemaDeclaration":
          symbols.push(
            resolveSchemaSymbol(
              entry as TopLevelDeclEntry & { decl: SchemaDeclaration },
              compiled.funPath,
              checker,
              tsDecls,
            ),
          );
          break;
        case "ErrorDeclaration":
          symbols.push(
            resolveErrorSymbol(
              entry as TopLevelDeclEntry & { decl: ErrorDeclaration },
              compiled.funPath,
              checker,
              tsDecls,
            ),
          );
          break;
        case "ServiceDeclaration":
          symbols.push(
            resolveServiceSymbol(
              entry as TopLevelDeclEntry & { decl: ServiceDeclaration },
              compiled.funPath,
              checker,
              tsDecls,
            ),
          );
          break;
        case "BindingDeclaration":
          symbols.push(
            ...resolveBindingSymbols(
              entry as TopLevelDeclEntry & { decl: BindingDeclaration },
              compiled.funPath,
              checker,
              tsDecls,
            ),
          );
          break;
      }
    }

    holes = resolveFileHoles(
      compiled.ast,
      compiled.funPath,
      sourceFile,
      checker,
    );
  }

  if (symbolFilter) {
    symbols = symbols.filter((s) => s.name === symbolFilter);
  }

  return {
    file: compiled.funPath,
    imports,
    symbols,
    holes,
  };
}

/**
 * Queries semantic type, Effect channel, and typed-hole information for virtual
 * FunkScript files.
 *
 * `virtualInputFiles` must contain the complete local module graph. Unlike
 * `queryFiles`, this low-level API does not read imported FunkScript sources
 * from disk; it fails fast when a local import is omitted.
 */
export const queryVirtualFiles = (
  virtualInputFiles: Record<string, string>,
  options?: QueryOptions,
): Effect.Effect<QueryReport, Error> =>
  Effect.tryPromise({
    try: async () => {
      const cwd = options?.cwd ? path.resolve(options.cwd) : process.cwd();
      const compilerOptions = loadTsCompilerOptions(cwd);

      const virtualTsFiles = new Map<string, string>();
      const compiledFiles: CompiledVirtualFile[] = [];
      const virtualSources = new Map(
        Object.entries(virtualInputFiles).map(([file, content]) => [
          path.resolve(cwd, file),
          content,
        ]),
      );

      for (const [filePath, source] of Object.entries(virtualInputFiles)) {
        const fullFunPath = path.isAbsolute(filePath)
          ? path.normalize(filePath)
          : path.normalize(path.join(cwd, filePath));
        const virtualTsPath = toVirtualTsPath(fullFunPath);

        let compiled;
        try {
          compiled = await Effect.runPromise(
            compileString(source, filePath, {
              sourcemap: false,
              allowHoles: true,
              preserveFunImports: true,
              sourcePath: fullFunPath,
              virtualSources,
            }),
          );
        } catch (err: unknown) {
          const compErr =
            err instanceof CompilerError
              ? err
              : new CompilerError(
                  toErrorMessage(err),
                  err instanceof Error ? err : new Error(toErrorMessage(err)),
                );
          throw new Error(
            `Failed to compile '${filePath}': ${compErr.message}`,
          );
        }

        assertLocalImportsResolvable({
          filePath,
          fullFunPath,
          virtualTsPath,
          ast: compiled.ast,
          virtualSources,
          compilerOptions,
          cwd,
        });

        virtualTsFiles.set(virtualTsPath, compiled.typescript);
        compiledFiles.push({
          funPath: filePath,
          virtualTsPath,
          ast: compiled.ast,
          typescript: compiled.typescript,
        });
      }

      const files: FileQueryReport[] = [];

      if (compiledFiles.length > 0) {
        const program = createVirtualFunProgram({
          cwd,
          virtualTsFiles,
          compilerOptions,
        });
        const checker = program.getTypeChecker();

        for (const compiled of compiledFiles) {
          files.push(
            inspectCompiledFile(compiled, program, checker, options?.symbol),
          );
        }
      }

      return {
        schemaVersion: 1 as const,
        files,
      };
    },
    catch: (error: unknown) =>
      error instanceof Error
        ? error
        : new Error(`Query failed: ${toErrorMessage(error)}`),
  });

/**
 * Reads FunkScript files from disk and queries their semantic information.
 */
export const queryFiles = (
  files: string[],
  options?: QueryOptions,
): Effect.Effect<QueryReport, Error> =>
  Effect.gen(function* () {
    const cwd = options?.cwd ? path.resolve(options.cwd) : process.cwd();
    const sources = new Map<string, string>();

    for (const filePath of files) {
      const fullPath = path.isAbsolute(filePath)
        ? filePath
        : path.resolve(cwd, filePath);
      const content = yield* Effect.tryPromise({
        try: () => fs.readFile(fullPath, "utf-8"),
        catch: (err: unknown) =>
          new Error(
            `Failed to read file '${filePath}': ${toErrorMessage(err)}`,
          ),
      });
      sources.set(fullPath, content);
    }

    const virtualFiles: Record<string, string> = {};
    const inputIsAbsolute = files.some((filePath) => path.isAbsolute(filePath));
    for (const entry of collectFunSourceGraph(files, { cwd, sources })) {
      const displayPath = inputIsAbsolute
        ? entry.file
        : path.relative(cwd, entry.file) || path.basename(entry.file);
      virtualFiles[displayPath] = entry.source;
    }

    const report = yield* queryVirtualFiles(virtualFiles, options);
    const requested = new Set(
      files.map((filePath) =>
        path.isAbsolute(filePath)
          ? path.normalize(filePath)
          : path.resolve(cwd, filePath),
      ),
    );
    return {
      ...report,
      files: report.files.filter((file) =>
        requested.has(
          path.isAbsolute(file.file)
            ? path.normalize(file.file)
            : path.resolve(cwd, file.file),
        ),
      ),
    };
  });

/**
 * Formats a QueryReport as JSON or human-readable semantic inspection output.
 */
export function formatQueryReport(
  report: QueryReport,
  options?: { json?: boolean },
): string {
  if (options?.json) {
    return JSON.stringify(report, null, 2);
  }

  if (report.files.length === 0) {
    return "No files queried.";
  }

  const sections: string[] = [];

  for (const fileReport of report.files) {
    const lines: string[] = [`File: ${fileReport.file}`];

    if (fileReport.imports.length > 0) {
      lines.push(`  Imports: ${fileReport.imports.join(", ")}`);
    }

    if (fileReport.symbols.length === 0) {
      lines.push("  Symbols: (none)");
    } else {
      lines.push(`  Symbols (${fileReport.symbols.length}):`);
      for (const sym of fileReport.symbols) {
        const exp = sym.exported ? "export " : "";
        lines.push(
          `    ${exp}${sym.kind} ${sym.name}: ${sym.type} (${sym.file}:${sym.line}:${sym.column})`,
        );
        if (sym.effect) {
          const reqs =
            sym.effect.requirements.length > 0
              ? sym.effect.requirements.join(" | ")
              : "never";
          lines.push(
            `      effect: success=${sym.effect.success}, error=${sym.effect.error}, requirements=${reqs}`,
          );
        }
      }
    }

    if (fileReport.holes.length > 0) {
      lines.push(`  Holes (${fileReport.holes.length}):`);
      for (const hole of fileReport.holes) {
        const label = hole.message ? ` "${hole.message}"` : "";
        const expected = hole.expectedType ?? "unknown";
        lines.push(
          `    ???${label} -> expected ${expected} (${hole.file}:${hole.line}:${hole.column})`,
        );
      }
    }

    sections.push(lines.join("\n"));
  }

  return sections.join("\n\n");
}
