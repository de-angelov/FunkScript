import * as path from "node:path";
import type ts from "typescript";
import type {
  ASTNode,
  EffectBlockExpression,
  Expression,
  Program,
  Span,
} from "../../ast/types.js";
import { isAstNode } from "../../ast/walk.js";
import { collectPatternVars, getMemberNames } from "../ast-inspection.js";
import { getEffectRunnerName } from "../entry-rules.js";
import type { RuleDiagnostic } from "./diagnostic.js";
import { findScopedResourceEscape } from "./resource-escape-legacy.js";
import {
  createResourceProviderResolver,
  effectImportNames,
} from "./resource-providers.js";

function processPropertySuggestion(prop: string): string {
  switch (prop) {
    case "argv":
      return "Accept `args: Array<String>` explicitly in library functions and pass CLI args from the entrypoint (or use `@effect/cli`).";
    case "cwd":
      return "Use the Effect `Path` / `FileSystem` service or pass the working directory explicitly as a parameter.";
    case "stdin":
    case "stdout":
    case "stderr":
      return "Use Effect `Console` or `Terminal` from `@effect/platform-*`.";
    case "nextTick":
      return "Use `Effect.yieldNow` or `Effect.forkScoped`.";
    default:
      return "Use Effect services (`Config`, `Path`, `Terminal`, `Clock`) or isolate runtime-specific access inside an entry module or `ts { ... }` block.";
  }
}

function isForkDetachTarget(target: ASTNode | null | undefined): boolean {
  const member = getMemberNames(target);
  return (
    (member?.object === "Effect" && member.property === "forkDetach") ||
    (target?.kind === "Identifier" && target.name === "forkDetach")
  );
}

function reportDetachedFiber(
  span: Span | undefined,
  addAstDiag: RuleDiagnostic,
): void {
  addAstDiag(
    span,
    "DETACHED_FIBER",
    "`Effect.forkDetach` creates a detached fiber nobody owns. It keeps running after its caller is interrupted. Use 'Effect.forkScoped' (tied to Scope) or 'Effect.forkChild' (tied to parent fiber) to ensure structured concurrency.",
    "error",
    "Detached fibers leak beyond the lifetime of the caller with no owner.",
    "Use `Effect.forkScoped` (tied to Scope) or `Effect.forkChild` (tied to parent fiber), or long-lived background work in `Layer.effectDiscard(Effect.forkScoped(...))`.",
  );
}

function isEffectFailTarget(target: ASTNode | null | undefined): boolean {
  const member = getMemberNames(target);
  return (
    (member?.object === "Effect" && member.property === "fail") ||
    (target?.kind === "Identifier" && target.name === "fail")
  );
}

function isPureDataConstructor(expr: Expression): boolean {
  if (expr.kind !== "CallExpression") return false;
  const callee = expr.callee;
  if (callee.kind === "MemberExpression") {
    const obj =
      callee.object.kind === "Identifier" ||
      callee.object.kind === "UpperIdentifier"
        ? callee.object.name
        : undefined;
    const prop = callee.property.name;
    if (obj === "Option" && (prop === "some" || prop === "none")) return true;
    if (obj === "Chunk" && (prop === "empty" || prop === "make")) return true;
    if (obj === "HashMap" && (prop === "empty" || prop === "make")) return true;
    if (obj === "HashSet" && (prop === "empty" || prop === "make")) return true;
  }
  return false;
}

function getRefOp(
  expr: Expression,
): { type: "get" | "set"; refName: string } | null {
  if (expr.kind !== "CallExpression") return null;
  const callee = expr.callee;
  if (callee.kind !== "MemberExpression") return null;
  const obj = callee.object;
  const prop = callee.property.name;
  if (
    (obj.kind === "Identifier" || obj.kind === "UpperIdentifier") &&
    obj.name === "Ref" &&
    (prop === "get" || prop === "set")
  ) {
    const firstArg = expr.args[0];
    if (
      firstArg &&
      (firstArg.kind === "Identifier" || firstArg.kind === "UpperIdentifier")
    ) {
      return { type: prop, refName: firstArg.name };
    }
  } else if (
    (prop === "get" || prop === "set") &&
    (obj.kind === "Identifier" || obj.kind === "UpperIdentifier")
  ) {
    return { type: prop, refName: obj.name };
  }
  return null;
}

function isIndependentLiteral(expr: ASTNode | null | undefined): boolean {
  if (!expr) return false;
  if (
    expr.kind === "NumberLiteral" ||
    expr.kind === "StringLiteral" ||
    expr.kind === "BooleanLiteral" ||
    expr.kind === "TemplateLiteral"
  ) {
    return true;
  }
  if (expr.kind === "ArrayExpression") {
    return expr.elements.every(isIndependentLiteral);
  }
  if (expr.kind === "RecordExpression") {
    return expr.entries.every(
      (entry) =>
        (entry.kind === "FieldEntry" || entry.kind === "DotPathEntry") &&
        isIndependentLiteral(entry.value),
    );
  }
  return false;
}

function checkEntryGatedRules(options: {
  node: ASTNode;
  parent: ASTNode | null | undefined;
  hasUserProcessBinding: boolean;
  addAstDiag: RuleDiagnostic;
}): void {
  const { node, parent, hasUserProcessBinding, addAstDiag } = options;

  // Running Effects mid-program
  let runnerName: string | null = null;
  let runnerSpan: Span | null = null;

  if (node.kind === "CallExpression") {
    runnerName = getEffectRunnerName(node.callee);
    runnerSpan = node.callee.span || node.span;
  } else if (node.kind === "PipelineExpression") {
    const r = node.right;
    if (r.kind === "CallExpression") {
      runnerName = getEffectRunnerName(r.callee);
      runnerSpan = r.callee.span || r.span;
    } else {
      runnerName = getEffectRunnerName(r);
      runnerSpan = r.span || node.span;
    }
  }

  if (runnerName && runnerSpan) {
    addAstDiag(
      runnerSpan,
      "EFFECT_RUN",
      `\`${runnerName}\` executes an Effect mid-program. In FunkScript, library code must compose and return Effects. Only entry modules (e.g. 'main.fun', or modules exporting 'main') may run effects.`,
      "error",
      "Running effects mid-program breaks composability, defeats dependency injection with Layer/Context, and prevents the caller from controlling execution or handling errors.",
      "Return the `Effect` directly from this function and allow the entry module (or main) to execute it.",
    );
  }

  // Reading globals for configuration and ambient process state
  if (node.kind === "MemberExpression") {
    const obj = node.object;
    const objName =
      obj.kind === "Identifier" || obj.kind === "UpperIdentifier"
        ? obj.name
        : undefined;
    const propName = node.property.name;
    if (
      obj.kind === "Identifier" &&
      (objName === "process" || objName === "Deno" || objName === "Bun") &&
      propName === "env" &&
      !(objName === "process" && hasUserProcessBinding)
    ) {
      const fullName = `${objName}.env`;
      addAstDiag(
        node.span,
        "ENV_GLOBAL",
        `\`${fullName}\` reads environment configuration directly from global state. In FunkScript, library code should declare configuration dependencies using Effect's 'Config' service, or receive configuration as parameters.`,
        "error",
        "Reading global environment variables in library code couples modules to ambient state and makes testing and re-configuration difficult.",
        "Use Effect 'Config' (e.g. `Config.string('VAR')`) or pass configuration explicitly as arguments.",
      );
    } else if (
      obj.kind === "Identifier" &&
      objName === "process" &&
      !hasUserProcessBinding &&
      propName &&
      propName !== "env" &&
      propName !== "exit"
    ) {
      addAstDiag(
        node.span,
        "PROCESS_GLOBAL",
        `\`process.${propName}\` reads ambient Node/Bun process state directly. In FunkScript, library code should depend on Effect services instead of global \`process\`.`,
        "error",
        "Direct `process` access in library code couples modules to ambient runtime state and makes testing difficult.",
        processPropertySuggestion(propName),
      );
    }
  } else if (
    node.kind === "Identifier" &&
    node.name === "process" &&
    !hasUserProcessBinding &&
    !(
      parent?.kind === "MemberExpression" &&
      (parent.object === node || parent.property === node)
    ) &&
    !(parent?.kind === "CallExpression" && parent.callee === node) &&
    !(
      (parent?.kind === "BindingDeclaration" && parent.id === node) ||
      parent?.kind === "VariablePattern"
    ) &&
    !(
      parent?.kind === "ImportSpecifier" || parent?.kind === "ImportDeclaration"
    ) &&
    !(
      parent?.kind === "TypeReferenceNode" ||
      parent?.kind === "QualifiedTypeReferenceNode"
    ) &&
    !(parent?.kind === "FieldEntry" && parent.key === node) &&
    !(parent?.kind === "Parameter" && parent.name === node)
  ) {
    addAstDiag(
      node.span,
      "PROCESS_GLOBAL",
      "`process` accesses ambient Node/Bun runtime global state. In FunkScript, library code should use Effect services (`Config`, `Console`, `Terminal`, `Path`, `FileSystem`) instead of passing or reflecting on global `process`.",
      "error",
      "Passing or reflecting on global `process` (e.g. `Reflect.get(process, ...)`) bypasses dependency injection and breaks testability.",
      "Use Effect services (`Config`, `Path`, `Terminal`, `Clock`) or isolate runtime access in an entry module / `ts { ... }` block.",
    );
  }

  // Detached fibers
  if (node.kind === "CallExpression") {
    if (isForkDetachTarget(node.callee)) {
      reportDetachedFiber(node.callee.span || node.span, addAstDiag);
    }
  } else if (node.kind === "PipelineExpression") {
    const r = node.right;
    if (isForkDetachTarget(r)) {
      reportDetachedFiber(r.span || node.span, addAstDiag);
    } else if (r.kind === "CallExpression") {
      if (isForkDetachTarget(r.callee)) {
        reportDetachedFiber(r.callee.span || r.span, addAstDiag);
      }
    }
  }

  // Untyped literal error in Effect.fail
  if (node.kind === "CallExpression") {
    if (isEffectFailTarget(node.callee) && node.args.length > 0) {
      const arg = node.args[0];
      if (arg.kind === "StringLiteral" || arg.kind === "NumberLiteral") {
        addAstDiag(
          arg.span || node.span,
          "UNTYPED_ERROR",
          "`Effect.fail` with untyped literal. In FunkScript, library domain errors should be tagged (using Schema.TaggedError or Data.TaggedError) to enable type-safe error discrimination with 'catchTag'.",
          "warning",
          "Failing with raw strings or numbers prevents callers from discriminating errors with catchTag or pattern matching.",
          "Define a tagged error schema or use `Data.TaggedError` to represent expected failures.",
        );
      }
    }
  } else if (node.kind === "PipelineExpression") {
    if (
      isEffectFailTarget(node.right) &&
      (node.left.kind === "StringLiteral" || node.left.kind === "NumberLiteral")
    ) {
      addAstDiag(
        node.left.span || node.span,
        "UNTYPED_ERROR",
        "`Effect.fail` with untyped literal. In FunkScript, library domain errors should be tagged (using Schema.TaggedError or Data.TaggedError) to enable type-safe error discrimination with 'catchTag'.",
        "warning",
        "Failing with raw strings or numbers prevents callers from discriminating errors with catchTag or pattern matching.",
        "Define a tagged error schema or use `Data.TaggedError` to represent expected failures.",
      );
    }
  }
}

function checkScopedEffectFinalizerEscape(options: {
  node: EffectBlockExpression;
  rootAst: Program;
  funPath: string;
  cwd: string;
  sf: ts.SourceFile;
  checker: ts.TypeChecker;
  virtualSources: ReadonlyMap<string, string>;
  programs: ReadonlyMap<string, Program>;
  addAstDiag: RuleDiagnostic;
}): void {
  const {
    node,
    rootAst,
    funPath,
    cwd,
    sf,
    checker,
    virtualSources,
    programs,
    addAstDiag,
  } = options;
  const finalExpr = node.finalExpression;
  const isUnit =
    (finalExpr.kind === "Identifier" || finalExpr.kind === "UpperIdentifier") &&
    finalExpr.name === "Void";
  if (isUnit || isIndependentLiteral(finalExpr)) return;

  // Function parameters shadow module bindings, including
  // inside nested functions. Never follow a shadowed name.
  const shadowed = new Set<string>();
  const collectEnclosingParams = (candidate: ASTNode): void => {
    const candidateSpan = "span" in candidate ? candidate.span : undefined;
    if (
      !candidateSpan ||
      candidateSpan.start.offset > node.span.start.offset ||
      candidateSpan.end.offset < node.span.end.offset
    ) {
      return;
    }
    if (candidate.kind === "FunctionExpression") {
      for (const param of candidate.params) {
        for (const name of collectPatternVars(param.name)) {
          shadowed.add(name);
        }
      }
    }
    for (const [key, value] of Object.entries(candidate)) {
      if (key === "span") continue;
      if (Array.isArray(value)) {
        for (const item of value) {
          if (isAstNode(item)) collectEnclosingParams(item);
        }
      } else if (isAstNode(value)) {
        collectEnclosingParams(value);
      }
    }
  };
  collectEnclosingParams(rootAst);

  for (const statement of node.body) {
    if (
      statement.kind === "BindingDeclaration" ||
      statement.kind === "EffectBindStatement"
    ) {
      for (const name of collectPatternVars(statement.id)) {
        shadowed.add(name);
      }
    }
  }

  const imports = effectImportNames(rootAst);
  for (const name of shadowed) {
    imports.effect.delete(name);
    imports.scope.delete(name);
    imports.acquire.delete(name);
    imports.finalizer.delete(name);
  }

  const findFinalizer = (
    n: unknown,
    allowAcquire: boolean,
  ): { name: string; span: Span } | null => {
    if (!n || typeof n !== "object") return null;
    if (isAstNode(n)) {
      if (n !== node && n.kind === "EffectBlockExpression") return null;
      if (n.kind === "CallExpression") {
        const callee = n.callee;
        if (callee.kind === "MemberExpression") {
          const obj =
            callee.object.kind === "Identifier" ||
            callee.object.kind === "UpperIdentifier"
              ? callee.object.name
              : undefined;
          const prop = callee.property.name;
          if (
            !!obj &&
            (imports.effect.has(obj) || imports.scope.has(obj)) &&
            (prop === "addFinalizer" ||
              (allowAcquire && prop === "acquireRelease"))
          ) {
            return {
              name: `${obj}.${prop}`,
              span: n.span,
            };
          }
        } else if (callee.kind === "Identifier") {
          const calleeName = callee.name;
          if (
            imports.finalizer.has(calleeName) ||
            (allowAcquire && imports.acquire.has(calleeName))
          ) {
            return {
              name: calleeName,
              span: n.span,
            };
          }
        }
      }
    }
    for (const [k, val] of Object.entries(n)) {
      if (k === "span") continue;
      if (Array.isArray(val)) {
        for (const item of val) {
          const res = findFinalizer(item, allowAcquire);
          if (res) return res;
        }
      } else if (val && typeof val === "object") {
        const res = findFinalizer(val, allowAcquire);
        if (res) return res;
      }
    }
    return null;
  };

  let detectedCall: { name: string; span: Span } | null = null;
  for (const stmt of node.body) {
    const returnsBinding =
      finalExpr.kind === "Identifier" &&
      stmt.kind === "EffectBindStatement" &&
      "name" in stmt.id &&
      stmt.id.name === finalExpr.name;
    const res = findFinalizer(stmt, returnsBinding);
    if (res) {
      detectedCall = res;
      break;
    }
  }
  if (!detectedCall) {
    detectedCall = findFinalizer(finalExpr, false);
  }

  // Follow resources through aliases, returned containers and
  // captured closures. An eagerly read property can be an
  // independent value, but a closure reading it captures the
  // resource itself for later use.
  if (!detectedCall) {
    const bindings = new Map<string, Expression>();
    for (const item of rootAst.body) {
      const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
      if (decl.kind === "BindingDeclaration" && decl.id.kind === "Identifier") {
        bindings.set(decl.id.name, decl.init);
      }
    }
    for (const name of shadowed) bindings.delete(name);
    for (const stmt of node.body) {
      if (stmt.kind === "BindingDeclaration" && "name" in stmt.id) {
        bindings.set(stmt.id.name, stmt.init);
      }
    }
    const followsAcquire = createResourceProviderResolver({
      rootFile: path.resolve(cwd, funPath),
      rootAst,
      rootBindings: bindings,
      rootImports: imports,
      shadowed,
      sources: virtualSources,
      programs,
    });
    const source = findScopedResourceEscape(
      node,
      finalExpr,
      sf,
      checker,
      followsAcquire,
    );
    if (source) {
      detectedCall = {
        name: "a scope-bound provider",
        span: source.span ?? node.span,
      };
    }
  }

  if (detectedCall) {
    const callInfo: { name: string; span: Span } = detectedCall;
    addAstDiag(
      callInfo.span,
      "PREMATURE_FINALIZER_CLOSE",
      callInfo.name === "a scope-bound provider"
        ? "A scope-bound resource escapes this effect through the returned value. Its scope closes before the caller can use it."
        : `Finalizer registered with '${callInfo.name}' in a scoped effect block will execute immediately when this function returns, closing the returned resource or a resource it captures.`,
      "error",
      "By default, 'effect' blocks create a scoped boundary ('Effect.scoped'). Scope-bound resources are finalized as soon as the block returns, before the caller can use them.",
      "Change 'effect' to 'effect (unscoped)' so the resource's lifetime is bound to the caller's scope, or finish using the resource inside this block and return an independent value.",
    );
  }
}

/** Check Effect pit-of-success rules on one AST node. */
export function checkEffectPitOfSuccessRules(options: {
  node: ASTNode;
  parent: ASTNode | null | undefined;
  isEntry: boolean;
  hasUserProcessBinding: boolean;
  rootAst: Program;
  funPath: string;
  cwd: string;
  sf: ts.SourceFile;
  checker: ts.TypeChecker;
  virtualSources: ReadonlyMap<string, string>;
  programs: ReadonlyMap<string, Program>;
  addAstDiag: RuleDiagnostic;
}): void {
  const {
    node,
    parent,
    isEntry,
    hasUserProcessBinding,
    rootAst,
    funPath,
    cwd,
    sf,
    checker,
    virtualSources,
    programs,
    addAstDiag,
  } = options;

  if (!isEntry) {
    checkEntryGatedRules({
      node,
      parent,
      hasUserProcessBinding,
      addAstDiag,
    });
  }

  if (node.kind === "RecordExpression") {
    for (const entry of node.entries) {
      if (entry.kind === "FieldEntry") {
        const key = entry.key.name;
        const val =
          entry.value.kind === "StringLiteral"
            ? entry.value.raw ||
              (entry.value.parts[0]?.kind === "StringRawPart"
                ? entry.value.parts[0].value
                : undefined)
            : undefined;
        if (
          key === "concurrency" &&
          (val === '"unbounded"' || val === "unbounded")
        ) {
          addAstDiag(
            entry.span || node.span,
            "UNBOUNDED_CONCURRENCY",
            '`concurrency: "unbounded"` can overwhelm system resources. Specify an explicit concurrency limit (e.g. `{ concurrency: 10 }`).',
            "warning",
            "Unbounded concurrency can exhaust sockets, file handles, or memory under burst traffic.",
            "Specify a bounded concurrency number, e.g. `{ concurrency: 10 }`.",
          );
        }
      }
    }
  }

  // Eager evaluation in Effect.succeed
  let succeedCallee: Expression | null = null;
  let succeedValue: Expression | null = null;
  let succeedFallbackSpan: Span | undefined;
  if (node.kind === "CallExpression") {
    succeedCallee = node.callee;
    succeedValue = node.args[0] ?? null;
    succeedFallbackSpan = node.span;
  } else if (node.kind === "PipelineExpression") {
    succeedCallee = node.right;
    succeedValue = node.left;
    succeedFallbackSpan = node.span;
  }
  const succeedMember = getMemberNames(succeedCallee);
  const isSucceed =
    (succeedMember?.object === "Effect" &&
      succeedMember.property === "succeed") ||
    (succeedCallee?.kind === "Identifier" && succeedCallee.name === "succeed");
  if (
    isSucceed &&
    succeedValue &&
    succeedValue.kind === "CallExpression" &&
    !isPureDataConstructor(succeedValue)
  ) {
    addAstDiag(
      succeedValue.span || succeedFallbackSpan,
      "EAGER_SUCCEED",
      "`Effect.succeed` evaluates its argument eagerly at construction time. If the expression contains function calls or side effects, use `Effect.sync(() => ...)` for deferred evaluation.",
      "warning",
      "Passing a function call or constructor to Effect.succeed executes it immediately upon effect construction, not when the effect runs.",
      "Use `Effect.sync(() => ...)` or `Effect.try(...)` to defer evaluation until the effect is executed.",
    );
  }

  if (
    node.kind === "EffectBlockExpression" ||
    node.kind === "ParBlockExpression"
  ) {
    const readRefs = new Set<string>();
    for (const stmt of node.body) {
      const effExpr =
        stmt.kind === "EffectBindStatement" ||
        stmt.kind === "EffectDiscardStatement"
          ? stmt.effect
          : null;
      if (effExpr) {
        const op = getRefOp(effExpr);
        if (op) {
          if (op.type === "get") {
            readRefs.add(op.refName);
          } else if (op.type === "set" && readRefs.has(op.refName)) {
            addAstDiag(
              stmt.span,
              "REF_RACE",
              `Insecure non-atomic Ref mutation. Consecutive 'Ref.get' and 'Ref.set' on '${op.refName}' creates a concurrency race condition. Use 'Ref.update(${op.refName}, ...)' or 'Ref.modify' for atomic updates.`,
              "error",
              "Reading a Ref and subsequently writing to it in separate effect steps allows concurrent fibers to interleave and overwrite state updates.",
              `Use 'Ref.update(${op.refName}, ...)' or 'Ref.modify' for atomic updates.`,
            );
          }
        }
      }
    }
  }

  if (node.kind === "EffectBlockExpression" && !node.unscoped) {
    checkScopedEffectFinalizerEscape({
      node,
      rootAst,
      funPath,
      cwd,
      sf,
      checker,
      virtualSources,
      programs,
      addAstDiag,
    });
  }
}
