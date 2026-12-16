import * as Effect from "effect/Effect";
import type { PipelineExpression } from "../ast/types.js";
import { compileString } from "../compiler.js";
import { TypeScriptCompilationContext } from "../compiler/typescript-context.js";
import {
  PIPELINE_COMPANION_CATALOG,
  pipelineCompanionCandidates,
} from "../compiler/pipelines/catalog.js";
import { Lexer } from "../lexer/lexer.js";
import { BANNED_KEYWORDS, KEYWORDS } from "../lexer/tokens.js";
import { Parser } from "../parser/parser.js";

export type PipelineStyle = "bare" | "qualified";
type Edit = {
  start: number;
  end: number;
  text: string;
  module: string;
  method: string;
};

const DEFERRED_CONSTRUCTORS = new Set([
  "sync",
  "try",
  "suspend",
  "promise",
  "tryPromise",
  "failSync",
]);

function isDeferredConstructor(node: PipelineExpression): boolean {
  const stage = node.right;
  return (
    node.deferred === true &&
    stage.kind === "MemberExpression" &&
    stage.object.kind === "UpperIdentifier" &&
    stage.object.name === "Effect" &&
    DEFERRED_CONSTRUCTORS.has(stage.property.name)
  );
}

function isPipelineExpression(node: unknown): node is PipelineExpression {
  return (
    typeof node === "object" &&
    node !== null &&
    "kind" in node &&
    node.kind === "PipelineExpression"
  );
}

/** Convert only pipeline stages whose generated TypeScript is unchanged. */
export function convertPipelineStyle(
  source: string,
  filename: string,
  style: PipelineStyle,
  range?: { start: number; end: number },
  compilationContext?: TypeScriptCompilationContext,
): { text: string; changed: number; skipped: number } {
  if (!source.includes("|>")) return { text: source, changed: 0, skipped: 0 };
  // Most editor requests target a single stage. Avoid type checking the
  // document for the opposite style, or for a selection without a stage.
  const parsed = new Parser(
    new Lexer(source, filename).tokenize(),
    filename,
    source,
  ).parse();
  let hasCandidate = false;
  const scan = (node: unknown): void => {
    if (!node || typeof node !== "object" || hasCandidate) return;
    if (isPipelineExpression(node)) {
      const stage = node.right;
      const target = stage.kind === "CallExpression" ? stage.callee : stage;
      const start = target.span.start.offset;
      const end = stage.span.end.offset;
      const selected =
        !range ||
        (range.start === range.end
          ? start <= range.start && range.start <= end
          : start < range.end && end > range.start);
      if (
        selected &&
        (style === "qualified"
          ? target.kind === "Identifier"
          : isDeferredConstructor(node) ||
            (target.kind === "MemberExpression" &&
              target.object.kind === "UpperIdentifier" &&
              PIPELINE_COMPANION_CATALOG[
                target.object.name as keyof typeof PIPELINE_COMPANION_CATALOG
              ]?.includes(target.property.name)))
      ) {
        hasCandidate = true;
        return;
      }
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === "span") continue;
      if (Array.isArray(value)) value.forEach(scan);
      else if (value && typeof value === "object") scan(value);
    }
  };
  scan(parsed);
  if (!hasCandidate) return { text: source, changed: 0, skipped: 0 };
  const context =
    compilationContext ?? new TypeScriptCompilationContext(filename);
  const compiled = Effect.runSync(
    compileString(source, filename, {
      context,
      sourcePath: filename,
      sourcemap: false,
      pipelineAnalysisOnly: true,
    }),
  );
  const resolutions =
    style === "bare"
      ? compiled.barePipelineStageResolutions
      : compiled.pipelineStageResolutions;
  const edits: Edit[] = [];
  let candidateCount = 0;
  const visit = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    if (isPipelineExpression(node)) {
      const stage = node.right;
      const target = stage.kind === "CallExpression" ? stage.callee : stage;
      const start = target.span.start.offset;
      const stageEnd = stage.span.end.offset;
      const selected =
        !range ||
        (range.start === range.end
          ? start <= range.start && range.start <= stageEnd
          : start < range.end && stageEnd > range.start);
      if (
        selected &&
        style === "bare" &&
        target.kind === "MemberExpression" &&
        target.object.kind === "UpperIdentifier"
      ) {
        const module = target.object
          .name as keyof typeof PIPELINE_COMPANION_CATALOG;
        const method = target.property.name;
        if (isDeferredConstructor(node)) {
          candidateCount++;
          edits.push({
            start,
            end: target.property.span.start.offset,
            text: "",
            module,
            method,
          });
        }
        if (
          PIPELINE_COMPANION_CATALOG[module]?.includes(method) &&
          !(method in KEYWORDS) &&
          !(method in BANNED_KEYWORDS)
        ) {
          candidateCount++;
          edits.push({
            start,
            end: target.property.span.start.offset,
            text: "",
            module,
            method,
          });
        }
      } else if (
        selected &&
        style === "qualified" &&
        target.kind === "Identifier"
      ) {
        const deferredEffectConstructor =
          node.deferred === true && DEFERRED_CONSTRUCTORS.has(target.name);
        const possibleModules = deferredEffectConstructor
          ? ["Effect"]
          : pipelineCompanionCandidates(target.name);
        if (possibleModules.length > 0) candidateCount++;
        const resolution = resolutions.get(stage.span.start.offset);
        if (
          resolution &&
          resolution.method === target.name &&
          PIPELINE_COMPANION_CATALOG[
            resolution.module as keyof typeof PIPELINE_COMPANION_CATALOG
          ]?.includes(target.name)
        ) {
          edits.push({
            start,
            end: start,
            text: `${resolution.module}.`,
            module: resolution.module,
            method: target.name,
          });
        }
      }
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === "span") continue;
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === "object") visit(value);
    }
  };
  visit(parsed);
  // Type analysis can miss a companion when imported FunkScript types are
  // incomplete. Use its resolutions to discover candidates, then compare the
  // complete generated TypeScript before accepting any rewrite. This applies
  // equally to ordinary and deferred (|>>) pipeline stages.
  const emit = (text: string): string => {
    const emitContext = new TypeScriptCompilationContext(filename);
    emitContext.setAuxiliarySources(context.getAuxiliarySources());
    return Effect.runSync(
      compileString(text, filename, {
        context: emitContext,
        sourcePath: filename,
        sourcemap: false,
      }),
    ).typescript;
  };
  const applyEdits = (input: string, candidates: readonly Edit[]) =>
    [...candidates]
      .sort((a, b) => b.start - a.start)
      .reduce(
        (text, edit) =>
          text.slice(0, edit.start) + edit.text + text.slice(edit.end),
        input,
      );
  const safeEdits: Edit[] = [];
  if (edits.length > 0) {
    try {
      const originalOutput = emit(source);
      if (emit(applyEdits(source, edits)) === originalOutput) {
        safeEdits.push(...edits);
      } else {
        for (const edit of edits) {
          try {
            if (emit(applyEdits(source, [edit])) === originalOutput)
              safeEdits.push(edit);
          } catch {
            // A candidate that does not compile with the same meaning is skipped.
          }
        }
      }
    } catch {
      // If the original cannot be emitted, safety cannot be established.
    }
  }
  let result = source;
  for (const edit of [...safeEdits].sort((a, b) => b.start - a.start)) {
    result = result.slice(0, edit.start) + edit.text + result.slice(edit.end);
  }
  return {
    text: result,
    changed: safeEdits.length,
    skipped: candidateCount - safeEdits.length,
  };
}
