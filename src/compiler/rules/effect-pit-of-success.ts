import * as path from "node:path";
import type ts from "typescript";
import type { Program, Span } from "../../ast/types.js";
import {
  asRecord,
  astBool,
  astChild,
  astChildren,
  astName,
  astString,
  collectPatternVars,
  getMemberNames,
  isAstNode,
  type AstInspectNode,
} from "../ast-inspection.js";
import { getEffectRunnerName } from "../entry-rules.js";
import type { RuleDiagnostic } from "./diagnostic.js";
import { findScopedResourceEscape } from "./resource-escape.js";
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

function isForkDetachTarget(target: AstInspectNode | null): boolean {
  const member = getMemberNames(target);
  return (
    (member?.object === "Effect" && member.property === "forkDetach") ||
    (target?.kind === "Identifier" && astName(target) === "forkDetach")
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

function isEffectFailTarget(target: AstInspectNode | null): boolean {
  const member = getMemberNames(target);
  return (
    (member?.object === "Effect" && member.property === "fail") ||
    (target?.kind === "Identifier" && astName(target) === "fail")
  );
}

function isPureDataConstructor(expr: unknown): boolean {
  if (!expr || typeof expr !== "object") return false;
  const e = expr as Record<string, unknown>;
  if (e.kind !== "CallExpression") return false;
  const c = e.callee as Record<string, unknown> | undefined;
  if (c?.kind === "MemberExpression") {
    const obj = (c.object as { name?: string } | undefined)?.name;
    const prop = (c.property as { name?: string } | undefined)?.name;
    if (obj === "Option" && (prop === "some" || prop === "none")) return true;
    if (obj === "Chunk" && (prop === "empty" || prop === "make")) return true;
    if (obj === "HashMap" && (prop === "empty" || prop === "make")) return true;
    if (obj === "HashSet" && (prop === "empty" || prop === "make")) return true;
  }
  return false;
}

function getRefOp(
  expr: unknown,
): { type: "get" | "set"; refName: string } | null {
  if (!expr || typeof expr !== "object") return null;
  const e = expr as Record<string, unknown>;
  if (e.kind !== "CallExpression") return null;
  const c = e.callee as Record<string, unknown> | undefined;
  if (!c || c.kind !== "MemberExpression") return null;
  const obj = c.object as Record<string, unknown> | undefined;
  const prop = (c.property as { name?: string } | undefined)?.name;
  if (
    (obj as { name?: string } | undefined)?.name === "Ref" &&
    (prop === "get" || prop === "set")
  ) {
    const args = e.args as unknown[] | undefined;
    const firstArg = args?.[0] as Record<string, unknown> | undefined;
    if (
      firstArg &&
      (firstArg.kind === "Identifier" || firstArg.kind === "UpperIdentifier")
    ) {
      return { type: prop, refName: firstArg.name as string };
    }
  } else if (
    (prop === "get" || prop === "set") &&
    (obj?.kind === "Identifier" || obj?.kind === "UpperIdentifier")
  ) {
    return { type: prop, refName: obj.name as string };
  }
  return null;
}

function isIndependentLiteral(expr: AstInspectNode | null): boolean {
  if (!expr) return false;
  if (
    [
      "NumberLiteral",
      "StringLiteral",
      "BooleanLiteral",
      "TemplateLiteral",
    ].includes(expr.kind)
  ) {
    return true;
  }
  if (expr.kind === "ArrayExpression") {
    return astChildren(expr, "elements").every(isIndependentLiteral);
  }
  if (expr.kind === "RecordExpression") {
    return astChildren(expr, "entries").every(
      (entry) =>
        (entry.kind === "FieldEntry" || entry.kind === "DotPathEntry") &&
        isIndependentLiteral(astChild(entry, "value")),
    );
  }
  return false;
}

function checkEntryGatedRules(options: {
  node: AstInspectNode;
  parent: AstInspectNode | null | undefined;
  hasUserProcessBinding: boolean;
  addAstDiag: RuleDiagnostic;
}): void {
  const { node, parent, hasUserProcessBinding, addAstDiag } = options;

  // Running Effects mid-program
  let runnerName: string | null = null;
  let runnerSpan: Span | null = null;

  if (node.kind === "CallExpression") {
    const callee = astChild(node, "callee");
    runnerName = getEffectRunnerName(callee);
    runnerSpan = callee?.span || node.span || null;
  } else if (node.kind === "PipelineExpression") {
    const r = astChild(node, "right");
    if (r?.kind === "CallExpression") {
      const rCallee = astChild(r, "callee");
      runnerName = getEffectRunnerName(rCallee);
      runnerSpan = rCallee?.span || r.span || null;
    } else {
      runnerName = getEffectRunnerName(r);
      runnerSpan = r?.span || node.span || null;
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
    const obj = astChild(node, "object");
    const prop = astChild(node, "property");
    const objName = astName(obj);
    const propName = astName(prop);
    if (
      obj?.kind === "Identifier" &&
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
      obj?.kind === "Identifier" &&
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
    astName(node) === "process" &&
    !hasUserProcessBinding &&
    !(
      parent?.kind === "MemberExpression" &&
      (astChild(parent, "object") === node ||
        astChild(parent, "property") === node)
    ) &&
    !(
      parent?.kind === "CallExpression" &&
      astChild(parent, "callee") === node
    ) &&
    !(
      (parent?.kind === "BindingDeclaration" &&
        astChild(parent, "id") === node) ||
      parent?.kind === "FunctionDeclaration" ||
      parent?.kind === "VariablePattern"
    ) &&
    !(
      parent?.kind === "ImportSpecifier" ||
      parent?.kind === "ImportDeclaration"
    ) &&
    !(
      parent?.kind === "TypeReferenceNode" ||
      parent?.kind === "QualifiedTypeReferenceNode"
    ) &&
    !(
      parent?.kind === "FieldEntry" && astChild(parent, "key") === node
    ) &&
    !(parent?.kind === "Parameter" && astChild(parent, "name") === node)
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
    const c = astChild(node, "callee");
    if (isForkDetachTarget(c)) {
      reportDetachedFiber(c?.span || node.span, addAstDiag);
    }
  } else if (node.kind === "PipelineExpression") {
    const r = astChild(node, "right");
    if (isForkDetachTarget(r)) {
      reportDetachedFiber(r?.span || node.span, addAstDiag);
    } else if (r?.kind === "CallExpression") {
      const c = astChild(r, "callee");
      if (isForkDetachTarget(c)) {
        reportDetachedFiber(c?.span || r.span, addAstDiag);
      }
    }
  }

  // Untyped literal error in Effect.fail
  if (node.kind === "CallExpression") {
    const callee = astChild(node, "callee");
    const args = astChildren(node, "args");
    if (isEffectFailTarget(callee) && args.length > 0) {
      const arg = args[0];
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
    const r = astChild(node, "right");
    const left = astChild(node, "left");
    if (
      isEffectFailTarget(r) &&
      (left?.kind === "StringLiteral" || left?.kind === "NumberLiteral")
    ) {
      addAstDiag(
        left.span || node.span,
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
  node: AstInspectNode;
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
  const finalExpr = astChild(node, "finalExpression");
  const isUnit =
    (finalExpr?.kind === "Identifier" ||
      finalExpr?.kind === "UpperIdentifier") &&
    astName(finalExpr) === "Void";
  if (isUnit || isIndependentLiteral(finalExpr)) return;

  // Function parameters shadow module bindings, including
  // inside nested functions. Never follow a shadowed name.
  const shadowed = new Set<string>();
  const collectEnclosingParams = (candidate: AstInspectNode): void => {
    if (
      !candidate.span ||
      !node.span ||
      candidate.span.start.offset > node.span.start.offset ||
      candidate.span.end.offset < node.span.end.offset
    ) {
      return;
    }
    if (candidate.kind === "FunctionExpression") {
      for (const param of astChildren(candidate, "params")) {
        for (const name of collectPatternVars(astChild(param, "name"))) {
          shadowed.add(name);
        }
      }
    }
    for (const [key, value] of Object.entries(asRecord(candidate))) {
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

  for (const statement of astChildren(node, "body")) {
    if (
      statement.kind === "BindingDeclaration" ||
      statement.kind === "EffectBindStatement"
    ) {
      for (const name of collectPatternVars(astChild(statement, "id"))) {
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
    const objNode = n as Record<string, unknown>;
    if (n !== node && objNode.kind === "EffectBlockExpression") return null;
    if (objNode.kind === "CallExpression") {
      const callee = objNode.callee as Record<string, unknown> | undefined;
      if (callee?.kind === "MemberExpression") {
        const obj = (callee.object as { name?: string } | undefined)?.name;
        const prop = (callee.property as { name?: string } | undefined)?.name;
        if (
          !!obj &&
          (imports.effect.has(obj) || imports.scope.has(obj)) &&
          (prop === "addFinalizer" || (allowAcquire && prop === "acquireRelease"))
        ) {
          return {
            name: `${obj}.${prop}`,
            span: objNode.span as Span,
          };
        }
      } else if (callee?.kind === "Identifier") {
        const calleeName = (callee as { name?: string }).name;
        if (
          (!!calleeName && imports.finalizer.has(calleeName)) ||
          (allowAcquire && !!calleeName && imports.acquire.has(calleeName))
        ) {
          return {
            name: calleeName,
            span: objNode.span as Span,
          };
        }
      }
    }
    for (const k of Object.keys(objNode)) {
      if (k === "span") continue;
      const val = objNode[k];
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
  for (const stmt of astChildren(node, "body")) {
    const returnsBinding =
      finalExpr?.kind === "Identifier" &&
      stmt.kind === "EffectBindStatement" &&
      astName(astChild(stmt, "id")) === astName(finalExpr);
    const res = findFinalizer(stmt, returnsBinding);
    if (res) {
      detectedCall = res;
      break;
    }
  }
  if (!detectedCall && finalExpr) {
    detectedCall = findFinalizer(finalExpr, false);
  }

  // Follow resources through aliases, returned containers and
  // captured closures. An eagerly read property can be an
  // independent value, but a closure reading it captures the
  // resource itself for later use.
  if (!detectedCall && finalExpr) {
    const bindings = new Map<string, AstInspectNode>();
    for (const item of rootAst.body) {
      const decl =
        item.kind === "ExportDeclaration" ? item.declaration : item;
      if (decl.kind === "BindingDeclaration" && decl.id.kind === "Identifier") {
        bindings.set(decl.id.name, decl.init);
      }
    }
    for (const name of shadowed) bindings.delete(name);
    for (const stmt of astChildren(node, "body")) {
      if (stmt.kind === "BindingDeclaration") {
        const name = astName(astChild(stmt, "id"));
        const init = astChild(stmt, "init");
        if (name && init) bindings.set(name, init);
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
        span: source.span ?? node.span!,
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
  node: AstInspectNode;
  parent: AstInspectNode | null | undefined;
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
    for (const entry of astChildren(node, "entries")) {
      if (entry.kind === "FieldEntry") {
        const key = astName(astChild(entry, "key"));
        const entryVal = astChild(entry, "value");
        const val =
          astString(entryVal, "raw") ||
          astString(astChildren(entryVal, "parts")[0], "value");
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
  let succeedCallee: AstInspectNode | null = null;
  let succeedValue: AstInspectNode | null = null;
  if (node.kind === "CallExpression") {
    succeedCallee = astChild(node, "callee");
    succeedValue = astChildren(node, "args")[0] ?? null;
  } else if (node.kind === "PipelineExpression") {
    succeedCallee = astChild(node, "right");
    succeedValue = astChild(node, "left");
  }
  const succeedMember = getMemberNames(succeedCallee);
  const isSucceed =
    (succeedMember?.object === "Effect" &&
      succeedMember.property === "succeed") ||
    (succeedCallee?.kind === "Identifier" &&
      astName(succeedCallee) === "succeed");
  if (
    isSucceed &&
    succeedValue &&
    ((succeedValue.kind === "CallExpression" &&
      !isPureDataConstructor(succeedValue)) ||
      succeedValue.kind === "NewExpression")
  ) {
    addAstDiag(
      succeedValue.span || node.span,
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
    for (const stmt of astChildren(node, "body")) {
      const effExpr =
        stmt.kind === "EffectBindStatement" ||
        stmt.kind === "EffectDiscardStatement"
          ? astChild(stmt, "effect")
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

  if (
    node.kind === "EffectBlockExpression" &&
    !astBool(node, "unscoped")
  ) {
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
