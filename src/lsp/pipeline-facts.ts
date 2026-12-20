import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Program } from "../ast/types.js";
import { collectProbeImportSources } from "../compiler/modules/probe-sources.js";
import { resolveFunModule } from "../compiler/modules/resolution.js";
import { inferPipelineCompanions } from "../compiler/pipelines/companions.js";
import type { TypeScriptCompilationContext } from "../compiler/typescript-context.js";
import type { ParsedDocumentCache } from "./parsed-documents.js";

/** Reuse inference only when the probe's source dependencies can be tracked. */
export function inferLspPipelineFacts(
  uri: string,
  filename: string,
  source: string,
  ast: Program,
  context: TypeScriptCompilationContext,
  cache: ParsedDocumentCache | undefined,
  openSources?: ReadonlyMap<string, string>,
) {
  const root = resolve(filename);
  const hasImports = ast.body.some(
    (declaration) =>
      declaration.kind === "ImportDeclaration" ||
      declaration.kind === "ExportFromDeclaration",
  );
  const imports = hasImports
    ? collectProbeImportSources(root, source, openSources, ast)
    : undefined;
  const virtualSources = imports?.virtualSources ?? new Map([[root, source]]);
  if (imports) context.setAuxiliarySources(imports.auxiliary);
  const infer = () => inferPipelineCompanions(ast, context);

  // The graph tracks FunkScript modules. Probes involving other modules or
  // raw declarations still run fresh, since their inputs may change on disk.
  const canCache =
    cache &&
    [...virtualSources].every(([file, text]) => {
      const program =
        file === root
          ? ast
          : cache.get({ uri: pathToFileURL(file).href, text }).ast;
      return program?.body.every((declaration) => {
        if (declaration.kind === "TsEscapeDeclaration") return false;
        if (
          declaration.kind !== "ImportDeclaration" &&
          declaration.kind !== "ExportFromDeclaration"
        )
          return true;
        const parts = declaration.source.parts;
        if (parts.length !== 1 || parts[0].kind !== "StringRawPart")
          return false;
        const specifier = parts[0].value;
        return (
          specifier === "effect" ||
          specifier.startsWith("effect/") ||
          resolveFunModule(
            file,
            specifier,
            (candidate) => virtualSources.has(candidate),
            { directories: true },
          ) !== undefined
        );
      });
    });
  return canCache ? cache.pipelineFacts(uri, virtualSources, infer) : infer();
}
