import { createDomainModelRule } from "./domain-model.js";
import type {
  ASTNode,
  BindingDeclaration,
  BindingTarget,
  Expression,
  Identifier,
  IndexExpression,
  MemberExpression,
  Pattern,
  PipelineExpression,
  Program,
  UpperIdentifier,
} from "../../ast/types.js";
import { walkAst } from "../../ast/walk.js";
import type { CheckedDecoderSkip } from "../record-contracts.js";
import type { resolveRuleSettings } from "../rule-settings.js";
import type { AuthoringReport } from "./authoring-report.js";

type Name = Identifier | UpperIdentifier;

interface Binding {
  effectImport?: string;
  name: Name;
  declaration?: BindingDeclaration;
  used?: boolean;
}

interface Scope {
  parent?: Scope;
  bindings: Map<string, Binding>;
}

interface Initializer {
  declaration: BindingDeclaration;
  parent?: Initializer;
}

interface Context {
  scope: Scope;
  functionBinding?: Binding;
  initializer?: Initializer;
}

function bindingNames(target: BindingTarget | Pattern): Name[] {
  switch (target.kind) {
    case "Identifier":
    case "UpperIdentifier":
      return [target];
    case "VariablePattern":
      return [target.name];
    case "RecordPattern":
      return target.fields.flatMap((field) =>
        field.pattern ? bindingNames(field.pattern) : [field.key],
      );
    case "ArrayPattern":
      return target.elements.flatMap(bindingNames);
    case "ConstructorPattern":
      return target.args.flatMap(bindingNames);
    case "OrPattern":
      return target.patterns.flatMap(bindingNames);
    case "RestPattern":
      return bindingNames(target.argument);
    default:
      return [];
  }
}

function lookup(scope: Scope, name: string): Binding | undefined {
  for (
    let current: Scope | undefined = scope;
    current;
    current = current.parent
  ) {
    const binding = current.bindings.get(name);
    if (binding) return binding;
  }
}

function markUsed(binding: Binding, initializer?: Initializer): void {
  for (let current = initializer; current; current = current.parent) {
    if (current.declaration === binding.declaration) return;
  }
  binding.used = true;
}

function isIdentifier(node: ASTNode): node is Name {
  return node.kind === "Identifier" || node.kind === "UpperIdentifier";
}

function isReference(
  name: Name,
  parent: ASTNode | undefined,
  key: string | undefined,
): boolean {
  switch (parent?.kind) {
    case "ImportDeclaration":
    case "ImportSpecifier":
    case "VariablePattern":
    case "RecordPatternField":
    case "TypeReferenceNode":
    case "QualifiedTypeReferenceNode":
    case "TypeParameter":
      return false;
    case "BindingDeclaration":
    case "EffectBindStatement":
    case "SchemaDeclaration":
    case "ErrorDeclaration":
    case "ServiceDeclaration":
      return key !== "id";
    case "Parameter":
    case "VariantField":
    case "VariantDeclaration":
    case "ErrorField":
    case "ServiceMember":
    case "RecordTypeField":
    case "RecordFieldSchema":
    case "JSXAttribute":
      return key !== "name";
    case "MemberExpression":
      return key === "object";
    case "FieldEntry":
      return key === "value";
    case "MutBlockExpression":
      return key !== "draftParam";
    case "DotPathExpression":
      return parent.path[0] === name;
    case "DotPathEntry":
      return key !== "path";
    case "AssignmentStatement":
      return key !== "target";
    case "JSXOpeningElement":
    case "JSXSelfClosingElement":
      return name.kind === "UpperIdentifier";
    default:
      return true;
  }
}

function isWildcardArm(pattern: Pattern): boolean {
  return (
    pattern.kind === "WildcardPattern" ||
    (pattern.kind === "OrPattern" && pattern.patterns.some(isWildcardArm))
  );
}

function countPipelineStages(node: PipelineExpression): number {
  let stages = 1;
  for (
    let receiver = node.left;
    receiver.kind === "PipelineExpression";
    receiver = receiver.left
  ) {
    stages++;
  }
  return stages;
}

function isGlobalConsoleProperty(
  node: MemberExpression | IndexExpression,
  scope: Scope,
): boolean {
  if (
    !isIdentifier(node.object) ||
    node.object.name !== "globalThis" ||
    lookup(scope, "globalThis")
  )
    return false;
  return node.kind === "MemberExpression"
    ? node.property.name === "console"
    : node.index.kind === "StringLiteral" &&
        node.index.parts.length === 1 &&
        node.index.parts[0].kind === "StringRawPart" &&
        node.index.parts[0].value === "console";
}

function effectOperation(
  expr: Expression,
  scope: Scope,
  bare: boolean,
): string | undefined {
  if (expr.kind === "MemberExpression" && isIdentifier(expr.object)) {
    const binding = lookup(scope, expr.object.name);
    if (
      binding
        ? binding.effectImport === "Effect"
        : expr.object.name === "Effect"
    )
      return expr.property.name;
  }
  if (isIdentifier(expr)) {
    const binding = lookup(scope, expr.name);
    return binding ? binding.effectImport : bare ? expr.name : undefined;
  }
}

function discardsFailure(
  handler: Expression | undefined,
  scope: Scope,
): boolean {
  if (handler?.kind !== "FunctionExpression") return false;
  const body = handler.body;
  const success =
    body.kind === "CallExpression" &&
    effectOperation(body.callee, scope, false) === "succeed";
  if (
    !success &&
    !(
      body.kind === "MemberExpression" &&
      effectOperation(body, scope, false) === "void"
    )
  )
    return false;
  const names = handler.params
    .flatMap((p) => bindingNames(p.name))
    .map((n) => n.name);
  let used = false;
  walkAst(body, (node, parent, key) => {
    if (
      isIdentifier(node) &&
      names.includes(node.name) &&
      isReference(node, parent, key)
    )
      used = true;
  });
  return !used;
}

export function checkAuthoringRules(
  program: Program,
  settings: ReturnType<typeof resolveRuleSettings>,
  report: AuthoringReport,
  checkedDecoderSkips?: ReadonlyMap<string, CheckedDecoderSkip>,
): void {
  if (Object.values(settings).every(({ severity }) => severity === "off"))
    return;
  for (const [contract, skip] of checkedDecoderSkips ?? []) {
    report(
      "requireCheckedCallbacks",
      skip.span,
      `${contract} has callbacks but no checked decoder was generated: ${skip.reason}.`,
    );
  }

  const checkDomainModel = createDomainModelRule(settings, report);
  const rootScope: Scope = { bindings: new Map() };
  const contexts = new WeakMap<ASTNode, Context>();
  const unusedCandidates: Binding[] = [];
  const recursiveBindings = new Set<Binding>();
  const exportedBindings = new Set<BindingDeclaration>();
  const trackUnused = settings.noUnusedBindings.severity !== "off";

  function addNames(
    scope: Scope,
    names: Name[],
    declaration?: BindingDeclaration,
    effectImport?: string,
    tracksUnused = declaration !== undefined,
  ): void {
    for (const name of names) {
      const binding: Binding = { name, declaration, effectImport };
      scope.bindings.set(name.name, binding);
      if (trackUnused && tracksUnused && !name.name.startsWith("_")) {
        unusedCandidates.push(binding);
      }
    }
  }

  function addBlockBindings(scope: Scope, nodes: readonly ASTNode[]): void {
    for (const node of nodes) {
      if (
        node.kind === "BindingDeclaration" ||
        node.kind === "EffectBindStatement"
      ) {
        addNames(
          scope,
          bindingNames(node.id),
          node.kind === "BindingDeclaration" ? node : undefined,
          undefined,
          true,
        );
      }
    }
  }

  for (const topLevel of program.body) {
    const node =
      topLevel.kind === "ExportDeclaration" ? topLevel.declaration : topLevel;
    if (node.kind === "BindingDeclaration") {
      addNames(rootScope, bindingNames(node.id), node);
      if (topLevel.kind === "ExportDeclaration") exportedBindings.add(node);
    } else if (node.kind === "ImportDeclaration" && !node.isTypeOnly) {
      if (node.defaultBinding) addNames(rootScope, [node.defaultBinding]);
      const module =
        node.source.parts[0]?.kind === "StringRawPart"
          ? node.source.parts[0].value
          : "";
      if (node.namespaceBinding)
        addNames(
          rootScope,
          [node.namespaceBinding],
          undefined,
          module === "effect/Effect" ? "Effect" : undefined,
        );
      for (const specifier of node.specifiers) {
        if (!specifier.isTypeOnly)
          addNames(
            rootScope,
            [specifier.local],
            undefined,
            module === "effect/Effect" ||
              (module === "effect" && specifier.imported.name === "Effect")
              ? specifier.imported.name
              : undefined,
          );
      }
    }
  }

  for (const node of program.body) {
    if (
      node.kind === "ExportDefaultDeclaration" &&
      isIdentifier(node.expression)
    ) {
      const binding = lookup(rootScope, node.expression.name);
      if (binding?.declaration) exportedBindings.add(binding.declaration);
    }
  }

  walkAst(program, (node, parent, key) => {
    if (node.kind === "JSXClosingElement") return false;
    const parentContext: Context = (parent && contexts.get(parent)) || {
      scope: rootScope,
    };
    const inherited =
      parent?.kind === "ParBlockExpression" && key === "concurrency"
        ? { ...parentContext, scope: parentContext.scope.parent ?? rootScope }
        : parentContext;
    let context = inherited;
    if (node.kind === "BindingDeclaration") {
      context = {
        ...inherited,
        initializer: { declaration: node, parent: inherited.initializer },
      };
    } else if (node.kind === "FunctionExpression") {
      const scope: Scope = { parent: inherited.scope, bindings: new Map() };
      const declaration =
        parent?.kind === "BindingDeclaration" && key === "init"
          ? parent
          : undefined;
      const functionBinding =
        declaration && isIdentifier(declaration.id)
          ? lookup(inherited.scope, declaration.id.name)
          : undefined;
      context = { ...inherited, scope, functionBinding };
      for (const param of node.params)
        addNames(scope, bindingNames(param.name));
      if (
        !node.returnType &&
        ((declaration &&
          exportedBindings.has(declaration) &&
          !declaration.typeAnnotation) ||
          parent?.kind === "ExportDefaultDeclaration")
      ) {
        report("requireExplicitExports", declaration?.id.span ?? node.span);
      }
      const lines = node.span.end.line - node.span.start.line + 1;
      if (lines > settings.maxFunctionLength.limit) {
        report(
          "maxFunctionLength",
          node.span,
          `Function has ${lines} lines and the limit is ${settings.maxFunctionLength.limit}.`,
        );
      }
      if (node.params.length > settings.maxParameters.limit) {
        report(
          "maxParameters",
          node.span,
          `Function has ${node.params.length} parameters and the limit is ${settings.maxParameters.limit}.`,
        );
      }
    } else if (
      node.kind === "BlockStatement" ||
      node.kind === "EffectBlockExpression" ||
      node.kind === "ParBlockExpression" ||
      node.kind === "MatchArm" ||
      node.kind === "MutBlockExpression"
    ) {
      const scope: Scope = { parent: inherited.scope, bindings: new Map() };
      context = { ...inherited, scope };
      if (node.kind === "MatchArm") addNames(scope, bindingNames(node.pattern));
      else if (node.kind === "MutBlockExpression")
        addNames(scope, [node.draftParam]);
      else
        addBlockBindings(
          scope,
          node.kind === "BlockStatement" ? node.statements : node.body,
        );
    }
    contexts.set(node, context);
    checkDomainModel?.(
      node,
      (name) => lookup(context.scope, name)?.declaration?.init,
    );
    if (
      node.kind === "CallExpression" ||
      (parent?.kind === "PipelineExpression" &&
        key === "right" &&
        (node.kind === "MemberExpression" || isIdentifier(node)))
    ) {
      const target = node.kind === "CallExpression" ? node.callee : node;
      const op = effectOperation(
        target,
        context.scope,
        parent?.kind === "PipelineExpression" && key === "right",
      );
      if (op === "orDie") report("noOrDie", target.span);
      if (
        op === "ignore" ||
        ((op === "catch" || op === "catchAll" || op === "catchCause") &&
          node.kind === "CallExpression" &&
          discardsFailure(node.args.at(-1), context.scope))
      )
        report("noSwallowedErrors", target.span);
    }

    const { scope, initializer, functionBinding } = context;
    if (isIdentifier(node) && isReference(node, parent, key)) {
      const binding = lookup(scope, node.name);
      if (binding && trackUnused) markUsed(binding, initializer);
      if (node.name === "console" && !binding) report("noConsole", node.span);
    }
    if (node.kind === "MemberExpression" || node.kind === "IndexExpression") {
      if (isGlobalConsoleProperty(node, scope)) report("noConsole", node.span);
    }
    if (
      node.kind === "CallExpression" &&
      isIdentifier(node.callee) &&
      functionBinding &&
      lookup(scope, node.callee.name) === functionBinding
    ) {
      recursiveBindings.add(functionBinding);
    }
    if (
      node.kind === "MatchExpression" &&
      !node.isCatch &&
      (node.scrutinee || node.isPipeline)
    ) {
      for (const arm of node.arms) {
        if (isWildcardArm(arm.pattern))
          report("noWildcardMatch", arm.pattern.span);
      }
    }
    if (
      node.kind === "PipelineExpression" &&
      !(parent?.kind === "PipelineExpression" && key === "left")
    ) {
      const stages = countPipelineStages(node);
      if (stages > settings.maxPipelineLength.limit) {
        report(
          "maxPipelineLength",
          node.span,
          `Pipeline has ${stages} stages and the limit is ${settings.maxPipelineLength.limit}.`,
        );
      }
    }
    if (
      trackUnused &&
      (node.kind === "TsEscapeDeclaration" ||
        node.kind === "TsEscapeExpression" ||
        node.kind === "TsEscapeTypeNode" ||
        node.kind === "AsDeclaration")
    ) {
      // References inside raw TypeScript are opaque to the FunkScript AST.
      for (const [name] of node.code.matchAll(
        /[$_\p{ID_Start}][$\p{ID_Continue}]*/gu,
      )) {
        const binding = lookup(scope, name);
        if (binding) markUsed(binding, initializer);
      }
    }
  });

  for (const { name, declaration } of recursiveBindings) {
    if (
      declaration?.init.kind === "FunctionExpression" &&
      !declaration.init.isTailrec
    ) {
      report("requireTailrec", name.span);
    }
  }
  for (const { name, declaration, used } of unusedCandidates) {
    if (!used && (!declaration || !exportedBindings.has(declaration))) {
      report(
        "noUnusedBindings",
        name.span,
        `Binding '${name.name}' is unused.`,
      );
    }
  }
}
