import type { Program, ServiceDeclaration, Span } from "../../ast/types.js";
import type { DiagnosticCategory, DiagnosticLocation } from "../check.js";

export interface ServiceCheckModule {
  funPath: string;
  ast?: Program;
}

export type ServiceDiagnosticReporter = (
  file: string,
  span: Span,
  code: string,
  message: string,
  category: DiagnosticCategory,
  explanation: string,
  suggestedAction: string,
  related?: DiagnosticLocation,
) => void;

function resolveServiceTag(decl: ServiceDeclaration): string {
  if (decl.customTag) {
    if (decl.customTag.parts.every((p) => p.kind === "StringRawPart")) {
      return decl.customTag.parts.map((p) => p.value).join("");
    }
    return decl.customTag.raw;
  }
  return `app/${decl.id.name}`;
}

/** Detect duplicate service declarations or colliding service tag strings within and across modules. */
export function checkDuplicateServiceTags(
  modules: readonly ServiceCheckModule[],
  report: ServiceDiagnosticReporter,
): void {
  const seenTags = new Map<
    string,
    { file: string; name: string; span: Span }
  >();

  for (const mod of modules) {
    if (!mod.ast?.body) continue;
    const seenModuleNames = new Map<string, Span>();

    for (const stmt of mod.ast.body) {
      const decl = stmt.kind === "ExportDeclaration" ? stmt.declaration : stmt;
      if (!decl || decl.kind !== "ServiceDeclaration") continue;

      const serviceName = decl.id.name;
      const tag = resolveServiceTag(decl);
      const tagSpan = decl.customTag?.span ?? decl.id.span ?? decl.span;
      const nameSpan = decl.id.span ?? decl.span;

      const existingTag = seenTags.get(tag);
      if (existingTag) {
        const sameFile = existingTag.file === mod.funPath;
        const locationDesc = sameFile
          ? `'${existingTag.name}' on line ${existingTag.span.start.line}`
          : `'${existingTag.name}' in ${existingTag.file}:${existingTag.span.start.line}`;
        report(
          mod.funPath,
          tagSpan,
          "DUPLICATE_SERVICE_TAG",
          `Duplicate service tag '${tag}' for service '${serviceName}' (already declared by ${locationDesc}).`,
          "error",
          "Effect Context services are keyed at runtime by their identifier tag string. Duplicate tags cause services to collide during Context and Layer resolution.",
          `Rename one of the services or give '${serviceName}' a unique custom tag string (e.g. 'service ${serviceName} "app/unique-${serviceName}" = { ... }').`,
          {
            file: existingTag.file,
            line: existingTag.span.start.line,
            column: existingTag.span.start.column,
            endLine: existingTag.span.end.line,
            endColumn: existingTag.span.end.column,
          },
        );
      } else {
        const existingName = seenModuleNames.get(serviceName);
        if (existingName) {
          report(
            mod.funPath,
            nameSpan,
            "DUPLICATE_SERVICE_TAG",
            `Duplicate service declaration '${serviceName}' in this module (already declared on line ${existingName.start.line}).`,
            "error",
            "Declaring two services with the same identifier in one module creates a duplicate binding.",
            `Rename one of the '${serviceName}' service declarations.`,
            {
              file: mod.funPath,
              line: existingName.start.line,
              column: existingName.start.column,
              endLine: existingName.end.line,
              endColumn: existingName.end.column,
            },
          );
        }
      }

      if (!existingTag) {
        seenTags.set(tag, {
          file: mod.funPath,
          name: serviceName,
          span: tagSpan,
        });
      }
      if (!seenModuleNames.has(serviceName)) {
        seenModuleNames.set(serviceName, nameSpan);
      }
    }
  }
}
