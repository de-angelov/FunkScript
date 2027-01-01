import { JS_ERROR_NAMES } from "../js-error-names.js";
import { collectBindingNames } from "../ast/bindings.js";
import type {
  BooleanLiteral,
  ConstructorPattern,
  Expression,
  FunctionBody,
  LiteralPattern,
  MatchArm,
  MatchExpression,
  Pattern,
  RecordPattern,
  TypeNode,
} from "../ast/types.js";
import { FunkScriptError } from "../errors.js";
import {
  collectRecordDestructuring,
  emitPatternAsCondition,
  emitPatternUnpackLines,
  emitRecordPatternUnpack,
  emitSomeRecordUnpack,
  isSimpleBindingPattern,
  matchPattern,
  patternBindingSignature,
  type MatchEmitterContext,
  type RecordFieldInfo,
} from "./match-patterns.js";

export type { RecordFieldInfo } from "./match-patterns.js";
import { isNarrowableLiteral } from "./emitter-helpers.js";
import { indentContinuation } from "./indent.js";
import { patternHasOptionalField } from "./declarations.js";

type RecordArm = Extract<Pattern, { kind: "RecordPattern" | "OrPattern" }>;
function isRecordArm(pattern: Pattern): pattern is RecordArm {
  return (
    pattern.kind === "RecordPattern" ||
    (pattern.kind === "OrPattern" &&
      pattern.patterns.every((p) => p.kind === "RecordPattern"))
  );
}

function isBooleanLiteralPattern(
  p: Pattern,
): p is LiteralPattern & { literal: BooleanLiteral } {
  return p.kind === "LiteralPattern" && p.literal.kind === "BooleanLiteral";
}

function isExhaustiveBooleanArms(
  arms: readonly MatchArm[],
  hasWildcard: boolean,
): boolean {
  if (hasWildcard) return false;
  const lastArm = arms[arms.length - 1];
  if (!lastArm || lastArm.guard || !isBooleanLiteralPattern(lastArm.pattern)) {
    return false;
  }
  const oppositeBoolValue = !lastArm.pattern.literal.value;
  return arms
    .slice(0, -1)
    .some(
      (a) =>
        !a.guard &&
        isBooleanLiteralPattern(a.pattern) &&
        a.pattern.literal.value === oppositeBoolValue,
    );
}

function matchTypeName(type: TypeNode | undefined): string | undefined {
  if (type?.kind === "EffectTypeNode") return "Effect";
  if (type?.kind === "TypeReferenceNode") return type.name.name;
  if (type?.kind === "QualifiedTypeReferenceNode") {
    return type.parts[type.parts.length - 1]?.name;
  }
  return undefined;
}

function extractOptionalPayloadTarget(pat: Pattern): {
  payloadName?: string;
  recordPattern?: RecordPattern;
} {
  const firstArg =
    pat.kind === "ConstructorPattern" &&
    pat.constructorName.name === "Some" &&
    pat.args.length === 1
      ? pat.args[0]
      : undefined;
  if (firstArg?.kind === "VariablePattern") {
    return { payloadName: firstArg.name.name };
  }
  if (firstArg?.kind === "RecordPattern") {
    return { recordPattern: firstArg };
  }
  if (
    firstArg ||
    pat.kind === "WildcardPattern" ||
    (pat.kind === "ConstructorPattern" &&
      pat.constructorName.name === "None" &&
      pat.args.length === 0)
  ) {
    return {};
  }
  throw new FunkScriptError(
    "Match an optional record with Some(name), Some({...}), None, or _",
    pat.span,
  );
}

type NullishPatternMatch = {
  condition: string;
  binding?: string;
  caseKind: "success" | "null" | "undefined" | "failure" | "all";
};

function classifyNullishPattern(
  pat: Pattern,
  value: string,
): NullishPatternMatch {
  if (pat.kind === "WildcardPattern" || pat.kind === "VariablePattern") {
    return {
      condition: "true",
      caseKind: "all",
      ...(pat.kind === "VariablePattern" ? { binding: pat.name.name } : {}),
    };
  }
  if (pat.kind !== "ConstructorPattern") {
    throw new FunkScriptError(
      "Match JSNullish using Some(value), None, None(Null), None(Undefined), or '_'",
      pat.span,
    );
  }
  const name = pat.constructorName.name;
  if (name === "Some") {
    const arg = pat.args[0];
    if (
      pat.args.length !== 1 ||
      !arg ||
      (arg.kind !== "VariablePattern" && arg.kind !== "WildcardPattern")
    ) {
      throw new FunkScriptError(
        `JSNullish ${name} expects one variable or '_' pattern`,
        pat.span,
      );
    }
    return {
      condition: `(${value} !== null && ${value} !== undefined)`,
      caseKind: "success",
      ...(arg.kind === "VariablePattern" ? { binding: arg.name.name } : {}),
    };
  }
  if (name !== "None") {
    throw new FunkScriptError(
      "Match JSNullish using Some(value), None, None(Null), None(Undefined), or '_'",
      pat.span,
    );
  }
  if (pat.args.length === 0) {
    return {
      condition: `(${value} === null || ${value} === undefined)`,
      caseKind: "failure",
    };
  }
  const arg = pat.args[0];
  if (pat.args.length !== 1 || !arg) {
    throw new FunkScriptError(
      `JSNullish ${name} expects Null, Undefined, a variable, or '_'`,
      pat.span,
    );
  }
  if (arg.kind === "ConstructorPattern" && arg.args.length === 0) {
    if (arg.constructorName.name === "Null") {
      return { condition: `(${value} === null)`, caseKind: "null" };
    }
    if (arg.constructorName.name === "Undefined") {
      return { condition: `(${value} === undefined)`, caseKind: "undefined" };
    }
  }
  if (arg.kind === "VariablePattern" || arg.kind === "WildcardPattern") {
    return {
      condition: `(${value} === null || ${value} === undefined)`,
      caseKind: "failure",
      ...(arg.kind === "VariablePattern" ? { binding: arg.name.name } : {}),
    };
  }
  throw new FunkScriptError(
    `JSNullish ${name} expects Null, Undefined, a variable, or '_'`,
    pat.span,
  );
}

/** Renders match expressions and their patterns using the enclosing emitter's scope. */
export class MatchEmitter {
  constructor(private readonly context: MatchEmitterContext) {}

  public emitMatchExpression(
    expr: MatchExpression,
    pipelineScrutineeType?: TypeNode,
    pipelineSource?: Expression,
    pipelineScrutineeCompanion?: string,
  ): string {
    if (expr.isCatch) {
      return this.emitCatchExpression(expr);
    }
    if (!expr.scrutinee && !expr.isPipeline) {
      return this.emitIfElseMatch(expr.arms, (arm) =>
        emitPatternAsCondition(this.context, arm.pattern),
      );
    }

    const scrutineeId =
      expr.scrutinee?.kind === "Identifier" ? expr.scrutinee.name : undefined;
    const isGuardOnlyNarrowingMatch =
      Boolean(expr.scrutinee) &&
      !expr.isPipeline &&
      expr.arms.some((a) => Boolean(a.guard)) &&
      expr.arms.every(
        (a) =>
          a.pattern.kind === "WildcardPattern" ||
          (scrutineeId !== undefined &&
            a.pattern.kind === "VariablePattern" &&
            a.pattern.name.name === scrutineeId),
      );

    if (isGuardOnlyNarrowingMatch) {
      return this.emitIfElseMatch(expr.arms, (arm) =>
        arm.guard ? this.context.emitExpression(arm.guard) : "true",
      );
    }

    const scrutineeType =
      expr.scrutinee && !expr.isPipeline
        ? this.context.getTypeNodeForExpression?.(expr.scrutinee)
        : pipelineScrutineeType;
    if (
      matchTypeName(scrutineeType) === "Effect" ||
      pipelineScrutineeCompanion === "Effect"
    ) {
      return this.emitEffectMatch(expr);
    }
    if (
      scrutineeType?.kind === "TypeReferenceNode" &&
      scrutineeType.name.name === "JSNullish"
    ) {
      return this.emitJSNullishMatch(expr.scrutinee, expr.arms);
    }
    this.validateNullishArmPatterns(expr, scrutineeType);

    // Scrutinee match or pipeline match => ts-pattern
    this.context.requireTsPattern();
    const isPipe = Boolean(expr.isPipeline);
    let code = isPipe
      ? `(($v) => ${this.context.emitTaggedMatch?.(undefined, expr.arms, pipelineScrutineeType, pipelineSource) ?? "match($v)"}`
      : (this.context.emitTaggedMatch?.(expr.scrutinee, expr.arms) ??
        `match(${this.context.emitExpression(expr.scrutinee!)})`);
    const optionalRecord = expr.scrutinee
      ? this.context.recordField(expr.scrutinee)
      : undefined;
    const payloadFields = optionalRecord?.optional
      ? optionalRecord.fields
      : undefined;

    const hasWildcard = expr.arms.some(
      (a) => a.pattern.kind === "WildcardPattern" && !a.guard,
    );
    const isExhaustiveBooleanMatch = isExhaustiveBooleanArms(
      expr.arms,
      hasWildcard,
    );

    for (let i = 0; i < expr.arms.length; i++) {
      const arm = expr.arms[i];
      if (!arm) continue;
      code += this.emitTsPatternArm(
        arm,
        i === expr.arms.length - 1,
        expr,
        payloadFields,
        isExhaustiveBooleanMatch,
      );
    }

    if (!hasWildcard && !isExhaustiveBooleanMatch) {
      code += `\n  .exhaustive()`;
    }
    return isPipe ? `${code})` : code;
  }

  private validateNullishArmPatterns(
    expr: MatchExpression,
    scrutineeType: TypeNode | undefined,
  ): void {
    for (const { pattern } of expr.arms) {
      if (pattern.kind !== "ConstructorPattern") continue;
      const name = pattern.constructorName.name;
      if (name !== "None") continue;
      const [arg] = pattern.args;
      if (
        arg?.kind !== "ConstructorPattern" ||
        !["Null", "Undefined"].includes(arg.constructorName.name)
      ) {
        continue;
      }
      if (
        scrutineeType?.kind === "TypeReferenceNode" &&
        this.context.isTaggedUnionVariant?.(scrutineeType.name.name, name)
      ) {
        continue;
      }
      throw new FunkScriptError(
        `${name}(Null) and ${name}(Undefined) require a statically known JSNullish<T> scrutinee; add a JSNullish annotation before matching`,
        expr.span,
      );
    }
  }

  private resolveOptionalPayloadType(
    scrutinee: Expression | undefined,
  ): TypeNode | undefined {
    if (!scrutinee || !this.context.getTypeNodeForExpression) return undefined;
    const scrutineeType = this.context.getTypeNodeForExpression(scrutinee);
    if (
      scrutineeType?.kind === "TypeReferenceNode" &&
      scrutineeType.name.name === "Option" &&
      scrutineeType.typeArgs?.length === 1
    ) {
      return scrutineeType.typeArgs[0];
    }
    return scrutineeType;
  }

  private emitArmGuardFn(
    arm: MatchArm,
    guard: Expression,
    scrutinee: Expression | undefined,
    payloadFields: Map<string, RecordFieldInfo> | undefined,
  ): string {
    if (isRecordArm(arm.pattern)) {
      return this.emitRecordCallback(arm.pattern, scrutinee, guard, "guard");
    }
    const vars = collectBindingNames(arm.pattern);
    if (vars.length === 0) {
      return `() => ${this.context.emitExpression(guard)}`;
    }
    const someArg =
      arm.pattern.kind === "ConstructorPattern" &&
      arm.pattern.constructorName.name === "Some" &&
      arm.pattern.args.length === 1
        ? arm.pattern.args[0]
        : undefined;
    const isSimpleSome =
      someArg !== undefined &&
      (someArg.kind === "VariablePattern" ||
        (someArg.kind === "ArrayPattern" && isSimpleBindingPattern(someArg)));
    const isSomeRecord =
      someArg?.kind === "RecordPattern" &&
      (isSimpleBindingPattern(someArg) ||
        patternHasOptionalField(someArg, payloadFields));

    let unpack: string;
    if (isSomeRecord) {
      unpack = emitSomeRecordUnpack(this.context, someArg, payloadFields);
    } else if (arm.pattern.kind === "VariablePattern") {
      unpack = `const ${vars[0]} = $matched;`;
    } else if (isSimpleSome) {
      const target = this.context.emitBindingTarget(someArg);
      unpack = `const { value: ${target} } = $matched;`;
    } else if (
      arm.pattern.kind === "ConstructorPattern" &&
      JS_ERROR_NAMES.has(arm.pattern.constructorName.name)
    ) {
      unpack = `const { ${vars.join(", ")} } = $matched;`;
    } else {
      unpack = emitPatternUnpackLines(this.context, arm.pattern, "$matched", {
        payloadFields,
      }).join("\n    ");
    }
    return `($matched) => {\n    ${unpack}\n    return ${indentContinuation(this.context.emitExpression(guard), 4)};\n  }`;
  }

  private emitTsPatternArm(
    arm: MatchArm,
    isLastArm: boolean,
    expr: MatchExpression,
    payloadFields: Map<string, RecordFieldInfo> | undefined,
    isExhaustiveBooleanMatch: boolean,
  ): string {
    const { payloadName, recordPattern } = payloadFields
      ? extractOptionalPayloadTarget(arm.pattern)
      : {};
    const payloadType = this.resolveOptionalPayloadType(expr.scrutinee);
    if (payloadName && payloadFields) {
      this.context.enterOptionalPayload(
        payloadName,
        payloadFields,
        arm,
        payloadType,
      );
    } else if (recordPattern && payloadFields) {
      this.context.enterOptionalRecordPattern?.(
        recordPattern,
        payloadFields,
        arm,
        payloadType,
      );
    }

    try {
      const emitHandler = () =>
        this.emitArmHandler(
          arm.body,
          arm.pattern,
          expr.scrutinee,
          payloadFields,
        );
      const body = this.context.withNonContextualRecord
        ? this.context.withNonContextualRecord(emitHandler)
        : emitHandler();
      if (
        (arm.pattern.kind === "WildcardPattern" && !arm.guard) ||
        (isExhaustiveBooleanMatch && isLastArm)
      ) {
        return `\n  .otherwise(${body})`;
      }
      const pat = matchPattern(this.context, arm.pattern);
      if (arm.guard) {
        const guardFn = this.emitArmGuardFn(
          arm,
          arm.guard,
          expr.scrutinee,
          payloadFields,
        );
        return `\n  .with(${pat}, ${guardFn}, ${indentContinuation(body, 2)})`;
      }
      return `\n  .with(${pat}, ${indentContinuation(body, 2)})`;
    } finally {
      if (payloadName && payloadFields) {
        this.context.leaveOptionalPayload();
      } else if (recordPattern && payloadFields) {
        this.context.leaveOptionalRecordPattern?.();
      }
    }
  }

  private emitEffectMatch(expr: MatchExpression): string {
    if (expr.tailrecPosition === "recursive")
      throw new FunkScriptError(
        "Invalid tailrec declaration: An Effect match runs its callbacks after the function returns. Use synchronous matching for recursion.",
        expr.span,
      );
    const handlers = new Map<string, MatchArm>();
    for (const arm of expr.arms) {
      const pattern = arm.pattern;
      if (
        arm.guard ||
        pattern.kind !== "ConstructorPattern" ||
        (pattern.constructorName.name !== "Failure" &&
          pattern.constructorName.name !== "Success") ||
        pattern.args.length > 1 ||
        (pattern.args.length === 1 &&
          pattern.args[0]?.kind !== "VariablePattern" &&
          pattern.args[0]?.kind !== "WildcardPattern") ||
        handlers.has(pattern.constructorName.name)
      ) {
        throw new FunkScriptError(
          "Effect match requires one Failure(error) and one Success(value) arm; each binding may be omitted or written as '_' and guards are not supported",
          arm.span,
        );
      }
      handlers.set(pattern.constructorName.name, arm);
    }
    if (handlers.size !== 2) {
      throw new FunkScriptError(
        "Effect match requires one Failure(error) and one Success(value) arm",
        expr.span,
      );
    }

    const effect = this.context.requireEffect(expr.span.start.offset);
    const handler = (
      tag: "Failure" | "Success",
      key: "onFailure" | "onSuccess",
    ) => {
      const arm = handlers.get(tag)!;
      const pat = arm.pattern as ConstructorPattern;
      const arg = pat.args[0];
      const binding = arg?.kind === "VariablePattern" ? arg.name.name : "";
      const emitBody = () => this.context.emitFunctionBody(arm.body, true);
      const body = this.context.withNonContextualRecord
        ? this.context.withNonContextualRecord(emitBody)
        : emitBody();
      return `${key}: (${binding}) => {\n${body}\n}`;
    };
    const options = `{
${handler("Failure", "onFailure")},
${handler("Success", "onSuccess")}
}`;
    if (expr.isPipeline || !expr.scrutinee) {
      return `${effect}.match(${options})`;
    }
    return `${effect}.match(${this.context.emitExpression(expr.scrutinee)}, ${options})`;
  }

  private emitArmExpression(expr: Expression): string {
    const emitted = this.context.emitExpression(expr);
    return isNarrowableLiteral(expr) ? `${emitted} as const` : emitted;
  }

  private emitArmArrowExpression(expr: Expression): string {
    const emitted = this.context.emitArrowExpression(expr);
    return isNarrowableLiteral(expr) ? `${emitted} as const` : emitted;
  }

  private emitArmFunctionBody(
    body: FunctionBody,
    preserveReturnLiterals: boolean,
  ): string {
    return this.context.emitFunctionBody(body, preserveReturnLiterals);
  }

  private emitRecordCallback(
    pattern: RecordArm,
    scrutinee: Expression | undefined,
    body: FunctionBody,
    role: "guard" | "handler",
  ): string {
    const name = scrutinee?.kind === "Identifier" ? scrutinee.name : undefined;
    const unpack =
      pattern.kind === "RecordPattern"
        ? emitRecordPatternUnpack(this.context, pattern, "$matched")
        : emitPatternUnpackLines(this.context, pattern, "$matched");
    if (!unpack.length) {
      const parameter = `(${name ?? "$matched"})`;
      if (body.kind === "BlockStatement")
        return `${parameter} => {\n  ${indentContinuation(this.emitArmFunctionBody(body, role === "handler"), 2)}\n  }`;
      return `${parameter} => ${role === "guard" ? this.context.emitExpression(body) : this.emitArmArrowExpression(body)}`;
    }
    const lines = name ? [`const ${name} = $matched;`, ...unpack] : unpack;
    const result =
      body.kind === "BlockStatement"
        ? `  ${indentContinuation(this.emitArmFunctionBody(body, role === "handler"), 2)}`
        : `    return ${indentContinuation(role === "guard" ? this.context.emitExpression(body) : this.emitArmExpression(body), 4)};`;
    return `($matched) => {\n    ${lines.join("\n    ")}\n${result}\n  }`;
  }

  private emitArmHandler(
    body: FunctionBody,
    pat?: Pattern,
    scrutinee?: Expression,
    payloadFields?: Map<string, RecordFieldInfo>,
  ): string {
    if (
      pat?.kind === "ConstructorPattern" &&
      pat.args.some((arg) => arg.kind === "VariablePattern") &&
      pat.args.every((arg) =>
        ["VariablePattern", "WildcardPattern", "LiteralPattern"].includes(
          arg.kind,
        ),
      ) &&
      !JS_ERROR_NAMES.has(pat.constructorName.name)
    ) {
      const fields =
        pat.constructorName.name === "Some" && pat.args.length === 1
          ? ["value"]
          : this.context.getVariantFields?.(pat.constructorName.name);
      if (fields?.length === pat.args.length) {
        const bindings = pat.args.flatMap((arg, index) =>
          arg.kind === "VariablePattern"
            ? [`${fields[index]}: ${this.context.emitBindingTarget(arg)}`]
            : [],
        );
        const parameter = `({ ${bindings.join(", ")} })`;
        return body.kind === "BlockStatement"
          ? `${parameter} => {\n  ${indentContinuation(this.emitArmFunctionBody(body, true), 2)}\n  }`
          : `${parameter} => ${this.emitArmArrowExpression(body)}`;
      }
    }
    if (pat?.kind === "ArrayPattern") {
      const scrutineeName =
        scrutinee?.kind === "Identifier" ? scrutinee.name : undefined;
      const names = collectBindingNames(pat);
      if (
        names.length > 0 &&
        new Set(names).size === names.length &&
        (!scrutineeName || !names.includes(scrutineeName)) &&
        pat.elements.every(
          (element) =>
            element.kind === "VariablePattern" ||
            element.kind === "WildcardPattern",
        )
      ) {
        const bindings = pat.elements.flatMap((element, index) =>
          element.kind === "VariablePattern"
            ? [`${index}: ${this.context.emitBindingTarget(element)}`]
            : [],
        );
        const parameter = `({ ${bindings.join(", ")} }${scrutineeName ? `, ${scrutineeName}` : ""})`;
        return body.kind === "BlockStatement"
          ? `${parameter} => {\n  ${indentContinuation(this.emitArmFunctionBody(body, true), 2)}\n  }`
          : `${parameter} => ${this.emitArmArrowExpression(body)}`;
      }
      const lines: string[] = [];
      if (scrutineeName) {
        lines.push(`const ${scrutineeName} = $matched;`);
      }
      lines.push(...emitPatternUnpackLines(this.context, pat, "$matched"));
      if (lines.length > 0) {
        if (body.kind === "BlockStatement") {
          return `($matched) => {\n    ${lines.join("\n    ")}\n  ${indentContinuation(this.emitArmFunctionBody(body, true), 2)}\n  }`;
        }
        return `($matched) => {\n    ${lines.join("\n    ")}\n    return ${indentContinuation(this.emitArmExpression(body), 4)};\n  }`;
      }
      if (body.kind === "BlockStatement") {
        return `() => {\n  ${indentContinuation(this.emitArmFunctionBody(body, true), 2)}\n  }`;
      }
      return `() => ${this.emitArmArrowExpression(body)}`;
    }

    if (pat && isRecordArm(pat)) {
      if (pat.kind === "RecordPattern")
        return this.emitRecordCallback(pat, scrutinee, body, "handler");
      const scrutineeName =
        scrutinee?.kind === "Identifier" ? scrutinee.name : undefined;
      const first = pat.patterns[0];
      if (first?.kind === "RecordPattern") {
        const signature = patternBindingSignature(first);
        const names = collectBindingNames(first);
        const safe =
          names.length > 0 &&
          new Set(names).size === names.length &&
          (!scrutineeName || !names.includes(scrutineeName)) &&
          pat.patterns.every(
            (alternative) =>
              alternative.kind === "RecordPattern" &&
              patternBindingSignature(alternative) === signature &&
              alternative.fields.every(
                (field) =>
                  !field.isRest &&
                  (!field.pattern ||
                    [
                      "VariablePattern",
                      "WildcardPattern",
                      "LiteralPattern",
                    ].includes(field.pattern.kind)),
              ),
          );
        if (safe) {
          const bindings = collectRecordDestructuring(this.context, first);
          const parameter = `({ ${bindings.join(", ")} }${scrutineeName ? `, ${scrutineeName}` : ""})`;
          return body.kind === "BlockStatement"
            ? `${parameter} => {\n  ${indentContinuation(this.emitArmFunctionBody(body, true), 2)}\n  }`
            : `${parameter} => ${this.emitArmArrowExpression(body)}`;
        }
      }
      return this.emitRecordCallback(pat, scrutinee, body, "handler");
    }

    const vars = pat ? collectBindingNames(pat) : [];
    if (
      pat?.kind === "ConstructorPattern" &&
      JS_ERROR_NAMES.has(pat.constructorName.name)
    ) {
      if (vars.length > 0) {
        const unpack = `const { ${vars.join(", ")} } = $matched;`;
        if (body.kind === "BlockStatement") {
          return `($matched) => {\n    ${unpack}\n  ${indentContinuation(this.emitArmFunctionBody(body, true), 2)}\n  }`;
        }
        return `($matched) => {\n    ${unpack}\n    return ${indentContinuation(this.emitArmExpression(body), 4)};\n  }`;
      }
      if (body.kind === "BlockStatement") {
        return `() => {\n  ${indentContinuation(this.emitArmFunctionBody(body, true), 2)}\n  }`;
      }
      return `() => ${this.emitArmArrowExpression(body)}`;
    }
    if (
      pat?.kind === "ConstructorPattern" &&
      pat.constructorName.name === "Some" &&
      pat.args.length === 1 &&
      pat.args[0] !== undefined
    ) {
      const arg = pat.args[0];
      if (
        arg.kind === "RecordPattern" &&
        (isSimpleBindingPattern(arg) ||
          patternHasOptionalField(arg, payloadFields))
      ) {
        if (!patternHasOptionalField(arg, payloadFields)) {
          const fields = collectRecordDestructuring(this.context, arg);
          if (fields.length) {
            const parameter = `({ value: { ${fields.join(", ")} } })`;
            return body.kind === "BlockStatement"
              ? `${parameter} => {\n  ${indentContinuation(this.emitArmFunctionBody(body, true), 2)}\n  }`
              : `${parameter} => ${this.emitArmArrowExpression(body)}`;
          }
        }
        const unpack = emitSomeRecordUnpack(this.context, arg, payloadFields);
        if (unpack) {
          if (body.kind === "BlockStatement")
            return `($matched) => {\n    ${unpack}\n  ${indentContinuation(this.emitArmFunctionBody(body, true), 2)}\n  }`;
          return `($matched) => {\n    ${unpack}\n    return ${indentContinuation(this.emitArmExpression(body), 4)};\n  }`;
        }
        if (body.kind === "BlockStatement")
          return `() => {\n  ${indentContinuation(this.emitArmFunctionBody(body, true), 2)}\n  }`;
        return `() => ${this.emitArmArrowExpression(body)}`;
      }
      if (arg.kind === "LiteralPattern") {
        if (body.kind === "BlockStatement")
          return `() => {\n  ${indentContinuation(this.emitArmFunctionBody(body, true), 2)}\n  }`;
        return `() => ${this.emitArmArrowExpression(body)}`;
      }
      if (arg.kind === "ArrayPattern" && isSimpleBindingPattern(arg)) {
        const bindingTarget = this.context.emitBindingTarget(arg);
        if (bindingTarget && bindingTarget !== "[]" && bindingTarget !== "{}") {
          const parameter = `({ value: ${bindingTarget} })`;
          if (body.kind === "BlockStatement")
            return `${parameter} => {\n  ${indentContinuation(this.emitArmFunctionBody(body, true), 2)}\n  }`;
          return `${parameter} => ${this.emitArmArrowExpression(body)}`;
        }
      } else if (vars.length > 0) {
        const unpack = emitPatternUnpackLines(this.context, pat, "$matched", {
          payloadFields,
        }).join("\n    ");
        if (body.kind === "BlockStatement")
          return `($matched) => {\n    ${unpack}\n  ${indentContinuation(this.emitArmFunctionBody(body, true), 2)}\n  }`;
        return `($matched) => {\n    ${unpack}\n    return ${indentContinuation(this.emitArmExpression(body), 4)};\n  }`;
      }
      if (body.kind === "BlockStatement")
        return `() => {\n  ${indentContinuation(this.emitArmFunctionBody(body, true), 2)}\n  }`;
      return `() => ${this.emitArmArrowExpression(body)}`;
    }
    if (vars.length > 0 && pat) {
      const unpack =
        pat.kind === "VariablePattern"
          ? `const { ${vars[0]} } = $matched;`
          : emitPatternUnpackLines(this.context, pat, "$matched", {
              payloadFields,
            }).join("\n    ");
      if (body.kind === "BlockStatement") {
        return `($matched) => {\n    ${unpack}\n  ${indentContinuation(this.emitArmFunctionBody(body, true), 2)}\n  }`;
      }
      return `($matched) => {\n    ${unpack}\n    return ${indentContinuation(this.emitArmExpression(body), 4)};\n  }`;
    }

    if (body.kind === "BlockStatement") {
      return `() => {\n  ${indentContinuation(this.emitArmFunctionBody(body, true), 2)}\n  }`;
    }
    return `() => ${this.emitArmArrowExpression(body)}`;
  }

  private emitIfElseMatch(
    arms: MatchArm[],
    getCondition: (arm: MatchArm) => string,
  ): string {
    const hasBlockArm = arms.some((a) => a.body.kind === "BlockStatement");
    const singleArm = arms.length === 1;
    if (!hasBlockArm) {
      let code = "";
      for (let i = 0; i < arms.length; i++) {
        const arm = arms[i];
        if (!arm) continue;
        const isDefault =
          (arm.pattern.kind === "WildcardPattern" ||
            arm.pattern.kind === "VariablePattern") &&
          !arm.guard;
        const bodyExpr = arm.body as Expression;
        const body = singleArm
          ? this.emitArmExpression(bodyExpr)
          : this.context.emitExpression(bodyExpr);
        if (isDefault) {
          code += body;
          break;
        }
        if (i === arms.length - 1) {
          code += `${getCondition(arm)} ? ${body} : (() => { throw new Error("Non-exhaustive match"); })()`;
          break;
        }
        code += `${getCondition(arm)} ? ${body} : `;
      }
      return `(${code})`;
    }

    const branches: string[] = [];
    let hasDefault = false;
    for (let i = 0; i < arms.length; i++) {
      const arm = arms[i];
      if (!arm) continue;
      const isDefault =
        (arm.pattern.kind === "WildcardPattern" ||
          arm.pattern.kind === "VariablePattern") &&
        !arm.guard;
      const inner =
        arm.body.kind === "BlockStatement"
          ? this.emitArmFunctionBody(arm.body, singleArm)
          : `  return ${singleArm ? this.emitArmExpression(arm.body) : this.context.emitExpression(arm.body)};`;
      if (i === 0) {
        if (isDefault) {
          hasDefault = true;
          branches.push(inner);
          break;
        }
        branches.push(`if (${getCondition(arm)}) {\n${inner}\n}`);
      } else if (isDefault) {
        hasDefault = true;
        branches.push(`else {\n${inner}\n}`);
        break;
      } else {
        branches.push(`else if (${getCondition(arm)}) {\n${inner}\n}`);
      }
    }
    if (!hasDefault) {
      branches.push(`else {\n  throw new Error("Non-exhaustive match");\n}`);
    }
    return `(() => {\n  ${branches.join(" ")}\n})()`;
  }

  private emitCatchExpression(expr: MatchExpression): string {
    const effect = this.context.requireEffect(expr.span.start.offset);
    const isCatchAll = (arm: MatchArm): boolean =>
      arm.pattern.kind === "WildcardPattern" ||
      arm.pattern.kind === "VariablePattern";
    const catchAllArm = expr.arms.find(isCatchAll);
    const taggedArms = expr.arms.filter((arm) => !isCatchAll(arm));

    if (catchAllArm) {
      if (taggedArms.length === 0) {
        const param =
          catchAllArm.pattern.kind === "VariablePattern"
            ? catchAllArm.pattern.name.name
            : "";
        const handler = `(${param}) => {\n${this.context.emitFunctionBody(catchAllArm.body)}\n}`;
        if (expr.isPipeline || !expr.scrutinee) {
          return `${effect}.catch(${handler})`;
        }
        return `${effect}.catch(${this.context.emitExpression(expr.scrutinee)}, ${handler})`;
      }

      let errVar = "$catchError";
      let suffix = 0;
      while (this.context.sourceNames.has(errVar)) {
        errVar = `$catchError${++suffix}`;
      }
      const flattenTags = (
        pattern: Pattern,
      ): Array<{ tag: string; binding?: string }> => {
        if (pattern.kind === "OrPattern") {
          return pattern.patterns.flatMap(flattenTags);
        }
        if (pattern.kind !== "ConstructorPattern") {
          throw new FunkScriptError("Invalid catch arm", pattern.span);
        }
        const arg = pattern.args[0];
        const binding =
          arg?.kind === "VariablePattern" ? arg.name.name : undefined;
        return [
          binding !== undefined
            ? { tag: pattern.constructorName.name, binding }
            : { tag: pattern.constructorName.name },
        ];
      };
      const tagGuard = (tags: readonly string[]): string => {
        const check =
          tags.length === 1
            ? `${errVar}._tag === ${JSON.stringify(tags[0])}`
            : `(${tags.map((t) => `${errVar}._tag === ${JSON.stringify(t)}`).join(" || ")})`;
        return `typeof ${errVar} === "object" && ${errVar} !== null && "_tag" in ${errVar} && ${check}`;
      };
      const branches: string[] = [];
      for (const arm of taggedArms) {
        const items = flattenTags(arm.pattern);
        const body = this.context.emitFunctionBody(arm.body);
        const firstBinding = items[0]?.binding;
        const uniformBinding = items.every(
          (item) => item.binding === firstBinding,
        );
        if (uniformBinding) {
          const bindLine = firstBinding
            ? `  const ${firstBinding} = ${errVar};\n`
            : "";
          branches.push(
            `if (${tagGuard(items.map((item) => item.tag))}) {\n${bindLine}${body}\n}`,
          );
        } else {
          for (const item of items) {
            const bindLine = item.binding
              ? `  const ${item.binding} = ${errVar};\n`
              : "";
            branches.push(
              `if (${tagGuard([item.tag])}) {\n${bindLine}${body}\n}`,
            );
          }
        }
      }
      const catchAllBind =
        catchAllArm.pattern.kind === "VariablePattern"
          ? `const ${catchAllArm.pattern.name.name} = ${errVar};\n`
          : "";
      const catchAllBody = this.context.emitFunctionBody(catchAllArm.body);
      const handler = `(${errVar}) => {\n${branches.join("\n")}\n${catchAllBind}${catchAllBody}\n}`;
      if (expr.isPipeline || !expr.scrutinee) {
        return `${effect}.catch(${handler})`;
      }
      return `${effect}.catch(${this.context.emitExpression(expr.scrutinee)}, ${handler})`;
    }

    const collectCases = (pattern: Pattern, body: string): string[] => {
      if (pattern.kind === "OrPattern") {
        return pattern.patterns.flatMap((part) => collectCases(part, body));
      }
      if (pattern.kind !== "ConstructorPattern") {
        throw new FunkScriptError("Invalid catch arm", pattern.span);
      }
      const arg = pattern.args[0];
      const binding = arg?.kind === "VariablePattern" ? arg.name.name : "";
      return [
        `${JSON.stringify(pattern.constructorName.name)}: (${binding}) => {\n${body}\n}`,
      ];
    };
    const cases = expr.arms.flatMap((arm) =>
      collectCases(arm.pattern, this.context.emitFunctionBody(arm.body)),
    );
    const handlers = `{\n${cases.join(",\n")}\n}`;
    if (expr.isPipeline || !expr.scrutinee) {
      return `${effect}.catchTags(${handlers})`;
    }
    return `${effect}.catchTags(${this.context.emitExpression(expr.scrutinee)}, ${handlers})`;
  }

  private emitJSNullishMatch(
    scrutinee: Expression | undefined,
    arms: MatchArm[],
  ): string {
    if (!arms.length)
      throw new FunkScriptError(
        "JSNullish match requires at least one arm",
        scrutinee?.span ?? {
          start: { line: 1, column: 1, offset: 0 },
          end: { line: 1, column: 1, offset: 0 },
        },
      );
    // Always capture once: a property getter or foreign expression may be effectful.
    const value = "$jsNullish";
    const preamble = scrutinee
      ? `const ${value} = ${this.context.emitExpression(scrutinee)};`
      : "";
    const branches: string[] = [];
    let coversSuccess = false;
    let coversNull = false;
    let coversUndefined = false;
    let coversAll = false;
    let terminated = false;

    for (const arm of arms) {
      const {
        condition: baseCondition,
        binding,
        caseKind,
      } = classifyNullishPattern(arm.pattern, value);
      let condition = baseCondition;

      if (arm.guard) {
        const guard = this.context.emitExpression(arm.guard);
        // Bind the narrowed value inside an IIFE so TypeScript preserves its
        // narrowed type without triggering TS7006 on an unannotated arrow param.
        const guardExpr = binding
          ? `(() => {\n  const ${binding} = ${value};\n  return (${guard});\n})()`
          : `(${guard})`;
        condition =
          condition === "true" ? guardExpr : `${condition} && ${guardExpr}`;
      } else {
        coversSuccess ||= caseKind === "success" || caseKind === "all";
        coversNull ||=
          caseKind === "null" || caseKind === "failure" || caseKind === "all";
        coversUndefined ||=
          caseKind === "undefined" ||
          caseKind === "failure" ||
          caseKind === "all";
        coversAll ||= caseKind === "all";
      }
      const body = this.context.emitFunctionBody(arm.body);
      const complete =
        !arm.guard && coversSuccess && coversNull && coversUndefined;
      const bindingValue =
        complete && caseKind === "failure"
          ? `${value} as null | undefined`
          : value;
      const bindingLine = binding
        ? `  const ${binding} = ${bindingValue};\n`
        : "";
      if ((caseKind === "all" || complete) && !arm.guard) {
        branches.push(
          `${branches.length ? "else " : ""}{\n${bindingLine}${body}\n}`,
        );
        terminated = true;
        break;
      }
      branches.push(
        `${branches.length ? "else " : ""}if (${condition}) {\n${bindingLine}${body}\n}`,
      );
    }
    if (terminated || coversAll) {
      // A wildcard arm emitted an unconditional final branch.
    } else if (!(coversSuccess && coversNull && coversUndefined)) {
      branches.push(
        `else {\n  const __nonExhaustive: never = ${value};\n  void __nonExhaustive;\n  throw new Error("Non-exhaustive JSNullish match");\n}`,
      );
    } else {
      // Even with all cases covered, retain a final assertion so TypeScript can
      // infer a non-optional return type for separately tested conditions.
      branches.push(
        `else {\n  const __exhaustive: never = ${value};\n  return __exhaustive;\n}`,
      );
    }
    const bodyLines = preamble
      ? `  ${preamble}\n  ${branches.join(" ")}`
      : `  ${branches.join(" ")}`;
    return scrutinee
      ? `(() => {\n${bodyLines}\n})()`
      : `(${value}) => {\n${bodyLines}\n}`;
  }
}
