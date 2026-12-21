import type { ASTNode, Program, Span } from "../ast/types.js";
import {
  asRecord,
  astChild,
  astChildren,
  astName,
  astString,
  getMemberNames,
  isAstNode,
  type AstInspectNode,
} from "./ast-inspection-dynamic.js";
import { getEffectRunnerName } from "./entry-rules.js";
import type { RuleDiagnostic } from "./rules/diagnostic.js";
import { INPLACE_MUTATING_METHODS } from "./typescript7-mutation-receivers.js";

/** Source-level checks with optional type information for mutation receivers. */
export function createAstSafetyRule(
  ast: Program,
  isEntry: boolean,
  addAstDiag: RuleDiagnostic,
  mutationReceiver: (
    span: Span,
    method: string,
  ) => "array" | "other" | "unknown" | undefined,
): (
  node: AstInspectNode,
  parent: AstInspectNode | null | undefined,
  currentInMut: boolean,
) => void {
  const ERROR_CONSTRUCTORS = new Set([
    "Error",
    "TypeError",
    "RangeError",
    "SyntaxError",
    "ReferenceError",
    "EvalError",
    "URIError",
  ]);

  const processPropertySuggestion = (prop: string): string => {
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
  };
  const hasUserProcessBinding = (() => {
    let shadowed = false;
    const scan = (n: AstInspectNode | null | undefined) => {
      if (!n || typeof n !== "object" || shadowed) return;
      const nId = astChild(n, "id");
      if (
        n.kind === "BindingDeclaration" &&
        nId?.kind === "Identifier" &&
        astName(nId) === "process"
      ) {
        shadowed = true;
        return;
      }
      if (
        (n.kind === "VariablePattern" || n.kind === "Parameter") &&
        (astName(astChild(n, "name")) === "process" ||
          astName(nId) === "process")
      ) {
        shadowed = true;
        return;
      }
      if (
        n.kind === "ImportDeclaration" &&
        astString(astChild(n, "source"), "value") !== "node:process"
      ) {
        const specs = [
          ...astChildren(n, "specifiers"),
          astChild(n, "defaultImport"),
          astChild(n, "namespaceImport"),
        ].filter((s): s is AstInspectNode => s !== null);
        if (
          specs.some(
            (s) =>
              astName(astChild(s, "local")) === "process" ||
              astName(s) === "process",
          )
        ) {
          shadowed = true;
          return;
        }
      }
      const rec = asRecord(n);
      for (const key of Object.keys(rec)) {
        if (key === "span" || key === "kind") continue;
        const val = rec[key];
        if (Array.isArray(val)) {
          for (const item of val) {
            if (isAstNode(item)) scan(item);
          }
        } else if (isAstNode(val)) {
          scan(val);
        }
      }
    };
    scan(ast);
    return shadowed;
  })();
  return (node, parent, currentInMut) => {
    if (node.kind === "CallExpression") {
      const callee = astChild(node, "callee");
      const calleeMember = getMemberNames(callee);
      const calleeName = astName(callee);
      const nodeArgs = astChildren(node, "args");
      let rootReceiver: AstInspectNode | null = astChild(callee, "object");
      while (rootReceiver?.kind === "MemberExpression")
        rootReceiver = astChild(rootReceiver, "object");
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
      } else if (
        (callee?.kind === "UpperIdentifier" || callee?.kind === "Identifier") &&
        calleeName &&
        ERROR_CONSTRUCTORS.has(calleeName)
      ) {
        addAstDiag(
          node.span,
          "THROW",
          `\`${calleeName}(...)\` constructs an unmanaged JavaScript exception. In FunkScript, declare domain failures with 'error Name = { ... }' or fail within Effect using 'Effect.fail' or 'Effect.die'.`,
          "error",
          "FunkScript avoids raw JavaScript Error exceptions in favor of typed errors or explicit defects.",
          "Declare a typed error using `error Name = { ... }` or use `Effect.dieMessage(...)`.",
        );
      } else if (callee?.kind === "Identifier" && calleeName === "fetch") {
        addAstDiag(
          node.span,
          "NATIVE_API",
          "`fetch` is an unmanaged native HTTP client returning an untyped Promise. In FunkScript, use '@effect/platform' HttpClient or lift with 'js fetch(...)'.",
          "error",
          "Bare fetch returns an unmanaged Promise without typed errors or retry policies.",
          "Use '@effect/platform' HttpClient or lift with `js fetch(...)`.",
        );
      } else if (
        callee?.kind === "Identifier" &&
        (calleeName === "setTimeout" ||
          calleeName === "setInterval" ||
          calleeName === "clearTimeout" ||
          calleeName === "clearInterval")
      ) {
        addAstDiag(
          node.span,
          "NATIVE_API",
          `\`${calleeName}\` is an unmanaged native timer. Time and scheduling are Effect services; use 'Effect.sleep' or 'Schedule.spaced' to ensure fibers can be interrupted and tested deterministically.`,
          "error",
          "Native timers run outside Effect's fiber scheduler, leak when tasks are cancelled, and cannot be controlled with TestClock.",
          "Replace with `Effect.sleep(...)` or `Schedule.spaced(...)`.",
        );
      } else if (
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
      } else if (callee?.kind === "UpperIdentifier" && calleeName === "Date") {
        addAstDiag(
          node.span,
          "HIDDEN_INPUT",
          "`Date()` is a hidden input. Time is an Effect service; use 'Clock.currentTimeMillis' or 'DateTime.now' to make code testable.",
          "error",
          "Time and randomness are Effect services; reading global non-deterministic constructors creates flaky tests.",
          "Replace `Date()` with `now <- Clock.currentTimeMillis` or `DateTime.now`.",
        );
      } else if (calleeMember) {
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
        } else if (o === "Date" && p === "now") {
          addAstDiag(
            node.span,
            "HIDDEN_INPUT",
            "`Date.now()` is a hidden input. Time is an Effect service; use 'Clock.currentTimeMillis' or 'DateTime.now' to make code testable.",
            "error",
            "Time and randomness are Effect services; reading global non-deterministic APIs creates flaky tests.",
            "Replace `Date.now()` with `now <- Clock.currentTimeMillis` or `DateTime.now`.",
          );
        } else if (o === "Math" && p === "random") {
          addAstDiag(
            node.span,
            "HIDDEN_INPUT",
            "`Math.random()` is a hidden input. Randomness is an Effect service; use 'Random.nextInt', 'Random.next', or 'Random.nextIntBetween' to make code testable.",
            "error",
            "Randomness is an Effect service; reading global non-deterministic Math.random creates non-reproducible bugs.",
            "Replace `Math.random()` with `Random.nextInt` or `Random.next` from the Effect Random service.",
          );
        } else if (o === "performance" && p === "now") {
          addAstDiag(
            node.span,
            "HIDDEN_INPUT",
            "`performance.now()` is a hidden input. Time is an Effect service; use 'Clock.currentTimeNanos' or 'Clock.currentTimeMillis' to make code testable.",
            "error",
            "Time is an Effect service; use Clock to measure duration deterministically.",
            "Replace `performance.now()` with `Clock.currentTimeNanos`.",
          );
        } else if (o === "crypto" && p === "randomUUID") {
          addAstDiag(
            node.span,
            "HIDDEN_INPUT",
            "`crypto.randomUUID()` is a hidden input. Randomness is an Effect service; use 'Random' or 'UUID' schemas to make code testable.",
            "error",
            "Randomness is an Effect service; reading crypto directly creates non-reproducible states in tests.",
            "Use Effect's Random service or validated UUID schemas.",
          );
        } else if (o === "crypto" && p === "getRandomValues") {
          addAstDiag(
            node.span,
            "HIDDEN_INPUT",
            "`crypto.getRandomValues()` is a hidden input. Randomness is an Effect service; use 'Random' to make code testable.",
            "error",
            "Randomness is an Effect service; reading crypto directly creates non-reproducible states in tests.",
            "Use Effect's Random service.",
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
          addAstDiag(
            node.span,
            "THROW",
            `\`${o}.${p}\` throws an unhandled exception at runtime. In FunkScript, handle absence or failure safely using '${o}.getOrElse', pattern matching ('match'), or lift with 'Effect.from${o}'.`,
            "error",
            "FunkScript disallows runtime throwing methods.",
            `Use \`${o}.getOrElse\`, \`${o}.match\`, or \`Effect.from${o}\`.`,
          );
        } else if (
          (o === "globalThis" || o === "window") &&
          (p === "setTimeout" ||
            p === "setInterval" ||
            p === "clearTimeout" ||
            p === "clearInterval" ||
            p === "fetch")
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
        } else if (
          !isEntry &&
          o === "console" &&
          (p === "log" || p === "error" || p === "warn" || p === "info")
        ) {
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
    }

    if (node.kind === "Identifier" || node.kind === "UpperIdentifier") {
      const isProp =
        parent?.kind === "MemberExpression" &&
        astChild(parent, "property") === node;
      const isCallee =
        parent?.kind === "CallExpression" &&
        astChild(parent, "callee") === node;
      const isBinding =
        (parent?.kind === "BindingDeclaration" &&
          astChild(parent, "id") === node) ||
        parent?.kind === "FunctionDeclaration" ||
        parent?.kind === "VariablePattern";
      const isImport =
        parent?.kind === "ImportSpecifier" ||
        parent?.kind === "ImportDeclaration";
      const isType =
        parent?.kind === "TypeReferenceNode" ||
        parent?.kind === "QualifiedTypeReferenceNode";

      const nodeName = astName(node);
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
        } else if (
          nodeName === "setTimeout" ||
          nodeName === "setInterval" ||
          nodeName === "clearTimeout" ||
          nodeName === "clearInterval"
        ) {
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
            `\`${nodeName}\` is an unmanaged JavaScript exception constructor. In FunkScript, declare domain failures with 'error Name = { ... }' or fail within Effect using 'Effect.fail' or 'Effect.die'.`,
            "error",
            "FunkScript avoids raw JavaScript Error exceptions in favor of typed errors or explicit defects.",
            "Declare a typed error using `error Name = { ... }` or use `Effect.dieMessage(...)`.",
          );
        }
      }
    } else if (node.kind === "PipelineExpression") {
      const r = astChild(node, "right");
      const rMember = getMemberNames(r);
      const rName = astName(r);
      if (
        (rMember &&
          (rMember.object === "Option" || rMember.object === "Either") &&
          (rMember.property === "getOrThrow" ||
            rMember.property === "getOrThrowWith")) ||
        (r?.kind === "Identifier" &&
          (rName === "getOrThrow" || rName === "getOrThrowWith"))
      ) {
        const targetName = rMember
          ? `${rMember.object}.${rMember.property}`
          : rName;
        const o = rMember?.object ?? "Option";
        addAstDiag(
          r?.span || node.span,
          "THROW",
          `\`${targetName}\` throws an unhandled exception at runtime. In FunkScript, handle absence or failure safely using 'getOrElse', pattern matching ('match'), or lift to Effect.`,
          "error",
          "FunkScript disallows runtime throwing methods.",
          `Use \`${o}.getOrElse\`, \`${o}.match\`, or \`Effect.from${o}\`.`,
        );
      } else if (r?.kind === "CallExpression") {
        const c = astChild(r, "callee");
        const cMember = getMemberNames(c);
        const cName = astName(c);
        if (
          (cMember &&
            (cMember.object === "Option" || cMember.object === "Either") &&
            (cMember.property === "getOrThrow" ||
              cMember.property === "getOrThrowWith")) ||
          (c?.kind === "Identifier" &&
            (cName === "getOrThrow" || cName === "getOrThrowWith"))
        ) {
          const targetName = cMember
            ? `${cMember.object}.${cMember.property}`
            : cName;
          const o = cMember?.object ?? "Option";
          addAstDiag(
            c?.span || r.span,
            "THROW",
            `\`${targetName}\` throws an unhandled exception at runtime. In FunkScript, handle absence or failure safely using 'getOrElse', pattern matching ('match'), or lift to Effect.`,
            "error",
            "FunkScript disallows runtime throwing methods.",
            `Use \`${o}.getOrElse\`, \`${o}.match\`, or \`Effect.from${o}\`.`,
          );
        }
      }
    } else if (node.kind === "MemberExpression") {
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
      if (parent?.kind !== "CallExpression") {
        if (o === "Date" && p === "now") {
          addAstDiag(
            node.span,
            "HIDDEN_INPUT",
            "`Date.now` is a hidden input. Time is an Effect service; use 'Clock.currentTimeMillis' or 'DateTime.now' to make code testable.",
            "error",
          );
        } else if (o === "Math" && p === "random") {
          addAstDiag(
            node.span,
            "HIDDEN_INPUT",
            "`Math.random` is a hidden input. Randomness is an Effect service; use 'Random.nextInt', 'Random.next', or 'Random.nextIntBetween' to make code testable.",
            "error",
          );
        } else if (o === "performance" && p === "now") {
          addAstDiag(
            node.span,
            "HIDDEN_INPUT",
            "`performance.now` is a hidden input. Time is an Effect service; use 'Clock.currentTimeNanos' or 'Clock.currentTimeMillis' to make code testable.",
            "error",
          );
        }
      }
      if (
        nodeObj?.kind === "Identifier" &&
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

    if (!isEntry) {
      // §1.10: Running Effects mid-program
      let runnerName: string | null = null;
      let runnerSpan: Span | null = null;

      if (node.kind === "CallExpression") {
        const callee = astChild(node, "callee");
        runnerName = getEffectRunnerName(callee as unknown as ASTNode);
        runnerSpan = callee?.span || node.span || null;
      } else if (node.kind === "PipelineExpression") {
        const r = astChild(node, "right");
        if (r?.kind === "CallExpression") {
          const rCallee = astChild(r, "callee");
          runnerName = getEffectRunnerName(rCallee as unknown as ASTNode);
          runnerSpan = rCallee?.span || r.span || null;
        } else {
          runnerName = getEffectRunnerName(r as unknown as ASTNode);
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

      // §1.11: Reading globals for configuration and ambient process state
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

      // §1.13: Detached fibers
      if (node.kind === "CallExpression") {
        const c = astChild(node, "callee");
        const cMember = getMemberNames(c);
        if (
          (cMember?.object === "Effect" && cMember.property === "forkDetach") ||
          (c?.kind === "Identifier" && astName(c) === "forkDetach")
        ) {
          addAstDiag(
            c?.span || node.span,
            "DETACHED_FIBER",
            "`Effect.forkDetach` creates a detached fiber nobody owns. It keeps running after its caller is interrupted. Use 'Effect.forkScoped' (tied to Scope) or 'Effect.forkChild' (tied to parent fiber) to ensure structured concurrency.",
            "error",
            "Detached fibers leak beyond the lifetime of the caller with no owner.",
            "Use `Effect.forkScoped` (tied to Scope) or `Effect.forkChild` (tied to parent fiber), or long-lived background work in `Layer.effectDiscard(Effect.forkScoped(...))`.",
          );
        }
      } else if (node.kind === "PipelineExpression") {
        const r = astChild(node, "right");
        const rMember = getMemberNames(r);
        if (
          (rMember?.object === "Effect" && rMember.property === "forkDetach") ||
          (r?.kind === "Identifier" && astName(r) === "forkDetach")
        ) {
          addAstDiag(
            r?.span || node.span,
            "DETACHED_FIBER",
            "`Effect.forkDetach` creates a detached fiber nobody owns. It keeps running after its caller is interrupted. Use 'Effect.forkScoped' (tied to Scope) or 'Effect.forkChild' (tied to parent fiber) to ensure structured concurrency.",
            "error",
            "Detached fibers leak beyond the lifetime of the caller with no owner.",
            "Use `Effect.forkScoped` (tied to Scope) or `Effect.forkChild` (tied to parent fiber), or long-lived background work in `Layer.effectDiscard(Effect.forkScoped(...))`.",
          );
        } else if (r?.kind === "CallExpression") {
          const c = astChild(r, "callee");
          const cMember = getMemberNames(c);
          if (
            (cMember?.object === "Effect" &&
              cMember.property === "forkDetach") ||
            (c?.kind === "Identifier" && astName(c) === "forkDetach")
          ) {
            addAstDiag(
              c?.span || r.span,
              "DETACHED_FIBER",
              "`Effect.forkDetach` creates a detached fiber nobody owns. It keeps running after its caller is interrupted. Use 'Effect.forkScoped' (tied to Scope) or 'Effect.forkChild' (tied to parent fiber) to ensure structured concurrency.",
              "error",
              "Detached fibers leak beyond the lifetime of the caller with no owner.",
              "Use `Effect.forkScoped` (tied to Scope) or `Effect.forkChild` (tied to parent fiber), or long-lived background work in `Layer.effectDiscard(Effect.forkScoped(...))`.",
            );
          }
        }
      }

      // § Pit of Success: Untyped literal error in Effect.fail
      if (node.kind === "CallExpression") {
        const callee = astChild(node, "callee");
        const calleeMember = getMemberNames(callee);
        const isFail =
          (calleeMember?.object === "Effect" &&
            calleeMember.property === "fail") ||
          (callee?.kind === "Identifier" && astName(callee) === "fail");
        const args = astChildren(node, "args");
        if (isFail && args.length > 0) {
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
        const rMember = getMemberNames(r);
        const isFail =
          (rMember?.object === "Effect" && rMember.property === "fail") ||
          (r?.kind === "Identifier" && astName(r) === "fail");
        const left = astChild(node, "left");
        if (
          isFail &&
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

    // § Pit of Success: Eager evaluation in Effect.succeed
    const isPureDataConstructor = (expr: unknown): boolean => {
      if (!expr || typeof expr !== "object") return false;
      const e = expr as Record<string, unknown>;
      if (e.kind !== "CallExpression") return false;
      const c = e.callee as Record<string, unknown> | undefined;
      if (c?.kind === "MemberExpression") {
        const obj = (c.object as { name?: string } | undefined)?.name;
        const prop = (c.property as { name?: string } | undefined)?.name;
        if (obj === "Option" && (prop === "some" || prop === "none"))
          return true;
        if (obj === "Chunk" && (prop === "empty" || prop === "make"))
          return true;
        if (obj === "HashMap" && (prop === "empty" || prop === "make"))
          return true;
        if (obj === "HashSet" && (prop === "empty" || prop === "make"))
          return true;
      }
      return false;
    };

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
      const getRefOp = (
        expr: unknown,
      ): { type: "get" | "set"; refName: string } | null => {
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
            (firstArg.kind === "Identifier" ||
              firstArg.kind === "UpperIdentifier")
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
      };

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
  };
}
