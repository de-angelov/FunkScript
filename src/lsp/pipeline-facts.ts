import { collectImportedSchemaFacts } from "../compiler/schemas/analysis.js";
import { resolveSchemaUnions } from "../compiler/schemas/runtime-unions.js";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Program } from "../ast/types.js";
import { walkAst } from "../ast/walk.js";
import { collectProbeImportSources } from "../compiler/modules/probe-sources.js";
import { resolveFunModule } from "../compiler/modules/resolution.js";
import { inferPipelineCompanions } from "../compiler/pipelines/companions.js";
import { TypeScriptCompilationContext } from "../compiler/typescript-context.js";
import type { ParsedDocumentCache } from "./parsed-documents.js";

/** Reuse inference only when the probe's source dependencies can be tracked. */
export function inferLspPipelineFacts(
  uri: string,
  filename: string,
  source: string,
  ast: Program,
  context: TypeScriptCompilationContext | undefined,
  cache: ParsedDocumentCache | undefined,
  openSources?: ReadonlyMap<string, string>,
  prepared = lspTypeSources(filename, source, ast, cache, openSources),
) {
  const { imports, virtualSources, canCache } = prepared;
  if (context && imports) context.setAuxiliarySources(imports.auxiliary);
  const infer = () => {
    const active = context ?? new TypeScriptCompilationContext(filename);
    if (!context && imports) active.setAuxiliarySources(imports.auxiliary);
    if (!imports) return inferPipelineCompanions(ast, active);
    const facts = collectImportedSchemaFacts(
      ast,
      filename,
      active,
      virtualSources,
    );
    const resolved = resolveSchemaUnions(ast, facts.importedSchemaKinds);
    return inferPipelineCompanions(resolved.program, active, facts);
  };
  return cache && canCache
    ? cache.pipelineFacts(uri, virtualSources, infer)
    : infer();
}

export function lspTypeSources(
  filename: string,
  source: string,
  ast: Program,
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

  // The graph tracks FunkScript modules. Probes involving other modules or
  // raw declarations still run fresh, since their inputs may change on disk.
  const canCache =
    cache &&
    [...virtualSources].every(([file, text]) => {
      const program =
        file === root
          ? ast
          : cache.get({ uri: pathToFileURL(file).href, text }).ast;
      if (!program) return false;
      let hasExternalCode = false;
      walkAst(program, (node) => {
        if (
          node.kind === "TsEscapeDeclaration" ||
          node.kind === "TsEscapeExpression" ||
          node.kind === "AsDeclaration"
        )
          hasExternalCode = true;
        if (hasExternalCode) return false;
      });
      return (
        !hasExternalCode &&
        program.body.every((declaration) => {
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
        })
      );
    });
  return { imports, virtualSources, canCache };
}
