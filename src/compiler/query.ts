import * as Effect from "effect/Effect";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import * as ts from "typescript71/ast";
import {
  TypeFlags,
  TypeFormatFlags,
  type Checker,
  type Program as TypeScriptProgram,
  type Type,
} from "typescript71/sync";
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
import { TypeScript7Context } from "./typescript7-context.js";
import { assertLocalImportsResolvable } from "./modules/import-validation.js";
import { collectFunSourceGraph } from "./modules/source-graph.js";
import { loadTsCompilerOptions } from "./ts-host.js";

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
  checker: Checker,
  type: Type,
  enclosingNode?: ts.Node,
): string {
  return cleanTypeString(
    checker.typeToString(type, enclosingNode, TypeFormatFlags.NoTruncation),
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

function getEffectTypeArguments(
  type: Type,
  checker: Checker,
): readonly Type[] | undefined {
  if (!type.isTypeReference()) return undefined;
  const symbol = type.getSymbol() ?? type.getAliasSymbol();
  if (symbol?.name !== "Effect") return undefined;
  const args = checker.getTypeArguments(type);
  if (args.length !== 3) return undefined;
  if (
    symbol.declarations.length === 0 ||
    symbol.declarations.some(({ path: file }) => file.includes("effect")) ||
    checker.getPropertyOfType(type, "pipe")
  ) {
    return args;
  }
  return undefined;
}

function collectUnionMembers(
  type: Type,
  checker: Checker,
  enclosingNode?: ts.Node,
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();

  const visit = (t: Type): void => {
    if ((t.flags & TypeFlags.Never) !== 0) {
      return;
    }
    if (t.isUnionType()) {
      const members = t.getTypes().map((member) => ({
        member,
        declaration: (member.getSymbol() ?? member.getAliasSymbol())
          ?.declarations[0],
      }));
      const file = members[0]?.declaration?.path;
      // Preserve source declaration order for services declared in the same file.
      if (
        file &&
        members.every(({ declaration }) => declaration?.path === file)
      ) {
        const ordered = members.map(({ member, declaration }) => ({
          member,
          offset: declaration?.resolve()?.pos ?? 0,
        }));
        ordered.sort((left, right) => left.offset - right.offset);
        for (const { member } of ordered) visit(member);
      } else {
        for (const { member } of members) visit(member);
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
  type: Type,
  checker: Checker,
  enclosingNode?: ts.Node,
): EffectChannelInfo | undefined {
  let args = getEffectTypeArguments(type, checker);
  if (!args) {
    const [call] = type.getCallSignatures();
    if (call && type.getConstructSignatures().length === 0) {
      args = getEffectTypeArguments(call.getReturnType(), checker);
    }
  }
  if (!args) return undefined;

  const [success, error, requirements] = args;
  return {
    success: formatType(checker, success, enclosingNode),
    error: formatType(checker, error, enclosingNode),
    requirements: collectUnionMembers(requirements, checker, enclosingNode),
  };
}

function collectBindingNamesFromTsNode(
  nameNode: ts.BindingName,
  variables: Map<string, ts.Identifier>,
): void {
  if (ts.isIdentifier(nameNode)) {
    variables.set(nameNode.text, nameNode);
    return;
  }
  for (const element of nameNode.elements) {
    if (ts.isBindingElement(element) && element.name) {
      collectBindingNamesFromTsNode(element.name, variables);
    }
  }
}

function findTopLevelDeclarationsInTs(sourceFile: ts.SourceFile): {
  variables: Map<string, ts.Identifier>;
  typeAliases: Map<string, ts.TypeAliasDeclaration>;
  classes: Map<string, ts.ClassDeclaration>;
} {
  const variables = new Map<string, ts.Identifier>();
  const typeAliases = new Map<string, ts.TypeAliasDeclaration>();
  const classes = new Map<string, ts.ClassDeclaration>();

  for (const stmt of sourceFile.statements) {
    if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        collectBindingNamesFromTsNode(decl.name, variables);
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
  checker: Checker,
  tsDecls: ReturnType<typeof findTopLevelDeclarationsInTs>,
): QueriedSymbol {
  const name = entry.decl.id.name;
  const kind: QueriedSymbolKind =
    entry.decl.body.kind === "TypeSignatureSchema" ? "type" : "schema";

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

function resolveErrorSymbol(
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

function resolveServiceSymbol(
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

function resolveBindingSymbols(
  entry: TopLevelDeclEntry & { decl: BindingDeclaration },
  funPath: string,
  checker: Checker,
  tsDecls: ReturnType<typeof findTopLevelDeclarationsInTs>,
): QueriedSymbol[] {
  const targets = collectBindingTargetLocations(entry.decl.id);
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
    node.forEachChild(visit);
  };

  visit(sourceFile);
  return matches;
}

function findEnclosingOuterFunctionReturnType(
  node: ts.Node,
  checker: Checker,
): Type | undefined {
  let cur: ts.Node | undefined = node.parent;
  while (cur) {
    if (ts.isFunctionLikeDeclaration(cur) && cur.type) {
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
  checker: Checker,
): Type | undefined {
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
  return candidate
    ? getEffectTypeArguments(candidate, checker)?.[0]
    : undefined;
}

function unwrapEffectSuccessIfReturnInEffectGen(
  holeCall: ts.CallExpression,
  checker: Checker,
): Type | undefined {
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
  while (genFn && !ts.isFunctionLikeDeclaration(genFn)) {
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
  checker: Checker,
): Type | undefined {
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
  if (chainCtx && (chainCtx.flags & TypeFlags.Never) === 0) {
    return chainCtx;
  }
  if (ts.isReturnStatement(chainCall.parent)) {
    return findEnclosingOuterFunctionReturnType(chainCall, checker);
  }
  return undefined;
}

function resolveHoleExpectedType(
  holeCall: ts.CallExpression,
  checker: Checker,
): string | undefined {
  const contextual = checker.getContextualType(holeCall);
  if (contextual && (contextual.flags & TypeFlags.Never) === 0) {
    return formatType(checker, contextual, holeCall);
  }

  const effectSuccess = unwrapEffectSuccessIfReturnInEffectGen(
    holeCall,
    checker,
  );
  if (effectSuccess && (effectSuccess.flags & TypeFlags.Never) === 0) {
    return formatType(checker, effectSuccess, holeCall);
  }

  const matchType = unwrapMatchChainExpectedType(holeCall, checker);
  if (matchType && (matchType.flags & TypeFlags.Never) === 0) {
    return formatType(checker, matchType, holeCall);
  }

  return undefined;
}

function resolveFileHoles(
  ast: Program,
  funPath: string,
  sourceFile: ts.SourceFile,
  checker: Checker,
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
  program: TypeScriptProgram,
  checker: Checker,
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
        });
      }

      const files: FileQueryReport[] = [];

      if (compiledFiles.length > 0) {
        const context = new TypeScript7Context({ cwd });
        try {
          const program = context.update(virtualTsFiles);
          const checker = context.getChecker();
          for (const compiled of compiledFiles) {
            files.push(
              inspectCompiledFile(compiled, program, checker, options?.symbol),
            );
          }
        } finally {
          context.close();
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
    for (const entry of collectFunSourceGraph(files, {
      cwd,
      sources,
      strict: true,
    })) {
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
