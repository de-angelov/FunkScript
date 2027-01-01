import { temporaryNames } from "./local-bindings.js";
import { JS_ERROR_NAMES } from "../js-error-names.js";
import { collectBindingNames } from "../ast/bindings.js";
import type {
  BindingTarget,
  Expression,
  FunctionBody,
  MatchArm,
  Pattern,
  RecordPattern,
  RecordTypeNode,
  StringLiteral,
  TypeNode,
} from "../ast/types.js";
import {
  emitUnpackedRecordPattern,
  patternHasOptionalField,
} from "./declarations.js";

export type RecordFieldInfo = {
  optional: boolean;
  defaultBinding?: string | undefined;
  fields?: Map<string, RecordFieldInfo> | undefined;
};

export interface MatchEmitterContext {
  readonly sourceNames: ReadonlySet<string>;
  emitExpression(expression: Expression): string;
  emitFunctionBody(
    body: FunctionBody,
    preserveReturnLiterals?: boolean,
  ): string;
  emitArrowExpression(expression: Expression): string;
  withNonContextualRecord?<T>(fn: () => T): T;
  emitBindingTarget(target: BindingTarget | Pattern): string;
  emitStringLiteral(literal: StringLiteral): string;
  recordField(expression: Expression): RecordFieldInfo | undefined;
  recordFields?(name: string): Map<string, RecordFieldInfo> | undefined;
  getRecordTypeNode?(name: string): RecordTypeNode | undefined;
  getVariantFields?(name: string): readonly string[] | undefined;
  isTaggedUnionVariant?(type: string, variant: string): boolean;
  recordContracts?: ReadonlyMap<string, RecordTypeNode>;
  getTypeNodeForExpression?(expression: Expression): TypeNode | undefined;
  emitTaggedMatch?(
    expression: Expression | undefined,
    arms: MatchArm[],
    inputType?: TypeNode,
    pipelineSource?: Expression,
  ): string | undefined;
  requireTsPattern(): void;
  requireEffect(siteOffset?: number): string;
  addEffectImport?(name: string): void;
  enterOptionalPayload(
    name: string,
    fields: Map<string, RecordFieldInfo>,
    arm: MatchArm,
    payloadType?: TypeNode,
  ): void;
  leaveOptionalPayload(): void;
  enterOptionalRecordPattern?(
    pattern: RecordPattern,
    fields: Map<string, RecordFieldInfo>,
    arm: MatchArm,
    payloadType?: TypeNode,
  ): void;
  leaveOptionalRecordPattern?(): void;
}

export function emitPatternAsCondition(
  context: MatchEmitterContext,
  pattern: Pattern,
): string {
  if (pattern.kind === "LiteralPattern") {
    if (pattern.literal.kind === "BooleanLiteral" && pattern.literal.rawExpr) {
      return context.emitExpression(pattern.literal.rawExpr);
    }
    if (pattern.literal.kind === "BooleanLiteral") {
      return pattern.literal.value ? "true" : "false";
    }
    if (pattern.literal.kind === "NumberLiteral") {
      return `${pattern.literal.value}`;
    }
    return context.emitStringLiteral(pattern.literal);
  }
  return "true";
}

function isFilteringPattern(pat: Pattern | undefined): boolean {
  if (!pat) return false;
  if (pat.kind === "VariablePattern" || pat.kind === "WildcardPattern") {
    return false;
  }
  return true;
}

export function matchPattern(
  context: MatchEmitterContext,
  pat: Pattern,
): string {
  if (pat.kind === "WildcardPattern") return "P._";
  if (pat.kind === "LiteralPattern") {
    if (pat.literal.kind === "BooleanLiteral")
      return pat.literal.value ? "true" : "false";
    if (pat.literal.kind === "NumberLiteral") return `${pat.literal.value}`;
    return context.emitStringLiteral(pat.literal);
  }
  if (pat.kind === "VariablePattern") return `P.select("${pat.name.name}")`;
  if (pat.kind === "ConstructorPattern") {
    if (JS_ERROR_NAMES.has(pat.constructorName.name)) {
      if (pat.args.length === 0) {
        return `P.instanceOf(${pat.constructorName.name})`;
      }
      if (pat.args.length === 1 && pat.args[0]) {
        return `P.intersection(P.instanceOf(${pat.constructorName.name}), { message: ${matchPattern(context, pat.args[0])} })`;
      }
    }
    if (pat.args.length === 0) {
      return `{ _tag: "${pat.constructorName.name}" }`;
    }
    if (pat.constructorName.name === "Some" && pat.args.length === 1) {
      const arg = pat.args[0];
      if (
        arg &&
        (arg.kind === "ArrayPattern" ||
          arg.kind === "LiteralPattern" ||
          arg.kind === "OrPattern" ||
          arg.kind === "ConstructorPattern")
      ) {
        return `{ _tag: "Some", value: ${matchPattern(context, arg)} }`;
      }
      if (arg?.kind === "RecordPattern") {
        const filteringFields = arg.fields.filter(
          (f) => !f.isRest && isFilteringPattern(f.pattern),
        );
        if (filteringFields.length > 0) {
          const fieldsStr = filteringFields
            .map((f) => `${f.key.name}: ${matchPattern(context, f.pattern!)}`)
            .join(", ");
          return `{ _tag: "Some", value: { ${fieldsStr} } }`;
        }
      }
    }
    const fieldNames = context.getVariantFields?.(pat.constructorName.name);
    if (fieldNames && fieldNames.length === pat.args.length) {
      const filteringFields: string[] = [];
      for (let i = 0; i < fieldNames.length; i++) {
        const arg = pat.args[i];
        const fieldName = fieldNames[i];
        if (arg && fieldName && isFilteringPattern(arg)) {
          filteringFields.push(`${fieldName}: ${matchPattern(context, arg)}`);
        }
      }
      if (filteringFields.length > 0) {
        return `{ _tag: "${pat.constructorName.name}", ${filteringFields.join(", ")} }`;
      }
    } else if (
      !fieldNames &&
      pat.args.length === 1 &&
      pat.args[0]?.kind === "RecordPattern"
    ) {
      const filteringFields = pat.args[0].fields.filter(
        (f) => !f.isRest && isFilteringPattern(f.pattern),
      );
      if (filteringFields.length > 0) {
        const fieldsStr = filteringFields
          .map((f) => `${f.key.name}: ${matchPattern(context, f.pattern!)}`)
          .join(", ");
        return `{ _tag: "${pat.constructorName.name}", ${fieldsStr} }`;
      }
    }
    // Tagged union positional pattern matches fields
    return `{ _tag: "${pat.constructorName.name}" }`;
  }
  if (pat.kind === "OrPattern") {
    const sub = pat.patterns.map((p) => matchPattern(context, p)).join(", ");
    return `P.union(${sub})`;
  }
  if (pat.kind === "RecordPattern") {
    const fields = pat.fields
      .filter((f) => !f.isRest)
      .map((f) => {
        if (!f.pattern || f.pattern.kind === "VariablePattern") {
          return `${f.key.name}: P._`;
        }
        return `${f.key.name}: ${matchPattern(context, f.pattern)}`;
      })
      .join(", ");
    return `{ ${fields} }`;
  }
  if (pat.kind === "ArrayPattern") {
    const elements: string[] = [];
    for (const el of pat.elements) {
      if (el.kind === "RestPattern") {
        elements.push("...P.array()");
      } else if (
        el.kind === "VariablePattern" ||
        el.kind === "WildcardPattern"
      ) {
        elements.push("P._");
      } else {
        elements.push(matchPattern(context, el));
      }
    }
    return `[${elements.join(", ")}]`;
  }
  return "P._";
}

export function collectRecordDestructuring(
  context: MatchEmitterContext,
  pat: RecordPattern,
): string[] {
  const parts: string[] = [];
  const hasRest = pat.fields.some((f) => f.isRest);

  for (const f of pat.fields) {
    if (f.isRest) continue;
    if (!f.pattern) {
      parts.push(f.key.name);
    } else if (f.pattern.kind === "VariablePattern") {
      parts.push(`${f.key.name}: ${f.pattern.name.name}`);
    } else if (f.pattern.kind === "RecordPattern") {
      const sub = collectRecordDestructuring(context, f.pattern);
      if (sub.length > 0) {
        parts.push(`${f.key.name}: { ${sub.join(", ")} }`);
      } else if (hasRest) {
        parts.push(`${f.key.name}: _${f.key.name}`);
      }
    } else if (f.pattern.kind === "ArrayPattern") {
      parts.push(`${f.key.name}: ${context.emitBindingTarget(f.pattern)}`);
    } else if (hasRest) {
      parts.push(`${f.key.name}: _${f.key.name}`);
    }
  }

  if (hasRest) {
    const restField = pat.fields.find((f) => f.isRest)!;
    parts.push(`...${restField.key.name}`);
  }

  return parts;
}

export function emitSomeRecordUnpack(
  context: MatchEmitterContext,
  pat: RecordPattern,
  payloadFields?: Map<string, RecordFieldInfo>,
): string {
  if (patternHasOptionalField(pat, payloadFields)) {
    context.addEffectImport?.("Option");
    const lines: string[] = [
      `const { value: $funkscriptSomeInner } = $matched;`,
      ...emitUnpackedRecordPattern({
        pat,
        basePath: "$funkscriptSomeInner",
        fieldsMap: payloadFields,
        emitBindingTarget: (target) => context.emitBindingTarget(target),
        addEffectImport: (name) => context.addEffectImport?.(name),
      }),
    ];
    return lines.join("\n    ");
  }
  const destructParts = collectRecordDestructuring(context, pat);
  if (destructParts.length === 0) return "";
  return `const { value: { ${destructParts.join(", ")} } } = $matched;`;
}

/** Returns true when a pattern can be unpacked with plain JS destructuring. */

export function isSimpleBindingPattern(pat: Pattern): boolean {
  if (
    pat.kind === "WildcardPattern" ||
    pat.kind === "LiteralPattern" ||
    pat.kind === "VariablePattern"
  ) {
    return true;
  }
  if (pat.kind === "RestPattern") {
    return isSimpleBindingPattern(pat.argument);
  }
  if (pat.kind === "ArrayPattern") {
    return pat.elements.every((el) => isSimpleBindingPattern(el));
  }
  if (pat.kind === "RecordPattern") {
    return pat.fields.every(
      (f) => f.isRest || !f.pattern || isSimpleBindingPattern(f.pattern),
    );
  }
  return false;
}

/** Produces a structural signature of where variables are bound in a pattern. */

export function patternBindingSignature(pat: Pattern): string {
  if (pat.kind === "VariablePattern") return `VAR:${pat.name.name}`;
  if (pat.kind === "WildcardPattern" || pat.kind === "LiteralPattern") {
    return "_";
  }
  if (pat.kind === "RestPattern") {
    return `...${patternBindingSignature(pat.argument)}`;
  }
  if (pat.kind === "ArrayPattern") {
    return `[${pat.elements
      .map((el, i) =>
        collectBindingNames(el).length > 0
          ? `${i}:${patternBindingSignature(el)}`
          : "_",
      )
      .join(",")}]`;
  }
  if (pat.kind === "RecordPattern") {
    const entries = pat.fields
      .filter(
        (f) =>
          f.isRest || !f.pattern || collectBindingNames(f.pattern).length > 0,
      )
      .map((f) =>
        f.isRest
          ? `...${f.key.name}`
          : `${f.key.name}:${f.pattern ? patternBindingSignature(f.pattern) : `VAR:${f.key.name}`}`,
      )
      .sort();
    return `{${entries.join(",")}}`;
  }
  if (pat.kind === "ConstructorPattern") {
    return `${pat.constructorName.name}(${pat.args.map((a) => patternBindingSignature(a)).join(",")})`;
  }
  if (pat.kind === "OrPattern") {
    return `OR(${pat.patterns.map((p) => patternBindingSignature(p)).join("|")})`;
  }
  return "_";
}

/** Emits destructuring and nested unpack lines for a record pattern. */

export function emitRecordPatternUnpack(
  context: MatchEmitterContext,
  pat: RecordPattern,
  targetExpr: string,
  nextTemp: () => string = temporaryNames("__match", context.sourceNames, {
    numbered: true,
  }),
): string[] {
  if (isSimpleBindingPattern(pat)) {
    const destructParts = collectRecordDestructuring(context, pat);
    return destructParts.length > 0
      ? [`const { ${destructParts.join(", ")} } = ${targetExpr};`]
      : [];
  }

  const parts: string[] = [];
  const nestedLines: string[] = [];
  const hasRest = pat.fields.some((f) => f.isRest);

  for (const f of pat.fields) {
    if (f.isRest) {
      parts.push(`...${f.key.name}`);
    } else if (!f.pattern) {
      parts.push(f.key.name);
    } else if (f.pattern.kind === "VariablePattern") {
      parts.push(`${f.key.name}: ${f.pattern.name.name}`);
    } else if (isSimpleBindingPattern(f.pattern)) {
      if (f.pattern.kind === "RecordPattern") {
        const sub = collectRecordDestructuring(context, f.pattern);
        if (sub.length > 0) {
          parts.push(`${f.key.name}: { ${sub.join(", ")} }`);
        } else if (hasRest) {
          parts.push(`${f.key.name}: _${f.key.name}`);
        }
      } else if (f.pattern.kind === "ArrayPattern") {
        const target = context.emitBindingTarget(f.pattern);
        if (target && target !== "[]") {
          parts.push(`${f.key.name}: ${target}`);
        } else if (hasRest) {
          parts.push(`${f.key.name}: _${f.key.name}`);
        }
      } else if (hasRest) {
        parts.push(`${f.key.name}: _${f.key.name}`);
      }
    } else if (collectBindingNames(f.pattern).length > 0) {
      const tmp = nextTemp();
      parts.push(`${f.key.name}: ${tmp}`);
      nestedLines.push(
        ...emitPatternUnpackLines(context, f.pattern, tmp, { nextTemp }),
      );
    } else if (hasRest) {
      parts.push(`${f.key.name}: _${f.key.name}`);
    }
  }

  if (parts.length > 0) {
    return [`const { ${parts.join(", ")} } = ${targetExpr};`, ...nestedLines];
  }
  return nestedLines;
}

/** Recursively unpacks bindings from any match pattern against `targetExpr`. */

export function emitPatternUnpackLines(
  context: MatchEmitterContext,
  pat: Pattern,
  targetExpr: string,
  options?: {
    payloadFields?: Map<string, RecordFieldInfo> | undefined;
    nextTemp?: (() => string) | undefined;
  },
): string[] {
  const nextTemp =
    options?.nextTemp ??
    temporaryNames("__match", context.sourceNames, { numbered: true });
  const vars = collectBindingNames(pat);
  if (vars.length === 0) {
    return [];
  }

  if (pat.kind === "VariablePattern") {
    return [`const ${context.emitBindingTarget(pat)} = ${targetExpr};`];
  }

  if (pat.kind === "RestPattern") {
    return emitPatternUnpackLines(context, pat.argument, targetExpr, {
      nextTemp,
    });
  }

  if (pat.kind === "RecordPattern") {
    return emitRecordPatternUnpack(context, pat, targetExpr, nextTemp);
  }

  if (pat.kind === "ArrayPattern") {
    const lines: string[] = [];
    for (let i = 0; i < pat.elements.length; i++) {
      const el = pat.elements[i];
      if (!el) continue;
      const elemExpr = `${targetExpr}[${i}]`;
      if (el.kind === "RestPattern") {
        if (el.argument.kind === "VariablePattern") {
          lines.push(
            `const ${el.argument.name.name} = ${targetExpr}.slice(${i});`,
          );
        } else if (collectBindingNames(el.argument).length > 0) {
          const tmp = nextTemp();
          lines.push(`const ${tmp} = ${targetExpr}.slice(${i});`);
          lines.push(
            ...emitPatternUnpackLines(context, el.argument, tmp, { nextTemp }),
          );
        }
      } else if (collectBindingNames(el).length > 0) {
        lines.push(
          ...emitPatternUnpackLines(context, el, elemExpr, { nextTemp }),
        );
      }
    }
    return lines;
  }

  if (pat.kind === "OrPattern") {
    const first = pat.patterns[0];
    if (!first) return [];
    const firstSig = patternBindingSignature(first);
    const allSameShape = pat.patterns.every(
      (p) => patternBindingSignature(p) === firstSig,
    );
    if (allSameShape) {
      return emitPatternUnpackLines(context, first, targetExpr, {
        ...options,
        nextTemp,
      });
    }
    const uniqueVars = Array.from(new Set(vars));
    const branches = pat.patterns
      .map((alt) => {
        const orVar = nextTemp();
        const altLines = emitPatternUnpackLines(context, alt, orVar, {
          nextTemp,
        });
        const bodyLines = [...altLines, `return { ${uniqueVars.join(", ")} };`];
        return `.with(${matchPattern(context, alt)}, (${orVar}) => {\n      ${bodyLines.join("\n      ")}\n    })`;
      })
      .join("\n    ");
    return [
      `const { ${uniqueVars.join(", ")} } = match(${targetExpr})\n    ${branches}\n    .otherwise((): never => { throw new Error("Unreachable OrPattern branch"); });`,
    ];
  }

  if (pat.kind === "ConstructorPattern") {
    if (JS_ERROR_NAMES.has(pat.constructorName.name)) {
      return [`const { ${vars.join(", ")} } = ${targetExpr};`];
    }

    if (pat.constructorName.name === "Some" && pat.args.length === 1) {
      const arg = pat.args[0];
      if (!arg) return [];
      if (
        arg.kind === "RecordPattern" &&
        targetExpr === "$matched" &&
        patternHasOptionalField(arg, options?.payloadFields)
      ) {
        return [
          emitSomeRecordUnpack(context, arg, options?.payloadFields),
        ].filter(Boolean);
      }
      if (arg.kind === "VariablePattern") {
        return [
          `const { value: ${context.emitBindingTarget(arg)} } = ${targetExpr};`,
        ];
      }
      if (
        (arg.kind === "RecordPattern" || arg.kind === "ArrayPattern") &&
        isSimpleBindingPattern(arg)
      ) {
        const bindingTarget = context.emitBindingTarget(arg);
        if (
          bindingTarget &&
          bindingTarget !== "[]" &&
          bindingTarget !== "{}" &&
          bindingTarget !== "_"
        ) {
          return [`const { value: ${bindingTarget} } = ${targetExpr};`];
        }
      }
      const tmp = nextTemp();
      return [
        `const { value: ${tmp} } = ${targetExpr};`,
        ...emitPatternUnpackLines(context, arg, tmp, { nextTemp }),
      ];
    }

    const fieldNames = context.getVariantFields?.(pat.constructorName.name);
    if (fieldNames && fieldNames.length === pat.args.length) {
      const parts: string[] = [];
      const nestedLines: string[] = [];
      for (let i = 0; i < fieldNames.length; i++) {
        const arg = pat.args[i];
        const fieldName = fieldNames[i];
        if (!arg || !fieldName || collectBindingNames(arg).length === 0)
          continue;
        if (arg.kind === "VariablePattern") {
          parts.push(`${fieldName}: ${context.emitBindingTarget(arg)}`);
        } else if (
          arg.kind === "RecordPattern" &&
          isSimpleBindingPattern(arg)
        ) {
          const sub = collectRecordDestructuring(context, arg);
          if (sub.length > 0) {
            parts.push(`${fieldName}: { ${sub.join(", ")} }`);
          }
        } else if (arg.kind === "ArrayPattern" && isSimpleBindingPattern(arg)) {
          const target = context.emitBindingTarget(arg);
          if (target && target !== "[]") {
            parts.push(`${fieldName}: ${target}`);
          }
        } else {
          const tmp = nextTemp();
          parts.push(`${fieldName}: ${tmp}`);
          nestedLines.push(
            ...emitPatternUnpackLines(context, arg, tmp, { nextTemp }),
          );
        }
      }
      if (parts.length > 0) {
        return [
          `const { ${parts.join(", ")} } = ${targetExpr};`,
          ...nestedLines,
        ];
      }
      return nestedLines;
    }

    if (
      !fieldNames &&
      pat.args.length === 1 &&
      pat.args[0]?.kind === "RecordPattern"
    ) {
      return emitRecordPatternUnpack(
        context,
        pat.args[0],
        targetExpr,
        nextTemp,
      );
    }

    const fieldsVar = nextTemp();
    const argTargets: string[] = [];
    const nestedLines: string[] = [];
    for (const arg of pat.args) {
      if (collectBindingNames(arg).length === 0) {
        argTargets.push("");
      } else if (arg.kind === "VariablePattern") {
        argTargets.push(arg.name.name);
      } else {
        const tmp = nextTemp();
        argTargets.push(tmp);
        nestedLines.push(
          ...emitPatternUnpackLines(context, arg, tmp, { nextTemp }),
        );
      }
    }
    return [
      `const { _tag: _, ...${fieldsVar} } = ${targetExpr};`,
      `const [${argTargets.join(", ")}] = Object.values(${fieldsVar});`,
      ...nestedLines,
    ];
  }

  return [];
}
