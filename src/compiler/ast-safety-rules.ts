import { localBindings } from "../ast/local-bindings.js";
import { JS_ERROR_NAMES } from "../js-error-names.js";
import type { ASTNode, Program, Span } from "../ast/types.js";
import {
  astChild,
  astChildren,
  astName,
  astString,
  getMemberNames,
  type AstInspectNode,
} from "./ast-inspection-dynamic.js";
import { getEffectRunnerName } from "./entry-rules.js";
import type { RuleDiagnostic } from "./rules/diagnostic.js";
import type { ModuleIndex } from "./rules/module-exports.js";
import {
  createPureDataConstructorChecker,
  type PureConstructorPredicate,
} from "./pure-constructors.js";
import { INPLACE_MUTATING_METHODS } from "./typescript7-mutation-receivers.js";
import { throwingAccessorResolver } from "./throwing-accessors.js";
import {
  CONSOLE_METHODS,
  EXACT_MEMBER_CALL_SPECS,
  MEMBER_REFERENCE_HIDDEN_INPUTS,
  NATIVE_TIMERS,
  processPropertySuggestion,
  type DiagnosticSpec,
} from "./ast-safety-specs.js";

function isEffectMethod(
  target: AstInspectNode | null,
  method: string,
): boolean {
  const member = getMemberNames(target);
  return (
    (member?.object === "Effect" && member.property === method) ||
    (target?.kind === "Identifier" && astName(target) === method)
  );
}

function emitSpec(
  addAstDiag: RuleDiagnostic,
  span: Span | undefined,
  spec: DiagnosticSpec,
): void {
  addAstDiag(
    span,
    spec.code,
    spec.message,
    spec.severity,
    spec.rationale,
    spec.suggestion,
  );
}

function checkMemberCall(
  node: AstInspectNode,
  o: string | undefined,
  p: string | undefined,
  argCount: number,
  isEntry: boolean,
  addAstDiag: RuleDiagnostic,
): void {
  if (
    (o === "Semaphore" || (o && /semaphore|sem/i.test(o))) &&
    (p === "take" || p === "release")
  ) {
    addAstDiag(
      node.span,
      "MANUAL_SEMAPHORE",
      `Manual semaphore permit management leaks permits on fiber interruption. Use 'withPermits' instead.`,
      "error",
      "Manually calling take and release on a semaphore leaks permits if the fiber is interrupted or fails between take and release.",
      "Wrap the critical section in 'semaphore.withPermits(n)(effect)' for guaranteed permit acquisition and release.",
    );
    return;
  }
  if (o === "Queue" && p === "unbounded") {
    addAstDiag(
      node.span,
      "UNBOUNDED_QUEUE",
      `Queue created with infinite capacity. High-volume producers can exhaust memory without backpressure. Prefer 'Queue.bounded(capacity)' or 'Queue.make({ capacity })'.`,
      "warning",
      "Unbounded queues buffer work indefinitely without limit. If producers outpace consumers, the queue will grow until memory is exhausted.",
      "Specify a bounded capacity with 'Queue.bounded(capacity)' or 'Queue.make({ capacity })'.",
    );
    return;
  }
  if (o === "Queue" && p === "make" && argCount === 0) {
    addAstDiag(
      node.span,
      "UNBOUNDED_QUEUE",
      `Queue created with infinite capacity. High-volume producers can exhaust memory without backpressure. Prefer 'Queue.bounded(capacity)' or specify '{ capacity: 1024 }'.`,
      "warning",
      "Queue.make() defaults to unbounded capacity in Effect v4.",
      "Specify a bounded capacity with 'Queue.bounded(capacity)' or 'Queue.make({ capacity })'.",
    );
    return;
  }
  const exactSpec =
    o && p ? EXACT_MEMBER_CALL_SPECS.get(`${o}.${p}`) : undefined;
  if (exactSpec) {
    emitSpec(addAstDiag, node.span, exactSpec);
    return;
  }
  if (
    (o === "globalThis" || o === "window") &&
    p &&
    (NATIVE_TIMERS.has(p) || p === "fetch")
  ) {
    addAstDiag(
      node.span,
      "NATIVE_API",
      `\`${o}.${p}\` is an unmanaged native API. In FunkScript, use Effect services instead.`,
      "error",
      "Unmanaged native APIs bypass Effect cancellation and tracing.",
      "Use Effect services ('Effect.sleep', '@effect/platform' HttpClient).",
    );
    return;
  }
  if (o === "Reflect") {
    addAstDiag(
      node.span,
      "UNSAFE_REFLECT",
      `\`Reflect.${p}\` is an unsafe reflection escape hatch that bypasses static type safety.`,
      "warning",
      "Reflective property access and dynamic invocation bypass FunkScript's static type and schema guarantees.",
      "Use `Schema.decodeUnknownOption`, `Record.*`, or type-guard narrowing in `match` instead.",
    );
    return;
  }
  if (!isEntry && o === "console" && p && CONSOLE_METHODS.has(p)) {
    addAstDiag(
      node.span,
      "NATIVE_API",
      `\`console.${p}\` writes unmanaged output to global stream. In FunkScript library code, use Effect's 'Console.${p}' service to keep logging contextual, traceable, and testable.`,
      "error",
      "Direct console logging in library code bypasses Effect's Logger services and cannot be intercepted or silenced in tests.",
      `Use \`Console.${p}\` from 'effect'.`,
    );
  }
}

function checkCallExpression(
  node: AstInspectNode,
  currentInMut: boolean,
  isEntry: boolean,
  mutationReceiver: (
    span: Span,
    method: string,
  ) => "array" | "other" | "unknown" | undefined,
  checkThrowingAccessor: (
    target: AstInspectNode | null,
    span: Span | undefined,
  ) => boolean,
  addAstDiag: RuleDiagnostic,
): void {
  const callee = astChild(node, "callee");
  const calleeMember = getMemberNames(callee);
  const calleeName = astName(callee);
  const nodeArgs = astChildren(node, "args");
  let rootReceiver: AstInspectNode | null = astChild(callee, "object");
  while (rootReceiver?.kind === "MemberExpression") {
    rootReceiver = astChild(rootReceiver, "object");
  }
  const isNamespaceOrClassRooted = rootReceiver?.kind === "UpperIdentifier";
  const method = calleeMember?.property;
  const property = astChild(callee, "property");
  const receiver =
    method && property?.span && INPLACE_MUTATING_METHODS.has(method)
      ? mutationReceiver(property.span, method)
      : undefined;

  if (
    !currentInMut &&
    method &&
    INPLACE_MUTATING_METHODS.has(method) &&
    (receiver === "array" ||
      (receiver !== "other" && !isNamespaceOrClassRooted))
  ) {
    addAstDiag(
      node.span,
      "INPLACE_MUTATION",
      `In-place mutation '.${method}()' is quarantined in FunkScript. Arrays are immutable by default outside 'mut (draft) =>' blocks.`,
      "error",
      "Direct array mutation outside draft proxy blocks causes accidental state pollution.",
      `Use immutable functional alternatives (e.g. 'Array.append', 'Array.modify') or wrap local mutations in 'mut (draft) => { ... }'.`,
    );
    return;
  }
  if (
    (callee?.kind === "UpperIdentifier" || callee?.kind === "Identifier") &&
    calleeName &&
    JS_ERROR_NAMES.has(calleeName)
  ) {
    addAstDiag(
      node.span,
      "THROW",
      `\`${calleeName}(...)\` constructs an unmanaged JavaScript exception. In FunkScript, declare domain failures with 'error Name = { ... }' or fail within Effect using 'Effect.fail' or 'Effect.die'.`,
      "error",
      "FunkScript avoids raw JavaScript Error exceptions in favor of typed errors or explicit defects.",
      "Declare a typed error using `error Name = { ... }` or use `Effect.dieMessage(...)`.",
    );
    return;
  }
  if (callee?.kind === "Identifier" && calleeName === "fetch") {
    addAstDiag(
      node.span,
      "NATIVE_API",
      "`fetch` is an unmanaged native HTTP client returning an untyped Promise. In FunkScript, use '@effect/platform' HttpClient or lift with 'js fetch(...)'.",
      "error",
      "Bare fetch returns an unmanaged Promise without typed errors or retry policies.",
      "Use '@effect/platform' HttpClient or lift with `js fetch(...)`.",
    );
    return;
  }
  if (
    callee?.kind === "Identifier" &&
    calleeName &&
    NATIVE_TIMERS.has(calleeName)
  ) {
    addAstDiag(
      node.span,
      "NATIVE_API",
      `\`${calleeName}\` is an unmanaged native timer. Time and scheduling are Effect services; use 'Effect.sleep' or 'Schedule.spaced' to ensure fibers can be interrupted and tested deterministically.`,
      "error",
      "Native timers run outside Effect's fiber scheduler, leak when tasks are cancelled, and cannot be controlled with TestClock.",
      "Replace with `Effect.sleep(...)` or `Schedule.spaced(...)`.",
    );
    return;
  }
  if (checkThrowingAccessor(callee, node.span)) return;
  if (callee?.kind === "UpperIdentifier" && calleeName === "Date") {
    addAstDiag(
      node.span,
      "HIDDEN_INPUT",
      "`Date()` is a hidden input. Time is an Effect service; use 'Clock.currentTimeMillis' or 'DateTime.now' to make code testable.",
      "error",
      "Time and randomness are Effect services; reading global non-deterministic constructors creates flaky tests.",
      "Replace `Date()` with `now <- Clock.currentTimeMillis` or `DateTime.now`.",
    );
    return;
  }
  if (calleeMember) {
    checkMemberCall(
      node,
      calleeMember.object,
      calleeMember.property,
      nodeArgs.length,
      isEntry,
      addAstDiag,
    );
  }
}

function isNonValueIdentifierPosition(
  node: AstInspectNode,
  parent: AstInspectNode | null | undefined,
): boolean {
  if (!parent) return false;
  if (
    parent.kind === "MemberExpression" &&
    astChild(parent, "property") === node
  ) {
    return true;
  }
  if (parent.kind === "CallExpression" && astChild(parent, "callee") === node) {
    return true;
  }
  if (
    (parent.kind === "BindingDeclaration" && astChild(parent, "id") === node) ||
    parent.kind === "FunctionDeclaration" ||
    parent.kind === "VariablePattern"
  ) {
    return true;
  }
  if (
    parent.kind === "ImportSpecifier" ||
    parent.kind === "ImportDeclaration" ||
    parent.kind === "TypeReferenceNode" ||
    parent.kind === "QualifiedTypeReferenceNode"
  ) {
    return true;
  }
  return false;
}

function checkBareIdentifier(
  node: AstInspectNode,
  parent: AstInspectNode | null | undefined,
  addAstDiag: RuleDiagnostic,
): void {
  const nodeName = astName(node);
  if (!nodeName || isNonValueIdentifierPosition(node, parent)) return;

  if (nodeName === "fetch") {
    addAstDiag(
      node.span,
      "NATIVE_API",
      "`fetch` is an unmanaged native HTTP client returning an untyped Promise. In FunkScript, use '@effect/platform' HttpClient or lift with 'js fetch(...)'.",
      "error",
      "Bare fetch returns an unmanaged Promise without typed errors or retry policies.",
      "Use '@effect/platform' HttpClient or lift with `js fetch(...)`.",
    );
    return;
  }
  if (NATIVE_TIMERS.has(nodeName)) {
    addAstDiag(
      node.span,
      "NATIVE_API",
      `\`${nodeName}\` is an unmanaged native timer. Time and scheduling are Effect services; use 'Effect.sleep' or 'Schedule.spaced'.`,
      "error",
      "Native timers run outside Effect's fiber scheduler and cannot be controlled with TestClock.",
      "Replace with `Effect.sleep(...)` or `Schedule.spaced(...)`.",
    );
    return;
  }
  if (JS_ERROR_NAMES.has(nodeName)) {
    addAstDiag(
      node.span,
      "THROW",
      `\`${nodeName}\` is an unmanaged JavaScript exception constructor. In FunkScript, declare domain failures with 'error Name = { ... }' or fail within Effect using 'Effect.fail' or 'Effect.die'.`,
      "error",
      "FunkScript avoids raw JavaScript Error exceptions in favor of typed errors or explicit defects.",
      "Declare a typed error using `error Name = { ... }` or use `Effect.dieMessage(...)`.",
    );
  }
}

function checkMemberExpression(
  node: AstInspectNode,
  parent: AstInspectNode | null | undefined,
  hasUserProcessBinding: (node: AstInspectNode) => boolean | undefined,
  addAstDiag: RuleDiagnostic,
): void {
  const nodeObj = astChild(node, "object");
  const nodeProp = astChild(node, "property");
  if (
    nodeObj?.kind === "IndexExpression" &&
    astChild(nodeObj, "index")?.kind !== "StringLiteral"
  ) {
    addAstDiag(
      node.span,
      "INDEX_OPTION_PROPERTY",
      "Array indexing returns an Option<T>. Unwrap with match, Option.map, or Option.getOrElse before accessing properties.",
      "error",
      "In FunkScript's Pit of Success, array indexing returns an Option<T> to prevent runtime undefined errors. Direct property access on an Option reads undefined at runtime.",
      "Unwrap with match, Option.map, or Option.getOrElse before accessing properties.",
    );
  }
  const o = astName(nodeObj);
  const p = astName(nodeProp);
  if (parent?.kind !== "CallExpression" && o && p) {
    const hiddenMsg = MEMBER_REFERENCE_HIDDEN_INPUTS.get(`${o}.${p}`);
    if (hiddenMsg) {
      addAstDiag(node.span, "HIDDEN_INPUT", hiddenMsg, "error");
    }
  }
  if (
    nodeObj?.kind === "Identifier" &&
    (o === "process" || o === "Bun" || o === "Deno") &&
    p === "exit" &&
    !(o === "process" && hasUserProcessBinding(node))
  ) {
    addAstDiag(
      node.span,
      "PROCESS_EXIT",
      `\`${o}.exit\` aborts the runtime immediately and skips Effect Scope finalizers.`,
      "error",
      "Calling `.exit()` bypasses structured concurrency cleanup and resource finalizers.",
      "Return a typed failure (`Effect.fail(...)`) and run the root program with `BunRuntime.runMain` or `NodeRuntime.runMain`.",
    );
  }
}

function checkEffectRunnerInLibrary(
  node: AstInspectNode,
  addAstDiag: RuleDiagnostic,
): void {
  let runnerName: string | null = null;
  let runnerSpan: Span | null = null;

  if (node.kind === "CallExpression") {
    const callee = astChild(node, "callee");
    runnerName = getEffectRunnerName(callee as unknown as ASTNode);
    runnerSpan = callee?.span || node.span || null;
  } else if (node.kind === "PipelineExpression") {
    const r = astChild(node, "right");
    const target = r?.kind === "CallExpression" ? astChild(r, "callee") : r;
    runnerName = getEffectRunnerName(target as unknown as ASTNode);
    runnerSpan = target?.span || r?.span || node.span || null;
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
}

function checkAmbientProcessInLibrary(
  node: AstInspectNode,
  parent: AstInspectNode | null | undefined,
  hasUserProcessBinding: (node: AstInspectNode) => boolean | undefined,
  addAstDiag: RuleDiagnostic,
): void {
  if (node.kind === "MemberExpression") {
    const obj = astChild(node, "object");
    const prop = astChild(node, "property");
    const objName = astName(obj);
    const propName = astName(prop);
    if (obj?.kind !== "Identifier") return;

    if (
      (objName === "process" || objName === "Deno" || objName === "Bun") &&
      propName === "env" &&
      !(objName === "process" && hasUserProcessBinding(node))
    ) {
      addAstDiag(
        node.span,
        "ENV_GLOBAL",
        `\`${objName}.env\` reads environment configuration directly from global state. In FunkScript, library code should declare configuration dependencies using Effect's 'Config' service, or receive configuration as parameters.`,
        "error",
        "Reading global environment variables in library code couples modules to ambient state and makes testing and re-configuration difficult.",
        "Use Effect 'Config' (e.g. `Config.string('VAR')`) or pass configuration explicitly as arguments.",
      );
      return;
    }

    if (
      objName === "process" &&
      !hasUserProcessBinding(node) &&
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
    return;
  }

  if (
    node.kind === "Identifier" &&
    astName(node) === "process" &&
    !hasUserProcessBinding(node) &&
    !isNonValueIdentifierPosition(node, parent) &&
    !(
      parent?.kind === "MemberExpression" && astChild(parent, "object") === node
    ) &&
    !(parent?.kind === "FieldEntry" && astChild(parent, "key") === node) &&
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
}

function checkUntypedFailInLibrary(
  node: AstInspectNode,
  addAstDiag: RuleDiagnostic,
): void {
  let failArg: AstInspectNode | null = null;
  if (node.kind === "CallExpression") {
    const callee = astChild(node, "callee");
    if (isEffectMethod(callee, "fail")) {
      failArg = astChildren(node, "args")[0] ?? null;
    }
  } else if (node.kind === "PipelineExpression") {
    const right = astChild(node, "right");
    if (isEffectMethod(right, "fail")) {
      failArg = astChild(node, "left");
    }
  }
  if (
    failArg &&
    (failArg.kind === "StringLiteral" || failArg.kind === "NumberLiteral")
  ) {
    addAstDiag(
      failArg.span || node.span,
      "UNTYPED_ERROR",
      "`Effect.fail` with untyped literal. In FunkScript, library domain errors should be tagged (using Schema.TaggedError or Data.TaggedError) to enable type-safe error discrimination with 'catchTag'.",
      "warning",
      "Failing with raw strings or numbers prevents callers from discriminating errors with catchTag or pattern matching.",
      "Define a tagged error schema or use `Data.TaggedError` to represent expected failures.",
    );
  }
}

function checkLibraryNode(
  node: AstInspectNode,
  parent: AstInspectNode | null | undefined,
  hasUserProcessBinding: (node: AstInspectNode) => boolean | undefined,
  addAstDiag: RuleDiagnostic,
): void {
  // §1.10: Running Effects mid-program
  checkEffectRunnerInLibrary(node, addAstDiag);
  // §1.11: Reading globals for configuration and ambient process state
  checkAmbientProcessInLibrary(node, parent, hasUserProcessBinding, addAstDiag);

  // §1.13: Detached fibers (CallExpression visitor handles `x |> Effect.forkDetach()`)
  const detachedTarget =
    node.kind === "CallExpression"
      ? astChild(node, "callee")
      : node.kind === "PipelineExpression"
        ? (() => {
            const right = astChild(node, "right");
            return right?.kind !== "CallExpression" ? right : null;
          })()
        : null;
  if (isEffectMethod(detachedTarget, "forkDetach")) {
    addAstDiag(
      detachedTarget?.span || node.span,
      "DETACHED_FIBER",
      "`Effect.forkDetach` creates a detached fiber nobody owns. It keeps running after its caller is interrupted. Use 'Effect.forkScoped' (tied to Scope) or 'Effect.forkChild' (tied to parent fiber) to ensure structured concurrency.",
      "error",
      "Detached fibers leak beyond the lifetime of the caller with no owner.",
      "Use `Effect.forkScoped` (tied to Scope) or `Effect.forkChild` (tied to parent fiber), or long-lived background work in `Layer.effectDiscard(Effect.forkScoped(...))`.",
    );
  }

  // § Pit of Success: Untyped literal error in Effect.fail
  checkUntypedFailInLibrary(node, addAstDiag);
}

function checkRecordConcurrency(
  node: AstInspectNode,
  addAstDiag: RuleDiagnostic,
): void {
  for (const entry of astChildren(node, "entries")) {
    if (entry.kind !== "FieldEntry") continue;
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

function checkEagerSucceed(
  node: AstInspectNode,
  isPureDataConstructor: PureConstructorPredicate,
  addAstDiag: RuleDiagnostic,
): void {
  let succeedCallee: AstInspectNode | null = null;
  let succeedValue: AstInspectNode | null = null;
  if (node.kind === "CallExpression") {
    succeedCallee = astChild(node, "callee");
    succeedValue = astChildren(node, "args")[0] ?? null;
  } else if (node.kind === "PipelineExpression") {
    succeedCallee = astChild(node, "right");
    succeedValue = astChild(node, "left");
  }
  if (
    isEffectMethod(succeedCallee, "succeed") &&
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
  if (prop !== "get" && prop !== "set") return null;

  if ((obj as { name?: string } | undefined)?.name === "Ref") {
    const args = e.args as unknown[] | undefined;
    const firstArg = args?.[0] as Record<string, unknown> | undefined;
    if (
      firstArg &&
      (firstArg.kind === "Identifier" || firstArg.kind === "UpperIdentifier")
    ) {
      return { type: prop, refName: firstArg.name as string };
    }
    return null;
  }
  if (obj?.kind === "Identifier" || obj?.kind === "UpperIdentifier") {
    return { type: prop, refName: obj.name as string };
  }
  return null;
}

function checkRefRace(node: AstInspectNode, addAstDiag: RuleDiagnostic): void {
  const readRefs = new Set<string>();
  for (const stmt of astChildren(node, "body")) {
    const effExpr =
      stmt.kind === "EffectBindStatement" ||
      stmt.kind === "EffectDiscardStatement"
        ? astChild(stmt, "effect")
        : null;
    if (!effExpr) continue;
    const op = getRefOp(effExpr);
    if (!op) continue;
    if (op.type === "get") {
      readRefs.add(op.refName);
    } else if (readRefs.has(op.refName)) {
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

/** Source-level checks with optional type information for mutation receivers. */
export function createAstSafetyRule(
  ast: Program,
  isEntry: boolean,
  addAstDiag: RuleDiagnostic,
  mutationReceiver: (
    span: Span,
    method: string,
  ) => "array" | "other" | "unknown" | undefined,
  moduleIndex?: ModuleIndex,
  currentPath?: string,
): (
  node: AstInspectNode,
  parent: AstInspectNode | null | undefined,
  currentInMut: boolean,
) => void {
  let bindings: ReturnType<typeof localBindings> | undefined;
  const isLocal = (name: string, offset: number) =>
    (bindings ??= localBindings(ast))(name, offset);
  const isPureDataConstructor = createPureDataConstructorChecker(
    ast,
    (name, offset) => Boolean(isLocal(name, offset)),
    moduleIndex,
    currentPath,
  );
  const resolveAccessor = throwingAccessorResolver(ast, isLocal);
  function checkThrowingAccessor(
    target: AstInspectNode | null,
    span: Span | undefined,
  ) {
    const match = resolveAccessor(target);
    if (!match) return false;
    const { owner, label } = match;
    addAstDiag(
      span,
      "THROW",
      `\`${label}\` throws an unhandled exception at runtime. Handle absence or failure with pattern matching or lift to Effect.`,
      "error",
      "FunkScript disallows runtime throwing methods.",
      `Use \`${owner}.getOrElse\`, \`${owner}.match\`, or \`Effect.from${owner}\`.`,
    );
    return true;
  }

  const importedProcess = ast.body.some(
    (decl) =>
      decl.kind === "ImportDeclaration" &&
      !decl.isTypeOnly &&
      !["node:process", "process"].includes(decl.source.raw.slice(1, -1)) &&
      (decl.defaultBinding?.name === "process" ||
        decl.namespaceBinding?.name === "process" ||
        decl.specifiers.some(
          (spec) => !spec.isTypeOnly && spec.local.name === "process",
        )),
  );
  const hasUserProcessBinding = (node: AstInspectNode): boolean =>
    Boolean(
      importedProcess ||
      (node.span && isLocal("process", node.span.start.offset)),
    );

  return (node, parent, currentInMut) => {
    if (node.kind === "CallExpression") {
      checkCallExpression(
        node,
        currentInMut,
        isEntry,
        mutationReceiver,
        checkThrowingAccessor,
        addAstDiag,
      );
    }

    if (node.kind === "Identifier" || node.kind === "UpperIdentifier") {
      checkBareIdentifier(node, parent, addAstDiag);
    } else if (node.kind === "PipelineExpression") {
      const r = astChild(node, "right");
      // Calls are checked when the visitor reaches the call expression.
      if (r?.kind !== "CallExpression") {
        checkThrowingAccessor(r, r?.span ?? node.span);
      }
    } else if (node.kind === "MemberExpression") {
      checkMemberExpression(node, parent, hasUserProcessBinding, addAstDiag);
    }

    if (!isEntry) {
      checkLibraryNode(node, parent, hasUserProcessBinding, addAstDiag);
    }

    if (node.kind === "RecordExpression") {
      checkRecordConcurrency(node, addAstDiag);
    }

    checkEagerSucceed(node, isPureDataConstructor, addAstDiag);

    if (
      node.kind === "EffectBlockExpression" ||
      node.kind === "ParBlockExpression"
    ) {
      checkRefRace(node, addAstDiag);
    }
  };
}
