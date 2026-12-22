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
  collectPatternVariables,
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
import { indentContinuation } from "./indent.js";
import { patternHasOptionalField } from "./declarations.js";

const JS_ERROR_NAMES = new Set([
  "Error",
  "TypeError",
  "RangeError",
  "SyntaxError",
  "ReferenceError",
  "URIError",
  "EvalError",
]);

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
    const typeName = (type: TypeNode | undefined): string | undefined => {
      if (type?.kind === "EffectTypeNode") return "Effect";
      if (type?.kind === "TypeReferenceNode") return type.name.name;
      if (type?.kind === "QualifiedTypeReferenceNode") {
        return type.parts[type.parts.length - 1]?.name;
      }
      return undefined;
    };
    if (
      typeName(scrutineeType) === "Effect" ||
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
    const hasNullishFailurePattern = expr.arms.some((arm) => {
      const p = arm.pattern;
      return (
        p.kind === "ConstructorPattern" &&
        p.constructorName.name === "Failure" &&
        p.args.some(
          (arg) =>
            arg.kind === "ConstructorPattern" &&
            (arg.constructorName.name === "Null" ||
              arg.constructorName.name === "Undefined"),
        )
      );
    });
    const isKnownTaggedFailure =
      scrutineeType?.kind === "TypeReferenceNode" &&
      (scrutineeType.name.name === "Result" ||
        (this.context.isTaggedUnionVariant?.(
          scrutineeType.name.name,
          "Failure",
        ) ??
          false));
    if (hasNullishFailurePattern && !isKnownTaggedFailure) {
      throw new FunkScriptError(
        "Failure(Null) and Failure(Undefined) require a statically known JSNullish<T> scrutinee; add a JSNullish annotation before matching",
        expr.span,
      );
    }
    if (
      scrutineeType?.kind === "TypeReferenceNode" &&
      scrutineeType.name.name === "JSOptional"
    ) {
      return this.emitJSOptionalMatch(expr.scrutinee!, expr.arms);
    }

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
    const isOptional = expr.scrutinee
      ? this.context.isOptionalValue(expr.scrutinee)
      : false;

    const hasWildcard = expr.arms.some(
      (a) => a.pattern.kind === "WildcardPattern",
    );
    const lastArm = expr.arms[expr.arms.length - 1];
    const isBooleanLiteralPattern = (
      p: Pattern,
    ): p is LiteralPattern & { literal: BooleanLiteral } =>
      p.kind === "LiteralPattern" && p.literal.kind === "BooleanLiteral";
    const lastArmIsUnguardedBool = Boolean(
      lastArm && !lastArm.guard && isBooleanLiteralPattern(lastArm.pattern),
    );
    const oppositeBoolValue =
      lastArmIsUnguardedBool &&
      lastArm &&
      isBooleanLiteralPattern(lastArm.pattern)
        ? !lastArm.pattern.literal.value
        : undefined;
    const hasOppositeUnguarded =
      oppositeBoolValue !== undefined &&
      expr.arms
        .slice(0, -1)
        .some(
          (a) =>
            !a.guard &&
            isBooleanLiteralPattern(a.pattern) &&
            a.pattern.literal.value === oppositeBoolValue,
        );
    const isExhaustiveBooleanMatch =
      !hasWildcard && lastArmIsUnguardedBool && hasOppositeUnguarded;

    for (let i = 0; i < expr.arms.length; i++) {
      const arm = expr.arms[i];
      const isLastArm = i === expr.arms.length - 1;
      let payloadName: string | undefined;
      let recordPattern: RecordPattern | undefined;
      if (payloadFields) {
        const pat = arm.pattern;
        if (
          pat.kind === "ConstructorPattern" &&
          pat.constructorName.name === "Some" &&
          pat.args.length === 1 &&
          pat.args[0].kind === "VariablePattern"
        ) {
          payloadName = pat.args[0].name.name;
        } else if (
          pat.kind === "ConstructorPattern" &&
          pat.constructorName.name === "Some" &&
          pat.args.length === 1 &&
          pat.args[0].kind === "RecordPattern"
        ) {
          recordPattern = pat.args[0];
        } else if (
          pat.kind === "ConstructorPattern" &&
          pat.constructorName.name === "Some" &&
          pat.args.length === 1
        ) {
          // Allowed: Some(...) with any pattern
        } else if (!(
          pat.kind === "WildcardPattern" ||
          (pat.kind === "ConstructorPattern" &&
            pat.constructorName.name === "None" &&
            pat.args.length === 0)
        )) {
          throw new FunkScriptError(
            "Match an optional record with Some(name), Some({...}), None, or _",
            pat.span,
          );
        }
      }
      let payloadType: TypeNode | undefined;
      if (expr.scrutinee && this.context.getTypeNodeForExpression) {
        const scrutineeType = this.context.getTypeNodeForExpression(
          expr.scrutinee,
        );
        if (
          scrutineeType?.kind === "TypeReferenceNode" &&
          scrutineeType.name.name === "Option" &&
          scrutineeType.typeArgs?.length === 1
        ) {
          payloadType = scrutineeType.typeArgs[0];
        } else {
          payloadType = scrutineeType;
        }
      }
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
        if (
          (arm.pattern.kind === "WildcardPattern" && !arm.guard) ||
          (isExhaustiveBooleanMatch && isLastArm)
        ) {
          const body = this.emitArmHandler(
            arm.body,
            arm.pattern,
            expr.scrutinee,
            payloadFields,
          );
          code += `\n  .otherwise(${body})`;
        } else {
          const pat = matchPattern(this.context, arm.pattern);
          const body = this.emitArmHandler(
            arm.body,
            arm.pattern,
            expr.scrutinee,
            payloadFields,
          );
          if (arm.guard) {
            let guardFn: string;
            if (arm.pattern.kind === "RecordPattern") {
              const scrutineeName =
                expr.scrutinee?.kind === "Identifier"
                  ? expr.scrutinee.name
                  : undefined;
              const unpackLines = emitRecordPatternUnpack(
                this.context,
                arm.pattern,
                "$matched",
              );
              if (unpackLines.length > 0) {
                const lines = [
                  ...(scrutineeName
                    ? [`const ${scrutineeName} = $matched;`]
                    : []),
                  ...unpackLines,
                  `return ${indentContinuation(this.context.emitExpression(arm.guard), 4)};`,
                ];
                guardFn = `($matched) => {\n    ${lines.join("\n    ")}\n  }`;
              } else if (scrutineeName) {
                guardFn = `(${scrutineeName}) => ${this.context.emitExpression(arm.guard)}`;
              } else {
                guardFn = `($matched) => ${this.context.emitExpression(arm.guard)}`;
              }
            } else if (
              arm.pattern.kind === "OrPattern" &&
              arm.pattern.patterns.every((p) => p.kind === "RecordPattern")
            ) {
              const scrutineeName =
                expr.scrutinee?.kind === "Identifier"
                  ? expr.scrutinee.name
                  : undefined;
              const unpackLines = emitPatternUnpackLines(
                this.context,
                arm.pattern,
                "$matched",
              );
              if (unpackLines.length > 0) {
                const lines = [
                  ...(scrutineeName
                    ? [`const ${scrutineeName} = $matched;`]
                    : []),
                  ...unpackLines,
                  `return ${indentContinuation(this.context.emitExpression(arm.guard), 4)};`,
                ];
                guardFn = `($matched) => {\n    ${lines.join("\n    ")}\n  }`;
              } else if (scrutineeName) {
                guardFn = `(${scrutineeName}) => ${this.context.emitExpression(arm.guard)}`;
              } else {
                guardFn = `($matched) => ${this.context.emitExpression(arm.guard)}`;
              }
            } else {
              const vars = collectPatternVariables(arm.pattern);
              if (vars.length > 0) {
                const some =
                  arm.pattern.kind === "ConstructorPattern" &&
                  arm.pattern.constructorName.name === "Some" &&
                  arm.pattern.args.length === 1 &&
                  (arm.pattern.args[0].kind === "VariablePattern" ||
                    (arm.pattern.args[0].kind === "ArrayPattern" &&
                      isSimpleBindingPattern(arm.pattern.args[0])));
                const someRecord =
                  arm.pattern.kind === "ConstructorPattern" &&
                  arm.pattern.constructorName.name === "Some" &&
                  arm.pattern.args.length === 1 &&
                  arm.pattern.args[0].kind === "RecordPattern" &&
                  (isSimpleBindingPattern(arm.pattern.args[0]) ||
                    patternHasOptionalField(
                      arm.pattern.args[0],
                      payloadFields,
                    ));
                const directOptional =
                  expr.scrutinee?.kind === "Identifier" &&
                  this.context.isOptionalParameter(expr.scrutinee.name);
                let unpack: string;
                if (someRecord) {
                  unpack = emitSomeRecordUnpack(
                    this.context,
                    (arm.pattern as ConstructorPattern)
                      .args[0] as RecordPattern,
                    payloadFields,
                    directOptional || isOptional,
                  );
                } else if (arm.pattern.kind === "VariablePattern") {
                  unpack = `const ${vars[0]} = $matched;`;
                } else if (some) {
                  const target = this.context.emitBindingTarget(
                    (arm.pattern as ConstructorPattern).args[0],
                  );
                  unpack = `const { value: ${target} } = $matched;`;
                } else if (
                  arm.pattern.kind === "ConstructorPattern" &&
                  JS_ERROR_NAMES.has(arm.pattern.constructorName.name)
                ) {
                  unpack = `const { ${vars.join(", ")} } = $matched;`;
                } else {
                  unpack = emitPatternUnpackLines(
                    this.context,
                    arm.pattern,
                    "$matched",
                    {
                      isOptionalScrutinee: directOptional || isOptional,
                      payloadFields,
                    },
                  ).join("\n    ");
                }
                guardFn = `($matched) => {\n    ${unpack}\n    return ${indentContinuation(this.context.emitExpression(arm.guard), 4)};\n  }`;
              } else {
                guardFn = `() => ${this.context.emitExpression(arm.guard)}`;
              }
            }
            code += `\n  .with(${pat}, ${guardFn}, ${indentContinuation(body, 2)})`;
          } else {
            code += `\n  .with(${pat}, ${indentContinuation(body, 2)})`;
          }
        }
      } finally {
        if (payloadName && payloadFields) {
          this.context.leaveOptionalPayload();
        } else if (recordPattern && payloadFields) {
          this.context.leaveOptionalRecordPattern?.();
        }
      }
    }

    if (!hasWildcard && !isExhaustiveBooleanMatch) {
      code += `\n  .exhaustive()`;
    }

    if (isPipe) {
      code += `)`;
    }

    return code;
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
          pattern.args[0].kind !== "VariablePattern" &&
          pattern.args[0].kind !== "WildcardPattern") ||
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

    this.context.addEffectImport?.("Effect");
    const handler = (
      tag: "Failure" | "Success",
      key: "onFailure" | "onSuccess",
    ) => {
      const arm = handlers.get(tag)!;
      const pat = arm.pattern as ConstructorPattern;
      const arg = pat.args[0];
      const binding = arg?.kind === "VariablePattern" ? arg.name.name : "";
      const body = this.context.emitFunctionBody(arm.body);
      return `${key}: (${binding}) => {\n${body}\n}`;
    };
    const options = `{
${handler("Failure", "onFailure")},
${handler("Success", "onSuccess")}
}`;
    if (expr.isPipeline || !expr.scrutinee) {
      return `(__effectInput) => Effect.match(__effectInput, ${options})`;
    }
    return `Effect.match(${this.context.emitExpression(expr.scrutinee)}, ${options})`;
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
          ? `${parameter} => {\n  ${indentContinuation(this.context.emitFunctionBody(body), 2)}\n  }`
          : `${parameter} => ${this.context.emitArrowExpression(body)}`;
      }
    }
    if (pat?.kind === "RecordPattern") {
      const scrutineeName =
        scrutinee?.kind === "Identifier" ? scrutinee.name : undefined;
      const unpackLines = emitRecordPatternUnpack(
        this.context,
        pat,
        "$matched",
      );

      if (unpackLines.length > 0) {
        const lines: string[] = [];
        if (scrutineeName) {
          lines.push(`const ${scrutineeName} = $matched;`);
        }
        lines.push(...unpackLines);
        if (body.kind === "BlockStatement") {
          return `($matched) => {\n    ${lines.join("\n    ")}\n  ${indentContinuation(this.context.emitFunctionBody(body), 2)}\n  }`;
        }
        return `($matched) => {\n    ${lines.join("\n    ")}\n    return ${indentContinuation(this.context.emitExpression(body), 4)};\n  }`;
      }

      if (scrutineeName) {
        if (body.kind === "BlockStatement") {
          return `(${scrutineeName}) => {\n  ${indentContinuation(this.context.emitFunctionBody(body), 2)}\n  }`;
        }
        return `(${scrutineeName}) => ${this.context.emitArrowExpression(body)}`;
      }

      if (body.kind === "BlockStatement") {
        return `($matched) => {\n  ${indentContinuation(this.context.emitFunctionBody(body), 2)}\n  }`;
      }
      return `($matched) => ${this.context.emitArrowExpression(body)}`;
    }

    if (pat?.kind === "ArrayPattern") {
      const scrutineeName =
        scrutinee?.kind === "Identifier" ? scrutinee.name : undefined;
      const names = collectPatternVariables(pat);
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
          ? `${parameter} => {\n  ${indentContinuation(this.context.emitFunctionBody(body), 2)}\n  }`
          : `${parameter} => ${this.context.emitArrowExpression(body)}`;
      }
      const lines: string[] = [];
      if (scrutineeName) {
        lines.push(`const ${scrutineeName} = $matched;`);
      }
      lines.push(...emitPatternUnpackLines(this.context, pat, "$matched"));
      if (lines.length > 0) {
        if (body.kind === "BlockStatement") {
          return `($matched) => {\n    ${lines.join("\n    ")}\n  ${indentContinuation(this.context.emitFunctionBody(body), 2)}\n  }`;
        }
        return `($matched) => {\n    ${lines.join("\n    ")}\n    return ${indentContinuation(this.context.emitExpression(body), 4)};\n  }`;
      }
      if (body.kind === "BlockStatement") {
        return `() => {\n  ${indentContinuation(this.context.emitFunctionBody(body), 2)}\n  }`;
      }
      return `() => ${this.context.emitArrowExpression(body)}`;
    }

    if (
      pat?.kind === "OrPattern" &&
      pat.patterns.every((p) => p.kind === "RecordPattern")
    ) {
      const scrutineeName =
        scrutinee?.kind === "Identifier" ? scrutinee.name : undefined;
      const first = pat.patterns[0];
      if (first?.kind === "RecordPattern") {
        const signature = patternBindingSignature(first);
        const names = collectPatternVariables(first);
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
            ? `${parameter} => {\n  ${indentContinuation(this.context.emitFunctionBody(body), 2)}\n  }`
            : `${parameter} => ${this.context.emitArrowExpression(body)}`;
        }
      }
      const unpackLines = emitPatternUnpackLines(this.context, pat, "$matched");
      if (unpackLines.length > 0) {
        const lines: string[] = [];
        if (scrutineeName) {
          lines.push(`const ${scrutineeName} = $matched;`);
        }
        lines.push(...unpackLines);
        if (body.kind === "BlockStatement") {
          return `($matched) => {\n    ${lines.join("\n    ")}\n  ${indentContinuation(this.context.emitFunctionBody(body), 2)}\n  }`;
        }
        return `($matched) => {\n    ${lines.join("\n    ")}\n    return ${indentContinuation(this.context.emitExpression(body), 4)};\n  }`;
      }
      if (scrutineeName) {
        if (body.kind === "BlockStatement") {
          return `(${scrutineeName}) => {\n  ${indentContinuation(this.context.emitFunctionBody(body), 2)}\n  }`;
        }
        return `(${scrutineeName}) => ${this.context.emitArrowExpression(body)}`;
      }
      if (body.kind === "BlockStatement") {
        return `($matched) => {\n  ${indentContinuation(this.context.emitFunctionBody(body), 2)}\n  }`;
      }
      return `($matched) => ${this.context.emitArrowExpression(body)}`;
    }

    const vars = pat ? collectPatternVariables(pat) : [];
    const isOptional = scrutinee
      ? this.context.isOptionalValue(scrutinee)
      : false;
    if (
      pat?.kind === "ConstructorPattern" &&
      JS_ERROR_NAMES.has(pat.constructorName.name)
    ) {
      if (vars.length > 0) {
        const unpack = `const { ${vars.join(", ")} } = $matched;`;
        if (body.kind === "BlockStatement") {
          return `($matched) => {\n    ${unpack}\n  ${indentContinuation(this.context.emitFunctionBody(body), 2)}\n  }`;
        }
        return `($matched) => {\n    ${unpack}\n    return ${indentContinuation(this.context.emitExpression(body), 4)};\n  }`;
      }
      if (body.kind === "BlockStatement") {
        return `() => {\n  ${indentContinuation(this.context.emitFunctionBody(body), 2)}\n  }`;
      }
      return `() => ${this.context.emitArrowExpression(body)}`;
    }
    if (
      pat?.kind === "ConstructorPattern" &&
      pat.constructorName.name === "Some" &&
      pat.args.length === 1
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
              ? `${parameter} => {\n  ${indentContinuation(this.context.emitFunctionBody(body), 2)}\n  }`
              : `${parameter} => ${this.context.emitArrowExpression(body)}`;
          }
        }
        const unpack = emitSomeRecordUnpack(
          this.context,
          arg,
          payloadFields,
          isOptional,
        );
        if (unpack) {
          if (body.kind === "BlockStatement")
            return `($matched) => {\n    ${unpack}\n  ${indentContinuation(this.context.emitFunctionBody(body), 2)}\n  }`;
          return `($matched) => {\n    ${unpack}\n    return ${indentContinuation(this.context.emitExpression(body), 4)};\n  }`;
        }
        if (body.kind === "BlockStatement")
          return `() => {\n  ${indentContinuation(this.context.emitFunctionBody(body), 2)}\n  }`;
        return `() => ${this.context.emitArrowExpression(body)}`;
      }
      if (arg.kind === "LiteralPattern") {
        if (body.kind === "BlockStatement")
          return `() => {\n  ${indentContinuation(this.context.emitFunctionBody(body), 2)}\n  }`;
        return `() => ${this.context.emitArrowExpression(body)}`;
      }
      if (arg.kind === "ArrayPattern" && isSimpleBindingPattern(arg)) {
        const bindingTarget = this.context.emitBindingTarget(arg);
        if (bindingTarget && bindingTarget !== "[]" && bindingTarget !== "{}") {
          const parameter = `({ value: ${bindingTarget} })`;
          if (body.kind === "BlockStatement")
            return `${parameter} => {\n  ${indentContinuation(this.context.emitFunctionBody(body), 2)}\n  }`;
          return `${parameter} => ${this.context.emitArrowExpression(body)}`;
        }
      } else if (vars.length > 0) {
        const unpack = emitPatternUnpackLines(this.context, pat, "$matched", {
          isOptionalScrutinee: isOptional,
          payloadFields,
        }).join("\n    ");
        if (body.kind === "BlockStatement")
          return `($matched) => {\n    ${unpack}\n  ${indentContinuation(this.context.emitFunctionBody(body), 2)}\n  }`;
        return `($matched) => {\n    ${unpack}\n    return ${indentContinuation(this.context.emitExpression(body), 4)};\n  }`;
      }
      if (body.kind === "BlockStatement")
        return `() => {\n  ${indentContinuation(this.context.emitFunctionBody(body), 2)}\n  }`;
      return `() => ${this.context.emitArrowExpression(body)}`;
    }
    if (vars.length > 0 && pat) {
      const unpack =
        pat.kind === "VariablePattern"
          ? `const { ${vars[0]} } = $matched;`
          : emitPatternUnpackLines(this.context, pat, "$matched", {
              isOptionalScrutinee: isOptional,
              payloadFields,
            }).join("\n    ");
      if (body.kind === "BlockStatement") {
        return `($matched) => {\n    ${unpack}\n  ${indentContinuation(this.context.emitFunctionBody(body), 2)}\n  }`;
      }
      return `($matched) => {\n    ${unpack}\n    return ${indentContinuation(this.context.emitExpression(body), 4)};\n  }`;
    }

    if (body.kind === "BlockStatement") {
      return `() => {\n  ${indentContinuation(this.context.emitFunctionBody(body), 2)}\n  }`;
    }
    return `() => ${this.context.emitArrowExpression(body)}`;
  }

  private emitIfElseMatch(
    arms: MatchArm[],
    getCondition: (arm: MatchArm) => string,
  ): string {
    const hasBlockArm = arms.some((a) => a.body.kind === "BlockStatement");
    if (!hasBlockArm) {
      let code = "";
      for (let i = 0; i < arms.length; i++) {
        const arm = arms[i];
        const isDefault =
          (arm.pattern.kind === "WildcardPattern" ||
            arm.pattern.kind === "VariablePattern") &&
          !arm.guard;
        const body = this.context.emitExpression(arm.body as Expression);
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
      const isDefault =
        (arm.pattern.kind === "WildcardPattern" ||
          arm.pattern.kind === "VariablePattern") &&
        !arm.guard;
      const inner =
        arm.body.kind === "BlockStatement"
          ? this.context.emitFunctionBody(arm.body)
          : `  return ${this.context.emitExpression(arm.body)};`;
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
    this.context.addEffectImport?.("Effect");
    const collectCases = (pattern: Pattern, body: string): string[] => {
      if (pattern.kind === "OrPattern") {
        return pattern.patterns.flatMap((part) => collectCases(part, body));
      }
      if (pattern.kind !== "ConstructorPattern") {
        throw new Error("Invalid catch arm");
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
      return `(__catchInput) => Effect.catchTags(__catchInput, ${handlers})`;
    }
    return `Effect.catchTags(${this.context.emitExpression(expr.scrutinee)}, ${handlers})`;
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
      const pat = arm.pattern;
      let condition: string;
      let binding: string | undefined;
      let caseKind: "success" | "null" | "undefined" | "failure" | "all";
      if (pat.kind === "WildcardPattern" || pat.kind === "VariablePattern") {
        condition = "true";
        caseKind = "all";
        if (pat.kind === "VariablePattern") binding = pat.name.name;
      } else if (
        pat.kind === "ConstructorPattern" &&
        pat.constructorName.name === "Success"
      ) {
        const arg = pat.args[0];
        if (
          pat.args.length !== 1 ||
          (arg.kind !== "VariablePattern" && arg.kind !== "WildcardPattern")
        ) {
          throw new FunkScriptError(
            "JSNullish Success expects one variable or '_' pattern",
            pat.span,
          );
        }
        condition = `(${value} !== null && ${value} !== undefined)`;
        caseKind = "success";
        if (arg.kind === "VariablePattern") binding = arg.name.name;
      } else if (
        pat.kind === "ConstructorPattern" &&
        pat.constructorName.name === "Failure"
      ) {
        const arg = pat.args[0];
        if (pat.args.length !== 1) {
          throw new FunkScriptError(
            "JSNullish Failure expects Null, Undefined, a variable, or '_'",
            pat.span,
          );
        }
        if (
          arg.kind === "ConstructorPattern" &&
          arg.args.length === 0 &&
          arg.constructorName.name === "Null"
        ) {
          condition = `(${value} === null)`;
          caseKind = "null";
        } else if (
          arg.kind === "ConstructorPattern" &&
          arg.args.length === 0 &&
          arg.constructorName.name === "Undefined"
        ) {
          condition = `(${value} === undefined)`;
          caseKind = "undefined";
        } else if (
          arg.kind === "VariablePattern" ||
          arg.kind === "WildcardPattern"
        ) {
          condition = `(${value} === null || ${value} === undefined)`;
          caseKind = "failure";
          if (arg.kind === "VariablePattern") binding = arg.name.name;
        } else {
          throw new FunkScriptError(
            "JSNullish Failure expects Null, Undefined, a variable, or '_'",
            pat.span,
          );
        }
      } else {
        throw new FunkScriptError(
          "Match JSNullish using Success(value), Failure(Null), Failure(Undefined), or '_'",
          pat.span,
        );
      }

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

  private emitJSOptionalMatch(scrutinee: Expression, arms: MatchArm[]): string {
    const scrutineeId =
      scrutinee.kind === "Identifier" ? scrutinee.name : "$jsOpt";
    const preamble =
      scrutinee.kind === "Identifier"
        ? ""
        : `const $jsOpt = ${this.context.emitExpression(scrutinee)};\n  `;

    const hasWildcard = arms.some(
      (a) =>
        (a.pattern.kind === "WildcardPattern" ||
          a.pattern.kind === "VariablePattern") &&
        !a.guard,
    );
    const hasSome = arms.some(
      (a) =>
        a.pattern.kind === "ConstructorPattern" &&
        a.pattern.constructorName.name === "Some" &&
        !a.guard,
    );
    const hasFullNone = arms.some(
      (a) =>
        a.pattern.kind === "ConstructorPattern" &&
        a.pattern.constructorName.name === "None" &&
        !a.guard &&
        ((a.pattern.args ?? []).length === 0 ||
          a.pattern.args[0]?.kind === "WildcardPattern"),
    );
    const hasNull = arms.some(
      (a) =>
        a.pattern.kind === "ConstructorPattern" &&
        a.pattern.constructorName.name === "None" &&
        !a.guard &&
        ((a.pattern.args?.[0]?.kind === "VariablePattern" &&
          a.pattern.args[0].name.name === "null") ||
          (a.pattern.args?.[0]?.kind === "ConstructorPattern" &&
            a.pattern.args[0].constructorName.name === "Null")),
    );
    const hasUndefined = arms.some(
      (a) =>
        a.pattern.kind === "ConstructorPattern" &&
        a.pattern.constructorName.name === "None" &&
        !a.guard &&
        ((a.pattern.args?.[0]?.kind === "VariablePattern" &&
          a.pattern.args[0].name.name === "undefined") ||
          (a.pattern.args?.[0]?.kind === "ConstructorPattern" &&
            a.pattern.args[0].constructorName.name === "Undefined")),
    );
    const isExhaustive =
      hasWildcard || (hasSome && (hasFullNone || (hasNull && hasUndefined)));

    const branches: string[] = [];
    for (let i = 0; i < arms.length; i++) {
      const arm = arms[i];
      const pat = arm.pattern;
      const isWildcard =
        (pat.kind === "WildcardPattern" || pat.kind === "VariablePattern") &&
        !arm.guard;
      const bindings: string[] = [];
      let cond = "true";

      if (pat.kind === "ConstructorPattern") {
        if (pat.constructorName.name === "Some") {
          cond = `(${scrutineeId} !== null && ${scrutineeId} !== undefined)`;
          if (pat.args.length === 1 && pat.args[0].kind === "VariablePattern") {
            bindings.push(`const ${pat.args[0].name.name} = ${scrutineeId};`);
          }
        } else if (pat.constructorName.name === "None") {
          const arg = pat.args[0];
          if (
            (arg?.kind === "VariablePattern" &&
              arg.name.name === "undefined") ||
            (arg?.kind === "ConstructorPattern" &&
              arg.constructorName.name === "Undefined")
          ) {
            cond = `(${scrutineeId} === undefined)`;
          } else if (
            (arg?.kind === "VariablePattern" && arg.name.name === "null") ||
            (arg?.kind === "ConstructorPattern" &&
              arg.constructorName.name === "Null")
          ) {
            cond = `(${scrutineeId} === null)`;
          } else {
            cond = `(${scrutineeId} === null || ${scrutineeId} === undefined)`;
          }
        }
      } else if (pat.kind === "VariablePattern") {
        bindings.push(`const ${pat.name.name} = ${scrutineeId};`);
      }

      if (arm.guard) {
        const g = this.context.emitExpression(arm.guard);
        const guard = bindings.length
          ? `(() => { ${bindings.join(" ")} return (${g}); })()`
          : `(${g})`;
        cond = cond === "true" ? guard : `(${cond} && ${guard})`;
      }

      const bodyCode =
        arm.body.kind === "BlockStatement"
          ? this.context.emitFunctionBody(arm.body)
          : `  return ${this.context.emitExpression(arm.body)};`;
      const inner =
        bindings.length > 0
          ? `  ${bindings.join("\n  ")}\n${bodyCode}`
          : bodyCode;

      const isLast = i === arms.length - 1;
      if (i === 0) {
        if (isWildcard) {
          branches.push(inner);
          break;
        }
        branches.push(`if (${cond}) {\n${inner}\n}`);
      } else if (
        isWildcard ||
        (isLast && !arm.guard && pat.kind !== "ConstructorPattern")
      ) {
        branches.push(`else {\n${inner}\n}`);
        break;
      } else if (
        isExhaustive &&
        isLast &&
        !arm.guard &&
        pat.kind === "ConstructorPattern"
      ) {
        branches.push(`else {\n${inner}\n}`);
        break;
      } else {
        branches.push(`else if (${cond}) {\n${inner}\n}`);
      }
    }

    if (!isExhaustive) {
      branches.push(
        `else {\n  const __nonExhaustive: never = ${scrutineeId};\n  return __nonExhaustive;\n}`,
      );
    }

    return `(() => {\n  ${preamble}${branches.join(" ")}\n})()`;
  }
}
