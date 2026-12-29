import {
  CodeActionKind,
  type CodeAction,
  type CodeActionParams,
} from "vscode-languageserver/node";
import {
  convertPipelineStyle,
  type PipelineStyle,
  type PipelineStyleCompile,
} from "../tooling/pipeline-style.js";
import { fullDocumentRange, type TextDocument } from "./text-document.js";

/** A quick fix and a rewrite for the same style use the same conversion. */
export function pipelineStyleActions(
  doc: TextDocument,
  filename: string,
  params: CodeActionParams,
  style: PipelineStyle,
  compile: PipelineStyleCompile,
): CodeAction[] {
  const range = {
    start: doc.offsetAt(params.range.start),
    end: doc.offsetAt(params.range.end),
  };
  const result = convertPipelineStyle(doc.getText(), filename, style, {
    range,
    compile,
  });
  if (!result.changed) return [];
  const edit = {
    edit: {
      changes: {
        [doc.uri]: [{ range: fullDocumentRange(doc), newText: result.text }],
      },
    },
    ...(result.skippedStages.length
      ? { data: { skippedStages: result.skippedStages } }
      : {}),
  };
  const actions: CodeAction[] = [];
  if (style === "bare") {
    const diagnostic = params.context?.diagnostics?.find((d) => {
      const message = d.message;
      return (typeof message === "string" ? message : message?.value)?.includes(
        "Redundant pipeline prefix",
      );
    });
    if (diagnostic)
      actions.push({
        ...edit,
        title: "Remove redundant pipeline prefix",
        kind: CodeActionKind.QuickFix,
        diagnostics: [diagnostic],
        isPreferred: true,
      });
  }
  actions.push({
    ...edit,
    title:
      style === "bare" ? "Use bare pipeline stages" : "Qualify pipeline stages",
    kind: CodeActionKind.RefactorRewrite,
  });
  return actions;
}
