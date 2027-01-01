import type {
  Expression,
  Identifier,
  RecordExpression,
  UpperIdentifier,
} from "../ast/types.js";
import { indentContinuation } from "./indent.js";
import { emitPropertyKey } from "./types.js";

const DISCRIMINANT_RECORD_KEYS = new Set([
  "_tag",
  "type",
  "kind",
  "status",
  "code",
  "tag",
  "ok",
  "state",
]);

export interface RecordEmitterContext {
  pendingTryRecord: boolean;
  contextualRecord: boolean;
  markCallArguments?: boolean | undefined;
  forwardNullProperties?: ReadonlySet<number> | undefined;
  forwardOptionalProperties?: ReadonlySet<number> | undefined;
  withClearPendingTryRecord<T>(fn: () => T): T;
  requireMutative(): string;
  requireMutativeCastDraft(): string;
  isPrimitive(expr: Expression): boolean;
  emitExpression(expr: Expression): string;
  emitInTryContext(expr: Expression): string;
  emitIdentifier(identifier: Identifier | UpperIdentifier): string;
  freshName(base: string): string;
  addEffectImport(name: string): void;
  requireOptionalProperty(): void;
}

/** Emit a record literal, including nested dot-path updates via Mutative. */
export function emitRecordExpression(
  ctx: RecordEmitterContext,
  expr: RecordExpression,
): string {
  const isTryRecord = ctx.pendingTryRecord;
  return ctx.withClearPendingTryRecord(() => {
    const hasDotPaths = expr.entries.some((e) => e.kind === "DotPathEntry");
    if (hasDotPaths) {
      const create = ctx.requireMutative();
      // Apply consecutive nested updates to the record built so far. A
      // subsequent spread may replace any field, including an updated one.
      let base: string | undefined;
      let i = 0;
      while (i < expr.entries.length) {
        const start = i;
        while (
          i < expr.entries.length &&
          expr.entries[i]?.kind !== "DotPathEntry"
        )
          i++;
        if (i > start) {
          const entries = expr.entries.slice(start, i);
          const first = entries[0];
          if (
            base === undefined &&
            entries.length === 1 &&
            first?.kind === "SpreadEntry"
          )
            base = ctx.emitExpression(first.argument);
          else {
            const plain = emitRecordExpression(ctx, { ...expr, entries });
            base = base === undefined ? plain : `{ ...${base}, ...${plain} }`;
          }
        }
        const mutations: string[] = [];
        while (i < expr.entries.length) {
          const entry = expr.entries[i];
          if (!entry || entry.kind !== "DotPathEntry") break;
          const path = entry.path.map((p) => p.name).join(".");
          const valueCode = ctx.emitExpression(entry.value);
          const rhs = ctx.isPrimitive(entry.value)
            ? valueCode
            : `${ctx.requireMutativeCastDraft()}(${valueCode})`;
          mutations.push(`.${path} = ${rhs};`);
          i++;
        }
        if (mutations.length) {
          const draft = ctx.freshName("draft");
          const body = mutations.map((text) => `  ${draft}${text}`).join("\n");
          base = `${create}(${base ?? "{}"}, (${draft}) => {\n${body}\n})`;
        }
      }
      return base ?? "{}";
    }

    const entryTexts = expr.entries.map((e) => {
      if (e.kind === "SpreadEntry")
        return `...${ctx.emitExpression(e.argument)}`;
      if (e.kind === "FieldEntry" || e.kind === "ShorthandEntry") {
        const keyName = e.key.name;
        const valueExpr = e.kind === "FieldEntry" ? e.value : e.key;
        const valRaw =
          isTryRecord && keyName === "try"
            ? ctx.emitInTryContext(valueExpr)
            : ctx.emitExpression(valueExpr);
        let val = valRaw;
        if (ctx.forwardNullProperties?.has(valueExpr.span.start.offset)) {
          ctx.addEffectImport("Option");
          return `[${JSON.stringify(keyName)}]: Option.getOrNull(${val})`;
        }
        if (ctx.forwardOptionalProperties?.has(valueExpr.span.start.offset)) {
          ctx.requireOptionalProperty();
          return `...$funkscriptOptionalProperty(${JSON.stringify(keyName)}, ${val})`;
        }
        if (ctx.markCallArguments)
          val = `__funkscriptCallArgument(${valueExpr.span.start.offset}, ${val})`;
        if (
          (valueExpr.kind === "BooleanLiteral" ||
            ((valueExpr.kind === "StringLiteral" ||
              valueExpr.kind === "NumberLiteral") &&
              DISCRIMINANT_RECORD_KEYS.has(keyName))) &&
          !ctx.contextualRecord
        ) {
          val = `${val} as const`;
        }
        if (e.kind === "ShorthandEntry" && !ctx.markCallArguments) {
          return ctx.emitIdentifier(e.key);
        }
        // In object literals only a computed key creates an ordinary __proto__ field.
        if (keyName === "__proto__") return `["__proto__"]: ${val}`;
        const key = emitPropertyKey(keyName);
        return `${key === keyName ? ctx.emitIdentifier(e.key) : key}: ${val}`;
      }
      return "";
    });
    if (!entryTexts.some((entry) => entry.includes("\n"))) {
      return `{ ${entryTexts.join(", ")} }`;
    }
    const body = entryTexts
      .map((entry) => `  ${indentContinuation(entry, 2)}`)
      .join(",\n");
    return `{\n${body}\n}`;
  });
}
