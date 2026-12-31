import { bindingNames } from "../ast/bindings.js";
import type {
  BindingDeclaration,
  BindingTarget,
  BlockStatement,
  EffectBlockExpression,
  EffectStatement,
  Expression,
  FunctionBody,
  FunctionExpression,
  ImportDeclaration,
  JSXChild,
  JSXElement,
  JSXSelfClosingElement,
  JSXTagName,
  MatchArm,
  MutBlockExpression,
  ParBlockExpression,
  Pattern,
  Program,
  SchemaDeclaration,
  ServiceDeclaration,
  Span,
  Statement,
  TopLevelDeclaration,
  TypeNode,
  TypeParameter,
} from "../ast/types.js";

export type SymbolId = number;
export type ScopeId = number;

export type ScopeKind =
  | "module"
  | "function"
  | "block"
  | "effect"
  | "par"
  | "matchArm"
  | "mut"
  | "schema";

export type SymbolKind =
  | "import"
  | "binding"
  | "parameter"
  | "effectBind"
  | "pattern"
  | "mutDraft"
  | "schema"
  | "variant"
  | "error"
  | "service"
  | "typeParameter";

export type SymbolNamespace = "value" | "type" | "both";

export interface BoundSymbol {
  readonly id: SymbolId;
  readonly name: string;
  readonly kind: SymbolKind;
  readonly namespace: SymbolNamespace;
  readonly scopeId: ScopeId;
  readonly span: Span;
  readonly isTypeOnly?: boolean;
  readonly isMut?: boolean;
  readonly importSource?: string;
  readonly importedName?: string;
  readonly shadows?: SymbolId;
}

export interface LexicalScope {
  readonly id: ScopeId;
  readonly kind: ScopeKind;
  readonly parent?: ScopeId | undefined;
  readonly span?: Span | undefined;
  readonly valueBindings: ReadonlyMap<string, SymbolId>;
  readonly typeBindings: ReadonlyMap<string, SymbolId>;
}

export interface BindingTable {
  readonly moduleScopeId: ScopeId;
  readonly symbols: ReadonlyMap<SymbolId, BoundSymbol>;
  readonly declarationsByOffset: ReadonlyMap<number, SymbolId>;
  readonly referencesByOffset: ReadonlyMap<number, SymbolId>;
  readonly scopes: ReadonlyMap<ScopeId, LexicalScope>;
  readonly nodeScopes: ReadonlyMap<number, ScopeId>;
  resolveAt(offset: number): BoundSymbol | undefined;
  declarationAt(offset: number): BoundSymbol | undefined;
  isUserBindingAt(offset: number): boolean;
  isShadowedAt(
    scopeOffset: number,
    name: string,
    namespace?: "value" | "type",
  ): boolean;
  lookupInScope(
    scopeId: ScopeId,
    name: string,
    namespace?: "value" | "type",
  ): BoundSymbol | undefined;
  lookupAtOffset(
    offset: number,
    name: string,
    namespace?: "value" | "type",
  ): BoundSymbol | undefined;
  scopeAtOffset(offset: number): ScopeId;
  isSymbolVisibleAt(
    offset: number,
    symbolId: SymbolId,
    namespace?: "value" | "type",
  ): boolean;
  importedBindingFor(source: string, exported: string): BoundSymbol | undefined;
}

interface MutableScope {
  readonly id: ScopeId;
  readonly kind: ScopeKind;
  readonly parent?: ScopeId | undefined;
  readonly span?: Span | undefined;
  readonly valueBindings: Map<string, SymbolId>;
  readonly typeBindings: Map<string, SymbolId>;
  readonly sequentialValueBindings: Map<
    string,
    Array<{ id: SymbolId; visibleFromOffset: number }>
  >;
}

class BinderState {
  private nextSymbolId = 1;
  private nextScopeId = 1;
  readonly symbols = new Map<SymbolId, BoundSymbol>();
  readonly declarationsByOffset = new Map<number, SymbolId>();
  readonly referencesByOffset = new Map<number, SymbolId>();
  readonly scopes = new Map<ScopeId, MutableScope>();
  readonly nodeScopes = new Map<number, ScopeId>();
  readonly importedBySource = new Map<string, Map<string, SymbolId>>();

  createScope(kind: ScopeKind, parent?: ScopeId, span?: Span): MutableScope {
    const id = this.nextScopeId++;
    const scope: MutableScope = {
      id,
      kind,
      parent,
      span,
      valueBindings: new Map(),
      typeBindings: new Map(),
      sequentialValueBindings: new Map(),
    };
    this.scopes.set(id, scope);
    if (span) this.nodeScopes.set(span.start.offset, id);
    return scope;
  }

  lookup(
    scopeId: ScopeId,
    name: string,
    namespace: "value" | "type",
  ): SymbolId | undefined {
    let curr: ScopeId | undefined = scopeId;
    while (curr !== undefined) {
      const scope = this.scopes.get(curr);
      if (!scope) break;
      const hit =
        namespace === "type"
          ? scope.typeBindings.get(name)
          : scope.valueBindings.get(name);
      if (hit !== undefined) return hit;
      curr = scope.parent;
    }
    return undefined;
  }

  lookupAt(
    scopeId: ScopeId,
    offset: number,
    name: string,
    namespace: "value" | "type",
  ): SymbolId | undefined {
    let curr: ScopeId | undefined = scopeId;
    while (curr !== undefined) {
      const scope = this.scopes.get(curr);
      if (!scope) break;
      if (
        namespace === "value" &&
        (scope.kind === "block" ||
          scope.kind === "effect" ||
          scope.kind === "par")
      ) {
        const entries = scope.sequentialValueBindings.get(name);
        if (entries) {
          for (let i = entries.length - 1; i >= 0; i--) {
            const entry = entries[i];
            if (entry && entry.visibleFromOffset <= offset) {
              return entry.id;
            }
          }
        }
      } else {
        const hit =
          namespace === "type"
            ? scope.typeBindings.get(name)
            : scope.valueBindings.get(name);
        if (hit !== undefined) return hit;
      }
      curr = scope.parent;
    }
    return undefined;
  }

  declare(
    scope: MutableScope,
    input: {
      name: string;
      kind: SymbolKind;
      namespace: SymbolNamespace;
      span: Span;
      visibleFromOffset?: number | undefined;
      isTypeOnly?: boolean | undefined;
      isMut?: boolean | undefined;
      importSource?: string | undefined;
      importedName?: string | undefined;
    },
  ): BoundSymbol {
    const parentLookupNs = input.namespace === "type" ? "type" : "value";
    const priorInCurrent =
      parentLookupNs === "type"
        ? scope.typeBindings.get(input.name)
        : scope.valueBindings.get(input.name);
    const shadows =
      priorInCurrent ??
      (scope.parent !== undefined
        ? this.lookup(scope.parent, input.name, parentLookupNs)
        : undefined);

    const id = this.nextSymbolId++;
    const symbol: BoundSymbol = Object.freeze({
      id,
      name: input.name,
      kind: input.kind,
      namespace: input.namespace,
      scopeId: scope.id,
      span: input.span,
      ...(input.isTypeOnly ? { isTypeOnly: true } : {}),
      ...(input.isMut ? { isMut: true } : {}),
      ...(input.importSource !== undefined
        ? { importSource: input.importSource }
        : {}),
      ...(input.importedName !== undefined
        ? { importedName: input.importedName }
        : {}),
      ...(shadows !== undefined ? { shadows } : {}),
    });

    this.symbols.set(id, symbol);
    this.declarationsByOffset.set(input.span.start.offset, id);
    if (input.namespace === "value" || input.namespace === "both") {
      scope.valueBindings.set(input.name, id);
      const list = scope.sequentialValueBindings.get(input.name) ?? [];
      list.push({
        id,
        visibleFromOffset: input.visibleFromOffset ?? input.span.start.offset,
      });
      scope.sequentialValueBindings.set(input.name, list);
    }
    if (input.namespace === "type" || input.namespace === "both") {
      scope.typeBindings.set(input.name, id);
    }
    if (input.importSource !== undefined && input.importedName !== undefined) {
      let byExport = this.importedBySource.get(input.importSource);
      if (!byExport) {
        byExport = new Map();
        this.importedBySource.set(input.importSource, byExport);
      }
      if (!byExport.has(input.importedName)) {
        byExport.set(input.importedName, id);
      }
    }
    return symbol;
  }

  recordReference(
    scope: MutableScope,
    name: string,
    span: Span,
    namespace: "value" | "type",
  ): SymbolId | undefined {
    const id = this.lookup(scope.id, name, namespace);
    if (id !== undefined) {
      this.referencesByOffset.set(span.start.offset, id);
    }
    return id;
  }
}

/**
 * Build a lexical scope tree and resolve all value/type declarations and
 * references to stable SymbolIds.
 */
export function bindProgram(program: Program): BindingTable {
  const state = new BinderState();
  const moduleScope = state.createScope("module", undefined, program.span);

  // Pass 1: declare all hoisted top-level imports, schemas, errors, services, and bindings.
  for (const item of program.body) {
    declareTopLevel(state, moduleScope, item);
  }

  // Pass 2: resolve references and nested scopes inside top-level declarations.
  for (const item of program.body) {
    visitTopLevel(state, moduleScope, item);
  }

  const frozenScopes = new Map<ScopeId, LexicalScope>();
  for (const [id, scope] of state.scopes) {
    frozenScopes.set(
      id,
      Object.freeze({
        id: scope.id,
        kind: scope.kind,
        parent: scope.parent,
        span: scope.span,
        valueBindings: scope.valueBindings,
        typeBindings: scope.typeBindings,
      }),
    );
  }

  const table: BindingTable = {
    moduleScopeId: moduleScope.id,
    symbols: state.symbols,
    declarationsByOffset: state.declarationsByOffset,
    referencesByOffset: state.referencesByOffset,
    scopes: frozenScopes,
    nodeScopes: state.nodeScopes,
    resolveAt(offset: number): BoundSymbol | undefined {
      const id =
        state.referencesByOffset.get(offset) ??
        state.declarationsByOffset.get(offset);
      return id !== undefined ? state.symbols.get(id) : undefined;
    },
    declarationAt(offset: number): BoundSymbol | undefined {
      const id = state.declarationsByOffset.get(offset);
      return id !== undefined ? state.symbols.get(id) : undefined;
    },
    isUserBindingAt(offset: number): boolean {
      return this.resolveAt(offset) !== undefined;
    },
    isShadowedAt(
      scopeOffset: number,
      name: string,
      namespace: "value" | "type" = "value",
    ): boolean {
      return this.lookupAtOffset(scopeOffset, name, namespace) !== undefined;
    },
    lookupInScope(
      scopeId: ScopeId,
      name: string,
      namespace: "value" | "type" = "value",
    ): BoundSymbol | undefined {
      const id = state.lookup(scopeId, name, namespace);
      return id !== undefined ? state.symbols.get(id) : undefined;
    },
    lookupAtOffset(
      offset: number,
      name: string,
      namespace: "value" | "type" = "value",
    ): BoundSymbol | undefined {
      const scopeId = this.scopeAtOffset(offset);
      const id = state.lookupAt(scopeId, offset, name, namespace);
      return id !== undefined ? state.symbols.get(id) : undefined;
    },
    scopeAtOffset(offset: number): ScopeId {
      let bestId = moduleScope.id;
      let bestSpanSize = Number.POSITIVE_INFINITY;
      for (const scope of state.scopes.values()) {
        if (!scope.span) continue;
        const start = scope.span.start.offset;
        const end = scope.span.end.offset;
        if (offset >= start && offset <= end) {
          const size = end - start;
          if (size <= bestSpanSize) {
            bestSpanSize = size;
            bestId = scope.id;
          }
        }
      }
      return bestId;
    },
    isSymbolVisibleAt(
      offset: number,
      symbolId: SymbolId,
      namespace: "value" | "type" = "value",
    ): boolean {
      const symbol = state.symbols.get(symbolId);
      if (!symbol) return false;
      const resolved = this.lookupAtOffset(offset, symbol.name, namespace);
      return resolved?.id === symbolId;
    },
    importedBindingFor(
      source: string,
      exported: string,
    ): BoundSymbol | undefined {
      const id = state.importedBySource.get(source)?.get(exported);
      return id !== undefined ? state.symbols.get(id) : undefined;
    },
  };

  return Object.freeze(table);
}

function declareTopLevel(
  state: BinderState,
  moduleScope: MutableScope,
  item: TopLevelDeclaration,
): void {
  const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
  switch (decl.kind) {
    case "ImportDeclaration":
      declareImport(state, moduleScope, decl);
      break;
    case "SchemaDeclaration":
      state.declare(moduleScope, {
        name: decl.id.name,
        kind: "schema",
        namespace: "both",
        span: decl.id.span,
      });
      if (decl.body.kind === "TaggedUnionSchema") {
        for (const variant of decl.body.variants) {
          state.declare(moduleScope, {
            name: variant.name.name,
            kind: "variant",
            namespace: "value",
            span: variant.name.span,
          });
        }
      }
      break;
    case "ErrorDeclaration":
      state.declare(moduleScope, {
        name: decl.id.name,
        kind: "error",
        namespace: "both",
        span: decl.id.span,
      });
      break;
    case "ServiceDeclaration":
      state.declare(moduleScope, {
        name: decl.id.name,
        kind: "service",
        namespace: "both",
        span: decl.id.span,
      });
      break;
    case "BindingDeclaration":
      declareBindingTarget(state, moduleScope, decl.id, "binding", decl.isMut);
      break;
    default:
      break;
  }
}

function declareImport(
  state: BinderState,
  moduleScope: MutableScope,
  decl: ImportDeclaration,
): void {
  const source = decl.source.raw.slice(1, -1);
  if (decl.defaultBinding) {
    state.declare(moduleScope, {
      name: decl.defaultBinding.name,
      kind: "import",
      namespace: decl.isTypeOnly ? "type" : "both",
      span: decl.defaultBinding.span,
      isTypeOnly: decl.isTypeOnly,
      importSource: source,
      importedName: "default",
    });
  }
  for (const spec of decl.specifiers) {
    const isTypeOnly = Boolean(decl.isTypeOnly || spec.isTypeOnly);
    state.declare(moduleScope, {
      name: spec.local.name,
      kind: "import",
      namespace: isTypeOnly ? "type" : "both",
      span: spec.local.span,
      isTypeOnly,
      importSource: source,
      importedName: spec.imported.name,
    });
  }
  if (decl.namespaceBinding) {
    state.declare(moduleScope, {
      name: decl.namespaceBinding.name,
      kind: "import",
      namespace: decl.isTypeOnly ? "type" : "both",
      span: decl.namespaceBinding.span,
      isTypeOnly: decl.isTypeOnly,
      importSource: source,
      importedName: "*",
    });
  }
}

function declareBindingTarget(
  state: BinderState,
  scope: MutableScope,
  target: BindingTarget | Pattern,
  kind: SymbolKind,
  isMut = false,
  visibleFromOffset?: number,
): void {
  for (const nameNode of bindingNames(target, "first")) {
    state.declare(scope, {
      name: nameNode.name,
      kind,
      namespace: "value",
      span: nameNode.span,
      visibleFromOffset,
      isMut,
    });
  }
}

function declareTypeParameters(
  state: BinderState,
  scope: MutableScope,
  typeParams?: readonly TypeParameter[],
): void {
  if (!typeParams) return;
  for (const param of typeParams) {
    if (param.constraint) {
      visitTypeNode(state, scope, param.constraint);
    }
    state.declare(scope, {
      name: param.name.name,
      kind: "typeParameter",
      namespace: "type",
      span: param.name.span,
    });
  }
}

function visitTopLevel(
  state: BinderState,
  moduleScope: MutableScope,
  item: TopLevelDeclaration,
): void {
  const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
  switch (decl.kind) {
    case "ExportDefaultDeclaration":
      visitExpression(state, moduleScope, decl.expression);
      break;
    case "SchemaDeclaration":
      visitSchemaDeclaration(state, moduleScope, decl);
      break;
    case "ErrorDeclaration":
      for (const field of decl.fields ?? []) {
        if (field.typeAnnotation)
          visitTypeNode(state, moduleScope, field.typeAnnotation);
      }
      break;
    case "ServiceDeclaration":
      visitServiceDeclaration(state, moduleScope, decl);
      break;
    case "BindingDeclaration":
      if (decl.typeAnnotation)
        visitTypeNode(state, moduleScope, decl.typeAnnotation);
      visitExpression(state, moduleScope, decl.init);
      break;
    case "WhenStatement":
      visitExpression(state, moduleScope, decl.condition);
      if (decl.consequent.kind === "BlockStatement") {
        visitBlockStatement(state, moduleScope, decl.consequent);
      } else {
        visitExpression(state, moduleScope, decl.consequent);
      }
      break;
    default:
      break;
  }
}

function visitSchemaDeclaration(
  state: BinderState,
  parentScope: MutableScope,
  decl: SchemaDeclaration,
): void {
  const scope = decl.typeParams?.length
    ? state.createScope("schema", parentScope.id, decl.span)
    : parentScope;
  declareTypeParameters(state, scope, decl.typeParams);

  const body = decl.body;
  switch (body.kind) {
    case "RecordSchema":
      for (const field of body.fields) {
        if (field.typeAnnotation)
          visitTypeNode(state, scope, field.typeAnnotation);
        if (field.defaultValue)
          visitExpression(state, scope, field.defaultValue);
      }
      break;
    case "TaggedUnionSchema":
      for (const variant of body.variants) {
        for (const field of variant.fields ?? []) {
          if (field.typeAnnotation)
            visitTypeNode(state, scope, field.typeAnnotation);
        }
      }
      break;
    case "StructuralUnionSchema":
      for (const member of body.members) {
        visitTypeNode(state, scope, member);
      }
      break;
    case "TypeSignatureSchema":
      visitTypeNode(state, scope, body.signature);
      break;
    case "ExpressionSchema":
      visitExpression(state, scope, body.expression);
      break;
    default:
      break;
  }
}

function visitServiceDeclaration(
  state: BinderState,
  parentScope: MutableScope,
  decl: ServiceDeclaration,
): void {
  const scope = decl.typeParams?.length
    ? state.createScope("schema", parentScope.id, decl.span)
    : parentScope;
  declareTypeParameters(state, scope, decl.typeParams);
  for (const member of decl.members) {
    visitTypeNode(state, scope, member.typeAnnotation);
  }
}

function visitFunctionExpression(
  state: BinderState,
  parentScope: MutableScope,
  expr: FunctionExpression,
): void {
  const fnScope = state.createScope("function", parentScope.id, expr.span);
  declareTypeParameters(state, fnScope, expr.typeParams);
  for (const param of expr.params) {
    if (param.typeAnnotation)
      visitTypeNode(state, fnScope, param.typeAnnotation);
    if (param.defaultValue) visitExpression(state, fnScope, param.defaultValue);
    declareBindingTarget(state, fnScope, param.name, "parameter");
  }
  if (expr.returnType) visitTypeNode(state, fnScope, expr.returnType);
  visitFunctionBody(state, fnScope, expr.body);
}

function visitFunctionBody(
  state: BinderState,
  parentScope: MutableScope,
  body: FunctionBody,
): void {
  if (body.kind === "BlockStatement") {
    visitBlockStatement(state, parentScope, body);
  } else {
    visitExpression(state, parentScope, body);
  }
}

function visitBlockStatement(
  state: BinderState,
  parentScope: MutableScope,
  block: BlockStatement,
): void {
  const scope = state.createScope("block", parentScope.id, block.span);
  for (const stmt of block.statements) {
    visitStatement(state, scope, stmt);
  }
  if (block.finalExpression) {
    visitExpression(state, scope, block.finalExpression);
  }
}

function visitStatement(
  state: BinderState,
  scope: MutableScope,
  stmt: Statement,
): void {
  switch (stmt.kind) {
    case "BindingDeclaration":
      visitLocalBinding(state, scope, stmt);
      break;
    case "AssignmentStatement":
      if (stmt.target.kind === "DotPathExpression") {
        if (stmt.target.path[0]) {
          state.recordReference(
            scope,
            stmt.target.path[0].name,
            stmt.target.path[0].span,
            "value",
          );
        }
      } else {
        visitExpression(state, scope, stmt.target);
      }
      visitExpression(state, scope, stmt.value);
      break;
    case "ExpressionStatement":
      visitExpression(state, scope, stmt.expression);
      break;
    case "ReturnStatement":
      visitExpression(state, scope, stmt.argument);
      break;
    case "WhenStatement":
      visitExpression(state, scope, stmt.condition);
      if (stmt.consequent.kind === "BlockStatement") {
        visitBlockStatement(state, scope, stmt.consequent);
      } else {
        visitExpression(state, scope, stmt.consequent);
      }
      break;
  }
}

function visitLocalBinding(
  state: BinderState,
  scope: MutableScope,
  decl: BindingDeclaration,
): void {
  if (decl.typeAnnotation) visitTypeNode(state, scope, decl.typeAnnotation);
  if (decl.init.kind === "FunctionExpression") {
    declareBindingTarget(
      state,
      scope,
      decl.id,
      "binding",
      decl.isMut,
      decl.span.start.offset,
    );
    visitExpression(state, scope, decl.init);
  } else {
    visitExpression(state, scope, decl.init);
    declareBindingTarget(
      state,
      scope,
      decl.id,
      "binding",
      decl.isMut,
      decl.span.end.offset,
    );
  }
}

function visitEffectBlock(
  state: BinderState,
  parentScope: MutableScope,
  expr: EffectBlockExpression,
): void {
  const scope = state.createScope("effect", parentScope.id, expr.span);
  for (const stmt of expr.body) {
    visitEffectStatement(state, scope, stmt);
  }
  if (expr.finalExpression) {
    visitExpression(state, scope, expr.finalExpression);
  }
}

function visitEffectStatement(
  state: BinderState,
  scope: MutableScope,
  stmt: EffectStatement,
): void {
  switch (stmt.kind) {
    case "EffectBindStatement":
      visitExpression(state, scope, stmt.effect);
      declareBindingTarget(
        state,
        scope,
        stmt.id,
        "effectBind",
        false,
        stmt.span.end.offset,
      );
      break;
    case "EffectDiscardStatement":
      visitExpression(state, scope, stmt.effect);
      break;
    case "BindingDeclaration":
      visitLocalBinding(state, scope, stmt);
      break;
    case "AssignmentStatement":
      if (stmt.target.kind === "DotPathExpression") {
        if (stmt.target.path[0]) {
          state.recordReference(
            scope,
            stmt.target.path[0].name,
            stmt.target.path[0].span,
            "value",
          );
        }
      } else {
        visitExpression(state, scope, stmt.target);
      }
      visitExpression(state, scope, stmt.value);
      break;
    case "EffectControlFlowStatement":
      visitExpression(state, scope, stmt.statement);
      break;
    case "WhenStatement":
      visitExpression(state, scope, stmt.condition);
      if (stmt.consequent.kind === "BlockStatement") {
        visitBlockStatement(state, scope, stmt.consequent);
      } else {
        visitExpression(state, scope, stmt.consequent);
      }
      break;
  }
}

function visitParBlock(
  state: BinderState,
  parentScope: MutableScope,
  expr: ParBlockExpression,
): void {
  const scope = state.createScope("par", parentScope.id, expr.span);
  if (expr.concurrency) visitExpression(state, scope, expr.concurrency);
  const deferredBinds: Array<
    Extract<EffectStatement, { kind: "EffectBindStatement" }>
  > = [];
  for (const stmt of expr.body) {
    if (stmt.kind === "BindingDeclaration") {
      visitEffectStatement(state, scope, stmt);
    } else if (stmt.kind === "EffectBindStatement") {
      visitExpression(state, scope, stmt.effect);
      deferredBinds.push(stmt);
    } else {
      visitEffectStatement(state, scope, stmt);
    }
  }
  for (const bind of deferredBinds) {
    declareBindingTarget(
      state,
      scope,
      bind.id,
      "effectBind",
      false,
      bind.span.end.offset,
    );
  }
  if (expr.finalExpression) {
    visitExpression(state, scope, expr.finalExpression);
  }
}

function visitMatchArm(
  state: BinderState,
  parentScope: MutableScope,
  arm: MatchArm,
): void {
  const armScope = state.createScope("matchArm", parentScope.id, arm.span);
  visitPattern(state, armScope, arm.pattern);
  declareBindingTarget(state, armScope, arm.pattern, "pattern");
  if (arm.guard) visitExpression(state, armScope, arm.guard);
  visitFunctionBody(state, armScope, arm.body);
}

function visitPattern(
  state: BinderState,
  scope: MutableScope,
  pattern: Pattern,
): void {
  switch (pattern.kind) {
    case "ConstructorPattern":
      state.recordReference(
        scope,
        pattern.constructorName.name,
        pattern.constructorName.span,
        "value",
      );
      for (const arg of pattern.args) visitPattern(state, scope, arg);
      break;
    case "RecordPattern":
      for (const field of pattern.fields) {
        if (field.pattern) visitPattern(state, scope, field.pattern);
      }
      break;
    case "ArrayPattern":
      for (const el of pattern.elements) visitPattern(state, scope, el);
      break;
    case "RestPattern":
      visitPattern(state, scope, pattern.argument);
      break;
    case "OrPattern":
      for (const p of pattern.patterns) visitPattern(state, scope, p);
      break;
    default:
      break;
  }
}

function visitMutBlock(
  state: BinderState,
  parentScope: MutableScope,
  expr: MutBlockExpression,
): void {
  const scope = state.createScope("mut", parentScope.id, expr.span);
  state.declare(scope, {
    name: expr.draftParam.name,
    kind: "mutDraft",
    namespace: "value",
    span: expr.draftParam.span,
    isMut: true,
  });
  visitFunctionBody(state, scope, expr.body);
}

function visitExpression(
  state: BinderState,
  scope: MutableScope,
  expr: Expression,
): void {
  switch (expr.kind) {
    case "Identifier":
    case "UpperIdentifier":
      state.recordReference(scope, expr.name, expr.span, "value");
      break;
    case "PipelineExpression":
      visitExpression(state, scope, expr.left);
      visitExpression(state, scope, expr.right);
      break;
    case "BinaryExpression":
      visitExpression(state, scope, expr.left);
      visitExpression(state, scope, expr.right);
      break;
    case "UnaryExpression":
      visitExpression(state, scope, expr.argument);
      break;
    case "CallExpression":
      visitExpression(state, scope, expr.callee);
      for (const arg of expr.args) visitExpression(state, scope, arg);
      break;
    case "ServiceLayerExpression":
      visitExpression(state, scope, expr.service);
      visitExpression(state, scope, expr.implementation);
      break;
    case "MemberExpression":
      visitExpression(state, scope, expr.object);
      break;
    case "IndexExpression":
      visitExpression(state, scope, expr.object);
      visitExpression(state, scope, expr.index);
      break;
    case "RecordExpression":
      for (const entry of expr.entries) {
        if (entry.kind === "SpreadEntry") {
          visitExpression(state, scope, entry.argument);
        } else if (entry.kind === "FieldEntry") {
          visitExpression(state, scope, entry.value);
        } else if (entry.kind === "DotPathEntry") {
          visitExpression(state, scope, entry.value);
        } else if (entry.kind === "ShorthandEntry") {
          state.recordReference(scope, entry.key.name, entry.key.span, "value");
        }
      }
      break;
    case "ArrayExpression":
      for (const el of expr.elements) {
        visitExpression(state, scope, el);
      }
      break;
    case "SpreadElement":
      visitExpression(state, scope, expr.argument);
      break;
    case "FunctionExpression":
      visitFunctionExpression(state, scope, expr);
      break;
    case "MatchExpression":
      if (expr.scrutinee) visitExpression(state, scope, expr.scrutinee);
      for (const arm of expr.arms) visitMatchArm(state, scope, arm);
      break;
    case "EffectBlockExpression":
      visitEffectBlock(state, scope, expr);
      break;
    case "ParBlockExpression":
      visitParBlock(state, scope, expr);
      break;
    case "SchemaExpression":
      if (expr.body.kind === "RecordSchema") {
        for (const field of expr.body.fields) {
          if (field.typeAnnotation)
            visitTypeNode(state, scope, field.typeAnnotation);
          if (field.refinement) visitExpression(state, scope, field.refinement);
          if (field.defaultValue)
            visitExpression(state, scope, field.defaultValue);
        }
      } else {
        visitTypeNode(state, scope, expr.body);
      }
      break;
    case "MutBlockExpression":
      visitMutBlock(state, scope, expr);
      break;
    case "JsExpression":
      visitExpression(state, scope, expr.expression);
      break;
    case "TemplateLiteral":
      for (const part of expr.parts) {
        if (part.kind === "StringInterpolationPart") {
          visitExpression(state, scope, part.expression);
        }
      }
      break;
    case "TaggedTemplateExpression":
      visitExpression(state, scope, expr.tag);
      for (const arg of expr.typeArguments ?? [])
        visitTypeNode(state, scope, arg);
      for (const part of expr.template.parts) {
        if (part.kind === "StringInterpolationPart") {
          visitExpression(state, scope, part.expression);
        }
      }
      break;
    case "JSXElement":
      visitJsxElement(state, scope, expr);
      break;
    case "JSXSelfClosingElement":
      visitJsxSelfClosing(state, scope, expr);
      break;
    default:
      break;
  }
}

function visitJsxTagName(
  state: BinderState,
  scope: MutableScope,
  tag: JSXTagName,
): void {
  if (tag.kind === "UpperIdentifier") {
    state.recordReference(scope, tag.name, tag.span, "value");
  } else if (tag.kind === "MemberExpression") {
    visitExpression(state, scope, tag.object);
  }
}

function visitJsxElement(
  state: BinderState,
  scope: MutableScope,
  el: JSXElement,
): void {
  visitJsxTagName(state, scope, el.openingElement.name);
  for (const attr of el.openingElement.attributes) {
    if (attr.kind === "JSXSpreadAttribute") {
      visitExpression(state, scope, attr.argument);
    } else if (attr.value?.kind === "JSXExpressionContainer") {
      visitExpression(state, scope, attr.value.expression);
    }
  }
  for (const child of el.children) visitJsxChild(state, scope, child);
}

function visitJsxSelfClosing(
  state: BinderState,
  scope: MutableScope,
  el: JSXSelfClosingElement,
): void {
  visitJsxTagName(state, scope, el.name);
  for (const attr of el.attributes) {
    if (attr.kind === "JSXSpreadAttribute") {
      visitExpression(state, scope, attr.argument);
    } else if (attr.value?.kind === "JSXExpressionContainer") {
      visitExpression(state, scope, attr.value.expression);
    }
  }
}

function visitJsxChild(
  state: BinderState,
  scope: MutableScope,
  child: JSXChild,
): void {
  if (child.kind === "JSXExpressionContainer") {
    visitExpression(state, scope, child.expression);
  } else if (child.kind === "JSXElement") {
    visitJsxElement(state, scope, child);
  } else if (child.kind === "JSXSelfClosingElement") {
    visitJsxSelfClosing(state, scope, child);
  }
}

function visitTypeNode(
  state: BinderState,
  scope: MutableScope,
  type: TypeNode,
): void {
  switch (type.kind) {
    case "TypeReferenceNode":
      state.recordReference(scope, type.name.name, type.name.span, "type");
      for (const arg of type.typeArgs ?? []) visitTypeNode(state, scope, arg);
      break;
    case "QualifiedTypeReferenceNode":
      if (type.parts[0]) {
        state.recordReference(
          scope,
          type.parts[0].name,
          type.parts[0].span,
          "type",
        );
      }
      for (const arg of type.typeArgs ?? []) visitTypeNode(state, scope, arg);
      break;
    case "FunctionTypeNode": {
      const fnScope = type.typeParams?.length
        ? state.createScope("function", scope.id, type.span)
        : scope;
      declareTypeParameters(state, fnScope, type.typeParams);
      for (const param of type.params) {
        if (param.typeAnnotation)
          visitTypeNode(state, fnScope, param.typeAnnotation);
      }
      visitTypeNode(state, fnScope, type.returnType);
      break;
    }
    case "EffectTypeNode":
      visitTypeNode(state, scope, type.success);
      if (type.error) visitTypeNode(state, scope, type.error);
      if (type.requirements) visitTypeNode(state, scope, type.requirements);
      break;
    case "RecordTypeNode":
      for (const field of type.fields)
        visitTypeNode(state, scope, field.typeAnnotation);
      break;
    case "ArrayTypeNode":
      visitTypeNode(state, scope, type.elementType);
      break;
    case "UnionTypeNode":
    case "IntersectionTypeNode":
      for (const member of type.types) visitTypeNode(state, scope, member);
      break;
    case "TypeQueryNode":
      visitExpression(state, scope, type.expr);
      break;
    case "IndexedAccessTypeNode":
      visitTypeNode(state, scope, type.objectType);
      visitTypeNode(state, scope, type.indexType);
      break;
    case "ParenthesizedTypeNode":
      visitTypeNode(state, scope, type.typeNode);
      break;
    default:
      break;
  }
}
