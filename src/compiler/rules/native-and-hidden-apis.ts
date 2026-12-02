import type { ASTNode, CallExpression, Span } from "../../ast/types.js";
import { getMemberNames } from "../ast-inspection.js";
import type { RuleDiagnostic } from "./diagnostic.js";

const INPLACE_MUTATING_METHODS = new Set([
  "push",
  "pop",
  "shift",
  "unshift",
  "splice",
  "sort",
  "reverse",
]);

const ERROR_CONSTRUCTORS = new Set([
  "Error",
  "TypeError",
  "RangeError",
  "SyntaxError",
  "ReferenceError",
  "EvalError",
  "URIError",
]);

const NATIVE_TIMERS = new Set([
  "setTimeout",
  "setInterval",
  "clearTimeout",
  "clearInterval",
]);

const CONSOLE_METHODS = new Set(["log", "error", "warn", "info"]);

interface HiddenInputSpec {
  message: (callSuffix: string) => string;
  explanation?: string;
  suggestedAction?: string;
}

const HIDDEN_INPUT_MEMBERS: Record<string, HiddenInputSpec> = {
  "Date.now": {
    message: (suffix) =>
      `\`Date.now${suffix}\` is a hidden input. Time is an Effect service; use 'Clock.currentTimeMillis' or 'DateTime.now' to make code testable.`,
    explanation:
      "Time and randomness are Effect services; reading global non-deterministic APIs creates flaky tests.",
    suggestedAction:
      "Replace `Date.now()` with `now <- Clock.currentTimeMillis` or `DateTime.now`.",
  },
  "Math.random": {
    message: (suffix) =>
      `\`Math.random${suffix}\` is a hidden input. Randomness is an Effect service; use 'Random.nextInt', 'Random.next', or 'Random.nextIntBetween' to make code testable.`,
    explanation:
      "Randomness is an Effect service; reading global non-deterministic Math.random creates non-reproducible bugs.",
    suggestedAction:
      "Replace `Math.random()` with `Random.nextInt` or `Random.next` from the Effect Random service.",
  },
  "performance.now": {
    message: (suffix) =>
      `\`performance.now${suffix}\` is a hidden input. Time is an Effect service; use 'Clock.currentTimeNanos' or 'Clock.currentTimeMillis' to make code testable.`,
    explanation:
      "Time is an Effect service; use Clock to measure duration deterministically.",
    suggestedAction:
      "Replace `performance.now()` with `Clock.currentTimeNanos`.",
  },
  "crypto.randomUUID": {
    message: (suffix) =>
      `\`crypto.randomUUID${suffix}\` is a hidden input. Randomness is an Effect service; use 'Random' or 'UUID' schemas to make code testable.`,
    explanation:
      "Randomness is an Effect service; reading crypto directly creates non-reproducible states in tests.",
    suggestedAction: "Use Effect's Random service or validated UUID schemas.",
  },
  "crypto.getRandomValues": {
    message: (suffix) =>
      `\`crypto.getRandomValues${suffix}\` is a hidden input. Randomness is an Effect service; use 'Random' to make code testable.`,
    explanation:
      "Randomness is an Effect service; reading crypto directly creates non-reproducible states in tests.",
    suggestedAction: "Use Effect's Random service.",
  },
};

function reportGetOrThrow(
  span: Span | undefined,
  targetName: string,
  optionOrEither: string,
  pipelineStyle: boolean,
  addAstDiag: RuleDiagnostic,
): void {
  addAstDiag(
    span,
    "THROW",
    pipelineStyle
      ? `\`${targetName}\` throws an unhandled exception at runtime. In FunkScript, handle absence or failure safely using 'getOrElse', pattern matching ('match'), or lift to Effect.`
      : `\`${targetName}\` throws an unhandled exception at runtime. In FunkScript, handle absence or failure safely using '${optionOrEither}.getOrElse', pattern matching ('match'), or lift with 'Effect.from${optionOrEither}'.`,
    "error",
    "FunkScript disallows runtime throwing methods.",
    `Use \`${optionOrEither}.getOrElse\`, \`${optionOrEither}.match\`, or \`Effect.from${optionOrEither}\`.`,
  );
}

function checkPipelineGetOrThrowTarget(
  target: ASTNode | null | undefined,
  fallbackSpan: Span | undefined,
  addAstDiag: RuleDiagnostic,
): boolean {
  const member = getMemberNames(target);
  const name =
    target && "name" in target && typeof target.name === "string"
      ? target.name
      : undefined;
  if (
    (member &&
      (member.object === "Option" || member.object === "Either") &&
      (member.property === "getOrThrow" ||
        member.property === "getOrThrowWith")) ||
    (target?.kind === "Identifier" &&
      (target.name === "getOrThrow" || target.name === "getOrThrowWith"))
  ) {
    const targetName = member
      ? `${member.object}.${member.property}`
      : (name ?? "getOrThrow");
    const optionOrEither = member?.object ?? "Option";
    reportGetOrThrow(
      (target && "span" in target ? target.span : undefined) || fallbackSpan,
      targetName,
      optionOrEither,
      true,
      addAstDiag,
    );
    return true;
  }
  return false;
}

function checkCallExpressionRules(
  node: CallExpression,
  currentInMut: boolean,
  isEntry: boolean,
  addAstDiag: RuleDiagnostic,
): void {
  const callee = node.callee;
  const calleeMember = getMemberNames(callee);
  const calleeName =
    callee.kind === "Identifier" || callee.kind === "UpperIdentifier"
      ? callee.name
      : undefined;
  const nodeArgs = node.args;

  if (
    !currentInMut &&
    calleeMember?.property &&
    INPLACE_MUTATING_METHODS.has(calleeMember.property)
  ) {
    addAstDiag(
      node.span,
      "INPLACE_MUTATION",
      `In-place mutation '.${calleeMember.property}()' is quarantined in FunkScript. Arrays are immutable by default outside 'mut (draft) =>' blocks.`,
      "error",
      "Direct array mutation outside draft proxy blocks causes accidental state pollution.",
      `Use immutable functional alternatives (e.g. 'Array.append', 'Array.modify') or wrap local mutations in 'mut (draft) => { ... }'.`,
    );
    return;
  }

  if (
    (callee?.kind === "UpperIdentifier" || callee?.kind === "Identifier") &&
    calleeName &&
    ERROR_CONSTRUCTORS.has(calleeName)
  ) {
    addAstDiag(
      node.span,
      "THROW",
      `\`${calleeName}(...)\` constructs an unmanaged JavaScript exception. In FunkScript, declare domain failures with 'error Name { ... }' or fail within Effect using 'Effect.fail' or 'Effect.die'.`,
      "error",
      "FunkScript avoids raw JavaScript Error exceptions in favor of typed errors or explicit defects.",
      "Declare a typed error using `error Name { ... }` or use `Effect.dieMessage(...)`.",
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

  if (
    callee?.kind === "Identifier" &&
    (calleeName === "getOrThrow" || calleeName === "getOrThrowWith")
  ) {
    addAstDiag(
      node.span,
      "THROW",
      `\`${calleeName}\` throws an unhandled exception at runtime. In FunkScript, handle absence or failure safely using 'getOrElse', pattern matching ('match'), or lift with 'Effect.fromOption'.`,
      "error",
      "FunkScript disallows runtime throwing methods.",
      "Use `Option.getOrElse`, `Option.match`, or `Effect.fromOption`.",
    );
    return;
  }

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

  if (!calleeMember) return;

  const o = calleeMember.object;
  const p = calleeMember.property;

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
  } else if (o === "Queue" && p === "unbounded") {
    addAstDiag(
      node.span,
      "UNBOUNDED_QUEUE",
      `Queue created with infinite capacity. High-volume producers can exhaust memory without backpressure. Prefer 'Queue.bounded(capacity)' or 'Queue.make({ capacity })'.`,
      "warning",
      "Unbounded queues buffer work indefinitely without limit. If producers outpace consumers, the queue will grow until memory is exhausted.",
      "Specify a bounded capacity with 'Queue.bounded(capacity)' or 'Queue.make({ capacity })'.",
    );
  } else if (o === "Queue" && p === "make" && nodeArgs.length === 0) {
    addAstDiag(
      node.span,
      "UNBOUNDED_QUEUE",
      `Queue created with infinite capacity. High-volume producers can exhaust memory without backpressure. Prefer 'Queue.bounded(capacity)' or specify '{ capacity: 1024 }'.`,
      "warning",
      "Queue.make() defaults to unbounded capacity in Effect v4.",
      "Specify a bounded capacity with 'Queue.bounded(capacity)' or 'Queue.make({ capacity })'.",
    );
  } else if (o && p && `${o}.${p}` in HIDDEN_INPUT_MEMBERS) {
    const spec = HIDDEN_INPUT_MEMBERS[`${o}.${p}`];
    addAstDiag(
      node.span,
      "HIDDEN_INPUT",
      spec.message("()"),
      "error",
      spec.explanation,
      spec.suggestedAction,
    );
  } else if (o === "JSON" && p === "parse") {
    addAstDiag(
      node.span,
      "THROW",
      "`JSON.parse` is an unmanaged API that throws SyntaxError on invalid input. In FunkScript, decode JSON safely using Effect's 'Schema.parseJson' or 'Schema.decodeUnknown'.",
      "error",
      "JSON.parse throws raw exceptions on malformed input.",
      "Use `Schema.parseJson(MySchema)` or `Schema.decodeUnknown(MySchema)`.",
    );
  } else if (
    (o === "Option" || o === "Either") &&
    (p === "getOrThrow" || p === "getOrThrowWith")
  ) {
    reportGetOrThrow(node.span, `${o}.${p}`, o, false, addAstDiag);
  } else if (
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
  } else if (o === "Reflect") {
    addAstDiag(
      node.span,
      "UNSAFE_REFLECT",
      `\`Reflect.${p}\` is an unsafe reflection escape hatch that bypasses static type safety.`,
      "warning",
      "Reflective property access and dynamic invocation bypass FunkScript's static type and schema guarantees.",
      "Use `Schema.decodeUnknownOption`, `Record.*`, or type-guard narrowing in `match` instead.",
    );
  } else if (!isEntry && o === "console" && p && CONSOLE_METHODS.has(p)) {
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

/** Check native JS API, mutation, throw, reflection, and hidden-input rules on one AST node. */
export function checkNativeAndHiddenApiRules(options: {
  node: ASTNode;
  parent: ASTNode | null | undefined;
  currentInMut: boolean;
  isEntry: boolean;
  hasUserProcessBinding: boolean;
  addAstDiag: RuleDiagnostic;
}): void {
  const {
    node,
    parent,
    currentInMut,
    isEntry,
    hasUserProcessBinding,
    addAstDiag,
  } = options;

  if (node.kind === "CallExpression") {
    checkCallExpressionRules(node, currentInMut, isEntry, addAstDiag);
  }

  if (node.kind === "Identifier" || node.kind === "UpperIdentifier") {
    const isProp =
      parent?.kind === "MemberExpression" && parent.property === node;
    const isCallee =
      parent?.kind === "CallExpression" && parent.callee === node;
    const isBinding =
      (parent?.kind === "BindingDeclaration" && parent.id === node) ||
      parent?.kind === "VariablePattern";
    const isImport =
      parent?.kind === "ImportSpecifier" ||
      parent?.kind === "ImportDeclaration";
    const isType =
      parent?.kind === "TypeReferenceNode" ||
      parent?.kind === "QualifiedTypeReferenceNode";

    const nodeName = node.name;
    if (
      !isProp &&
      !isCallee &&
      !isBinding &&
      !isImport &&
      !isType &&
      nodeName
    ) {
      if (nodeName === "fetch") {
        addAstDiag(
          node.span,
          "NATIVE_API",
          "`fetch` is an unmanaged native HTTP client returning an untyped Promise. In FunkScript, use '@effect/platform' HttpClient or lift with 'js fetch(...)'.",
          "error",
          "Bare fetch returns an unmanaged Promise without typed errors or retry policies.",
          "Use '@effect/platform' HttpClient or lift with `js fetch(...)`.",
        );
      } else if (NATIVE_TIMERS.has(nodeName)) {
        addAstDiag(
          node.span,
          "NATIVE_API",
          `\`${nodeName}\` is an unmanaged native timer. Time and scheduling are Effect services; use 'Effect.sleep' or 'Schedule.spaced'.`,
          "error",
          "Native timers run outside Effect's fiber scheduler and cannot be controlled with TestClock.",
          "Replace with `Effect.sleep(...)` or `Schedule.spaced(...)`.",
        );
      } else if (ERROR_CONSTRUCTORS.has(nodeName)) {
        addAstDiag(
          node.span,
          "THROW",
          `\`${nodeName}\` is an unmanaged JavaScript exception constructor. In FunkScript, declare domain failures with 'error Name { ... }' or fail within Effect using 'Effect.fail' or 'Effect.die'.`,
          "error",
          "FunkScript avoids raw JavaScript Error exceptions in favor of typed errors or explicit defects.",
          "Declare a typed error using `error Name { ... }` or use `Effect.dieMessage(...)`.",
        );
      }
    }
  } else if (node.kind === "PipelineExpression") {
    const r = node.right;
    if (!checkPipelineGetOrThrowTarget(r, node.span, addAstDiag)) {
      if (r.kind === "CallExpression") {
        checkPipelineGetOrThrowTarget(r.callee, r.span, addAstDiag);
      }
    }
  } else if (node.kind === "MemberExpression") {
    const nodeObj = node.object;
    const nodeProp = node.property;
    if (
      nodeObj.kind === "IndexExpression" &&
      nodeObj.index.kind !== "StringLiteral"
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
    const o =
      nodeObj.kind === "Identifier" || nodeObj.kind === "UpperIdentifier"
        ? nodeObj.name
        : undefined;
    const p = nodeProp.name;
    if (parent?.kind !== "CallExpression" && o && p) {
      const key = `${o}.${p}`;
      if (
        key === "Date.now" ||
        key === "Math.random" ||
        key === "performance.now"
      ) {
        addAstDiag(
          node.span,
          "HIDDEN_INPUT",
          HIDDEN_INPUT_MEMBERS[key].message(""),
          "error",
        );
      }
    }
    if (
      nodeObj.kind === "Identifier" &&
      (o === "process" || o === "Bun" || o === "Deno") &&
      p === "exit" &&
      !(o === "process" && hasUserProcessBinding)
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
}
