import * as path from "node:path";
import * as ts from "typescript71/ast";
import { MarkupKind, type SignatureHelp } from "vscode-languageserver/node";
import {
  editorProbeFiles,
  inspectEditorTypeScript,
} from "./typescript7-probe.js";

/** Experimental native-TypeScript signature lookup over generated virtual files. */
export function signatureHelpTypeScript7(
  filename: string,
  text: string,
  marker: string,
  activeParameter: number,
  auxiliary: ReadonlyMap<string, string>,
): SignatureHelp | null {
  const file = path.resolve(filename);
  const files = editorProbeFiles(file, text, new Map(auxiliary));
  const jsx = [...files.keys()].some((name) => name.endsWith(".tsx"));
  return (
    inspectEditorTypeScript(
      file,
      files,
      { jsx, reuseNativeProcess: true },
      (sourceFile, checker, api) => {
        let call: ts.CallExpression | undefined;
        const visit = (node: ts.Node): void => {
          if (
            ts.isIdentifier(node) &&
            node.text === marker &&
            ts.isCallExpression(node.parent) &&
            node.parent.arguments.includes(node)
          )
            call = node.parent;
          else node.forEachChild(visit);
        };
        visit(sourceFile);
        if (!call) return null;
        const signatures = checker
          .getTypeAtLocation(call.expression)
          .getCallSignatures();
        if (!signatures.length) return null;
        const resolved = checker.getResolvedSignature(call);
        const selected = Math.max(
          0,
          signatures.findIndex(
            (signature) =>
              signature.id === resolved.id ||
              (signature.declaration &&
                resolved.declaration &&
                signature.declaration.path === resolved.declaration.path &&
                signature.declaration.index === resolved.declaration.index),
          ),
        );
        const symbol = checker.getSymbolAtLocation(call.expression);
        const docs = symbol?.getDocumentationComment(checker) ?? "";
        return {
          signatures: signatures.map((signature) => {
            const declaration = checker.signatureToSignatureDeclaration(
              signature,
              ts.SyntaxKind.CallSignature,
              call,
            );
            const originalDeclaration = signature.declaration?.resolve();
            const declarationDocs = originalDeclaration
              ? ts
                  .getJSDocCommentsAndTags(originalDeclaration)
                  .filter(ts.isJSDoc)
                  .map((comment) =>
                    comment
                      .getText()
                      .replace(/^\/\*\*\s?/, "")
                      .replace(/\*\/$/, "")
                      .split("\n")
                      .map((line) => line.replace(/^\s*\* ?/, ""))
                      .filter((line) => !/^\s*@/.test(line))
                      .join("\n")
                      .trim(),
                  )
                  .filter(Boolean)
                  .join("\n\n")
              : "";
            return {
              label: declaration
                ? api.printer.printNode(declaration).replace(/;\s*$/, "")
                : "",
              documentation: {
                kind: MarkupKind.Markdown,
                value: declarationDocs || (signatures.length === 1 ? docs : ""),
              },
              parameters: signature.getParameters().map((parameter) => ({
                label: parameter.name,
                documentation: {
                  kind: MarkupKind.Markdown,
                  value: parameter.getDocumentationComment(checker),
                },
              })),
            };
          }),
          activeSignature: selected,
          activeParameter,
        };
      },
    ) ?? null
  );
}
