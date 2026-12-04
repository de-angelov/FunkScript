import * as Effect from "effect/Effect";
import * as path from "node:path";
import { TraceMap } from "@jridgewell/trace-mapping";
import {
  DiagnosticCategory as TypeScriptDiagnosticCategory,
  type Diagnostic,
  type RawCompilerOptions,
} from "typescript71/sync";
import { compileString } from "../compiler.js";
import type { Program } from "../ast/types.js";
import { compileFailureDiagnostic } from "./compile-diagnostic.js";
import { createAstSafetyRule } from "./ast-safety-rules.js";
import { isEntryModule } from "./entry-rules.js";
import { checkCapturedMutInEffect } from "./effect-mutation-rule.js";
import { checkTypeScript7EffectRules } from "./typescript7-effect-rules.js";
import { checkTypeScript7ResourceScope } from "./typescript7-resource-rules.js";
import { checkModuleScopeRefs } from "./rules/module-scope-refs.js";
import { checkDuplicateServiceTags } from "./rules/service-tags.js";
import { checkControlFlowRules } from "./rules/control-flow.js";
import { checkUnreachableMatchArms } from "./rules/match-arms.js";
import { asRecord, isAstNode, type AstInspectNode } from "./ast-inspection.js";
import {
  isEffectOnlyFile,
  isPathPolicyEnabled,
  loadProjectConfig,
} from "./project-config.js";
import type { RuleDiagnostic } from "./rules/diagnostic.js";
import type {
  CheckOptions,
  DiagnosticCategory,
  DiagnosticLocation,
  TypeCheckDiagnostic,
} from "./check.js";
import type { Span } from "../ast/types.js";
import { mapGeneratedDiagnosticLocation } from "./diagnostics.js";
import {
  classifyDiagnostic,
  type DiagnosticRepairHint,
  type FunDiagnosticCode,
} from "./diagnostics-json.js";
import {
  enrichTypeScriptDiagnostic,
  recordContractDecoderDiagnostic,
} from "./diagnostic-enrichment.js";
import { resolveFunModule } from "./modules/resolution.js";
import {
  JSX_INTRINSICS_DECLARATION,
  TS_RESET_DECLARATION,
  TYPE_FEST_DECLARATION,
} from "./typescript-intrinsics.js";
import { TypeScript7Context } from "./typescript7-context.js";

/** Experimental output for comparing the native checker with the current backend. */
export interface TypeScript7Diagnostic {
  file: string;
  line: number;
  column: number;
  endLine?: number;
  endColumn?: number;
  code: number | string;
  message: string;
  category?: DiagnosticCategory;
  related?: DiagnosticLocation;
  /** Original source compiler failure, when no generated TypeScript was produced. */
  compilerDiagnostic?: TypeCheckDiagnostic;
  presentation: {
    code: number | string;
    diagnosticCode: string;
    message: string;
    explanation: string;
    suggestedAction?: string;
    funCode: FunDiagnosticCode;
    repairHints: DiagnosticRepairHint[];
  };
}

function presentDiagnostic(
  diagnostic: Omit<TypeScript7Diagnostic, "presentation" | "code"> & {
    code: number;
  },
  source: string,
  getErrorNames: () => ReadonlySet<string>,
  identifier: string,
  generated: string,
): TypeScript7Diagnostic["presentation"] {
  const contract = recordContractDecoderDiagnostic(
    diagnostic.code,
    identifier,
    generated,
  );
  const raw = contract?.message ?? diagnostic.message;
  const { code, message, explanation, suggestedAction } =
    enrichTypeScriptDiagnostic(
      diagnostic.code,
      contract?.code ?? diagnostic.code,
      raw,
      getErrorNames,
    );
  const diagnosticCode = typeof code === "number" ? `TS${code}` : `FS_${code}`;
  // Classify the raw message so detailed variant and service types remain available.
  const { funCode, repairHints } = classifyDiagnostic(
    { ...diagnostic, code, diagnosticCode },
    source,
  );
  return {
    code,
    diagnosticCode,
    message,
    explanation,
    ...(suggestedAction ? { suggestedAction } : {}),
    funCode,
    repairHints,
  };
}

function flattenMessage(diagnostic: Diagnostic): string {
  const lines: string[] = [];
  const visit = (item: Diagnostic, depth: number) => {
    lines.push(`${"  ".repeat(depth)}${item.text}`);
    for (const child of item.messageChain ?? []) visit(child, depth + 1);
  };
  visit(diagnostic, 0);
  return lines.join("\n");
}

function categoryOf(diagnostic: Diagnostic): DiagnosticCategory {
  switch (diagnostic.category as TypeScriptDiagnosticCategory) {
    case TypeScriptDiagnosticCategory.Warning:
      return "warning";
    case TypeScriptDiagnosticCategory.Suggestion:
      return "suggestion";
    case TypeScriptDiagnosticCategory.Message:
      return "message";
    default:
      return "error";
  }
}

/** Checks generated TypeScript and applies FunkScript-specific diagnostic rules. */
export async function checkTypeScript7(
  inputs: Readonly<Record<string, string>>,
  options?: Pick<
    CheckOptions,
    | "cwd"
    | "noTs"
    | "noTsPaths"
    | "noGlobalThis"
    | "noGlobalThisPaths"
    | "barePipelines"
    | "barePipelinesPaths"
    | "noDeepDestructure"
    | "noDeepDestructurePaths"
    | "maxDestructureDepth"
    | "effectOnly"
    | "allowHoles"
    | "allowHolesPaths"
    | "allowEarlyReturns"
    | "allowEarlyReturnsPaths"
    | "highlightCode"
  > & { compilerOptions?: RawCompilerOptions },
): Promise<TypeScript7Diagnostic[]> {
  const cwd = options?.cwd ? path.resolve(options.cwd) : process.cwd();
  const projectConfig = loadProjectConfig(cwd);
  const files = new Map<string, string>();
  const earlyDiagnostics: TypeScript7Diagnostic[] = [];
  const virtualSources = new Map(
    Object.entries(inputs).map(([file, source]) => [
      path.resolve(cwd, file),
      source,
    ]),
  );
  const sources = new Map<
    string,
    {
      file: string;
      source: string;
      typescript: string;
      map: TraceMap;
      ast: Program;
    }
  >();
  for (const [file, source] of Object.entries(inputs)) {
    const fullPath = path.resolve(cwd, file);
    const noTs =
      !!options?.noTs || isPathPolicyEnabled(options?.noTsPaths, cwd, fullPath);
    const noGlobalThis =
      !!options?.noGlobalThis ||
      isPathPolicyEnabled(options?.noGlobalThisPaths, cwd, fullPath);
    const barePipelines =
      !!options?.barePipelines ||
      isPathPolicyEnabled(options?.barePipelinesPaths, cwd, fullPath);
    const noDeepDestructure =
      !!options?.noDeepDestructure ||
      isPathPolicyEnabled(options?.noDeepDestructurePaths, cwd, fullPath);
    const allowHoles =
      !!options?.allowHoles ||
      isPathPolicyEnabled(options?.allowHolesPaths, cwd, fullPath);
    const allowEarlyReturns =
      !!options?.allowEarlyReturns ||
      isPathPolicyEnabled(options?.allowEarlyReturnsPaths, cwd, fullPath);
    const effectOnly = isEffectOnlyFile(
      { effectOnly: options?.effectOnly },
      cwd,
      fullPath,
    );
    let compiled;
    try {
      compiled = await Effect.runPromise(
        compileString(source, file, {
          sourcemap: true,
          preserveFunImports: true,
          sourcePath: fullPath,
          virtualSources,
          noTs,
          noGlobalThis,
          barePipelines,
          noDeepDestructure,
          maxDestructureDepth: options?.maxDestructureDepth,
          allowHoles,
          allowEarlyReturns,
          effectOnly,
          effectOnlyDirectories: options?.effectOnly,
          policyRoot: cwd,
        }),
      );
    } catch (error) {
      const diagnostic = compileFailureDiagnostic(
        error,
        file,
        source,
        options?.highlightCode,
      );
      const { funCode, repairHints } = classifyDiagnostic(diagnostic, source);
      earlyDiagnostics.push({
        file,
        line: diagnostic.line,
        column: diagnostic.column,
        code: diagnostic.code ?? "SYNTAX",
        message: diagnostic.message,
        category: diagnostic.category,
        compilerDiagnostic: diagnostic,
        presentation: {
          code: diagnostic.code ?? "SYNTAX",
          diagnosticCode: diagnostic.diagnosticCode ?? "FS_SYNTAX",
          message: diagnostic.message,
          explanation:
            diagnostic.explanation ??
            "The FunkScript source could not be parsed.",
          ...(diagnostic.suggestedAction
            ? { suggestedAction: diagnostic.suggestedAction }
            : {}),
          funCode,
          repairHints,
        },
      });
      continue;
    }
    if (!compiled.map) throw new Error(`Missing source map for ${file}`);
    const virtualPath = fullPath + (file.endsWith(".funx") ? ".tsx" : ".ts");
    files.set(virtualPath, compiled.typescript);
    sources.set(virtualPath, {
      file,
      source,
      typescript: compiled.typescript,
      map: new TraceMap(compiled.map.toString()),
      ast: compiled.ast,
    });
  }
  if (sources.size === 0) return earlyDiagnostics;

  files.set(
    path.join(cwd, "__funscript_ts_reset__.d.ts"),
    TS_RESET_DECLARATION,
  );
  files.set(
    path.join(cwd, "__funscript_type_fest__.d.ts"),
    TYPE_FEST_DECLARATION,
  );
  if (
    [...sources.keys()].some((file) => file.endsWith(".tsx")) &&
    ![...sources.values()].some((source) =>
      /namespace\s+JSX[\s\S]*?IntrinsicElements/.test(source.typescript),
    )
  ) {
    files.set(
      path.join(cwd, "__funscript_jsx_intrinsics__.d.ts"),
      JSX_INTRINSICS_DECLARATION,
    );
  }
  const context = new TypeScript7Context({
    cwd,
    compilerOptions: options?.compilerOptions,
  });
  try {
    const program = context.update(files);
    const checker = context.getChecker();
    const astDiagnostics: TypeScript7Diagnostic[] = [];
    const reportAstDiagnostic = (
      file: string,
      source: string,
      span: Span | undefined,
      code: string,
      message: string,
      category: DiagnosticCategory,
      explanation?: string,
      suggestedAction?: string,
      related?: DiagnosticLocation,
    ) => {
      if (!span) return;
      const location = {
        file,
        line: span.start.line,
        column: span.start.column,
        endLine: span.end.line,
        endColumn: span.end.column,
      };
      const diagnosticCode = `FS_${code}`;
      const { funCode, repairHints } = classifyDiagnostic(
        {
          ...location,
          code,
          diagnosticCode,
          message,
          category,
        },
        source,
      );
      astDiagnostics.push({
        ...location,
        code,
        message,
        category,
        ...(related ? { related } : {}),
        presentation: {
          code,
          diagnosticCode,
          message,
          explanation: explanation ?? message,
          ...(suggestedAction ? { suggestedAction } : {}),
          funCode,
          repairHints,
        },
      });
    };
    const sourceByName = new Map(
      [...sources.values()].map((item) => [item.file, item]),
    );
    checkDuplicateServiceTags(
      [...sources.values()].map((item) => ({
        funPath: item.file,
        ast: item.ast,
      })),
      (
        file,
        span,
        code,
        message,
        category,
        explanation,
        suggestedAction,
        related,
      ) => {
        const source = sourceByName.get(file);
        if (source)
          reportAstDiagnostic(
            file,
            source.source,
            span,
            code,
            message,
            category,
            explanation,
            suggestedAction,
            related,
          );
      },
    );
    const modules = [...sources.values()].map(({ file, ast }) => ({
      file,
      ast,
    }));
    for (const [virtualPath, source] of sources) {
      const reported = new Set<string>();
      const report: RuleDiagnostic = (
        span,
        code,
        message,
        category,
        explanation,
        suggestedAction,
      ) => {
        if (!span) return;
        const key = `${span.start.line}:${span.start.column}:${code}`;
        if (reported.has(key)) return;
        reported.add(key);
        reportAstDiagnostic(
          source.file,
          source.source,
          span,
          code,
          message,
          category,
          explanation,
          suggestedAction,
        );
      };
      checkModuleScopeRefs(source.ast, report);
      const checkAstSafety = createAstSafetyRule(
        source.ast,
        isEntryModule(source.file, source.ast, cwd, projectConfig),
        report,
      );
      const sourcePath = path.resolve(cwd, source.file);
      const controlFlowPolicy = {
        allowHoles:
          !!options?.allowHoles ||
          isPathPolicyEnabled(options?.allowHolesPaths, cwd, sourcePath),
        allowEarlyReturns:
          !!options?.allowEarlyReturns ||
          isPathPolicyEnabled(options?.allowEarlyReturnsPaths, cwd, sourcePath),
      };
      const generatedFile = program.getSourceFile(virtualPath);
      const visit = (
        node: AstInspectNode,
        parent: AstInspectNode | undefined = undefined,
        inMutBlock = false,
        inMatchArm = false,
      ): void => {
        if (
          node.kind === "TsEscapeDeclaration" ||
          node.kind === "TsEscapeExpression" ||
          node.kind === "JsExpression"
        )
          return;
        const currentInMatchArm =
          node.kind === "FunctionExpression" || node.kind === "ArrowFunction"
            ? false
            : inMatchArm;
        const currentInMut = inMutBlock || node.kind === "MutBlockExpression";
        checkControlFlowRules(
          node,
          currentInMatchArm,
          controlFlowPolicy,
          report,
        );
        checkUnreachableMatchArms(node, report);
        checkAstSafety(node, parent, currentInMut);
        if (generatedFile)
          checkTypeScript7ResourceScope(
            node,
            source.ast,
            source.file,
            cwd,
            modules,
            virtualSources,
            generatedFile,
            checker,
            report,
          );
        for (const [key, child] of Object.entries(asRecord(node))) {
          if (key === "span") continue;
          const nextInMatchArm =
            node.kind === "MatchArm" && key === "body"
              ? true
              : currentInMatchArm;
          if (Array.isArray(child)) {
            for (const item of child)
              if (isAstNode(item))
                visit(item, node, currentInMut, nextInMatchArm);
          } else if (isAstNode(child))
            visit(child, node, currentInMut, nextInMatchArm);
        }
      };
      visit(source.ast);
      checkCapturedMutInEffect(source.ast, report);
      if (generatedFile) {
        checkTypeScript7EffectRules(
          generatedFile,
          checker,
          source.ast,
          (node, code, message, explanation, suggestedAction) => {
            const start = node.getStart(generatedFile);
            const location = mapGeneratedDiagnosticLocation(
              {
                start,
                length: node.getWidth(generatedFile),
                position: generatedFile.getLineAndCharacterOfPosition(start),
                message,
              },
              source.file,
              source.source,
              source.map,
              source.typescript,
            );
            const diagnosticCode = `FS_${code}`;
            const { funCode, repairHints } = classifyDiagnostic(
              { ...location, code, diagnosticCode, message, category: "error" },
              source.source,
            );
            astDiagnostics.push({
              ...location,
              code,
              message,
              category: "error",
              presentation: {
                code,
                diagnosticCode,
                message,
                explanation: explanation ?? message,
                ...(suggestedAction ? { suggestedAction } : {}),
                funCode,
                repairHints,
              },
            });
          },
        );
      }
    }
    const generatedPaths = [...sources.keys()];
    return [
      ...earlyDiagnostics,
      ...[
        ...program.getSyntacticDiagnostics(generatedPaths),
        ...program.getSemanticDiagnostics(generatedPaths),
      ].flatMap((diagnostic) => {
        const source =
          diagnostic.fileName &&
          sources.get(path.normalize(diagnostic.fileName));
        if (!source || !diagnostic.startPosition) return [];
        const message = flattenMessage(diagnostic);
        const location = mapGeneratedDiagnosticLocation(
          {
            start: diagnostic.pos,
            length: diagnostic.end - diagnostic.pos,
            position: diagnostic.startPosition,
            message,
          },
          source.file,
          source.source,
          source.map,
          source.typescript,
        );
        const getErrorNames = () => {
          const errorNames = new Set(
            source.ast.body.flatMap((entry) => {
              const declaration =
                entry.kind === "ExportDeclaration" ? entry.declaration : entry;
              return declaration.kind === "ErrorDeclaration"
                ? [declaration.id.name]
                : [];
            }),
          );
          for (const entry of source.ast.body) {
            if (
              entry.kind !== "ImportDeclaration" ||
              entry.source.parts.some((part) => part.kind !== "StringRawPart")
            )
              continue;
            const specifier = entry.source.parts
              .map((part) => (part.kind === "StringRawPart" ? part.value : ""))
              .join("");
            const imported = resolveFunModule(
              path.resolve(cwd, source.file),
              specifier,
              (file) =>
                sources.has(file + (file.endsWith(".funx") ? ".tsx" : ".ts")),
              { directories: true },
            );
            const target = imported
              ? sources.get(
                  imported + (imported.endsWith(".funx") ? ".tsx" : ".ts"),
                )
              : undefined;
            for (const declaration of target?.ast.body ?? []) {
              if (
                declaration.kind === "ExportDeclaration" &&
                declaration.declaration.kind === "ErrorDeclaration"
              ) {
                const name = declaration.declaration.id.name;
                if (
                  entry.specifiers.some((spec) => spec.imported.name === name)
                )
                  errorNames.add(name);
              }
            }
          }
          return errorNames;
        };
        const rawDiagnostic = {
          ...location,
          code: diagnostic.code,
          message,
          category: categoryOf(diagnostic),
        };
        return [
          {
            ...rawDiagnostic,
            presentation: presentDiagnostic(
              rawDiagnostic,
              source.source,
              getErrorNames,
              source.typescript.slice(diagnostic.pos, diagnostic.end),
              source.typescript,
            ),
          },
        ];
      }),
      ...astDiagnostics,
    ];
  } finally {
    context.close();
  }
}
