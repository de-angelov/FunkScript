import { checkAuthoringRules } from "./rules/authoring.js";
import { checkAuthoringTypes } from "./rules/authoring-types.js";
import { createAuthoringReport } from "./rules/authoring-report.js";
import {
  resolveRuleSettings,
  RULE_NAMES,
  isComparisonRule,
} from "./rule-settings.js";
import * as path from "node:path";
import {
  API,
  DiagnosticCategory as TypeScriptDiagnosticCategory,
  type Diagnostic,
} from "typescript71/sync";
import { prepareCheckSources } from "./check-sources.js";
import {
  buildWholeCheckVerifiers,
  computeCheckCacheKey,
  isPersistentCheckCacheEnabled,
  readWholeCheckCache,
  writeWholeCheckCache,
} from "./check-cache.js";
import { createAstSafetyRule } from "./ast-safety-rules.js";
import { isEntryModule } from "./entry-rules.js";
import { checkCapturedMutInEffect } from "./effect-mutation-rule.js";
import {
  checkTypeScript7EffectRules,
  createEffectRulesTypeCache,
} from "./typescript7-effect-rules.js";
import { typeScript7MutationReceivers } from "./typescript7-mutation-receivers.js";
import { checkTypeScript7ResourceScope } from "./typescript7-resource-rules.js";
import { checkModuleScopeRefs } from "./rules/module-scope-refs.js";
import { checkGenericServiceCalls } from "./rules/generic-service-calls.js";
import { checkGenericErrorConstraints } from "./rules/generic-error-constraints.js";
import { createModuleIndex } from "./rules/module-exports.js";
import { checkIdentifierScripts } from "./rules/identifier-scripts.js";
import { checkDuplicateServiceTags } from "./rules/service-tags.js";
import {
  checkControlFlowRules,
  checkMatchDepth,
} from "./rules/control-flow.js";
import { checkUnreachableMatchArms } from "./rules/match-arms.js";
import {
  asRecord,
  isAstNode,
  type AstInspectNode,
} from "./ast-inspection-dynamic.js";
import {
  DEFAULT_MAX_MATCH_DEPTH,
  loadProjectConfig,
} from "./project-config.js";
import { fileCompileOptions } from "./project-policy.js";
import type { RuleDiagnostic } from "./rules/diagnostic.js";
import type {
  CheckOptions,
  DiagnosticCategory,
  DiagnosticLocation,
  TypeCheckDiagnostic,
} from "./check.js";
import type { ASTNode, Span } from "../ast/types.js";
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
import { resolveVirtualFunModule } from "./modules/resolution.js";
import {
  setBaseProbeIntrinsics,
  syncJsxProbeIntrinsic,
} from "./typescript-intrinsics.js";
import { TypeScript7Context } from "./typescript7-context.js";

// Non-editor cached checks share a process and open fresh projects.
let incrementalCheckApi: API | undefined;

/** Source-mapped diagnostic and its FunkScript presentation. */
export interface TypeScript7Diagnostic {
  file: string;
  line: number;
  column: number;
  endLine?: number | undefined;
  endColumn?: number | undefined;
  code: number | string;
  message: string;
  category?: DiagnosticCategory | undefined;
  related?: DiagnosticLocation | undefined;
  /** Original source compiler failure, when no generated TypeScript was produced. */
  compilerDiagnostic?: TypeCheckDiagnostic | undefined;
  presentation: {
    code: number | string;
    diagnosticCode: string;
    message: string;
    explanation: string;
    suggestedAction?: string | undefined;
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
  options?: CheckOptions,
): Promise<TypeScript7Diagnostic[]> {
  const cwd = options?.cwd ? path.resolve(options.cwd) : process.cwd();
  const session = options?.typeScriptSession;
  const reportTiming = session ? options?.onTypeScriptTiming : undefined;
  const sourceTiming = reportTiming
    ? {
        dependencyMs: 0,
        compileMs: 0,
        compiledFiles: 0,
        reusedCompilations: 0,
        schemaFactsMs: 0,
        pipelineInferenceMs: 0,
        optionalArgumentsMs: 0,
      }
    : undefined;
  const preparationStart = sourceTiming ? performance.now() : 0;
  const projectConfig = loadProjectConfig(cwd);
  const ruleSettings = {
    ...projectConfig.ruleSettings,
    ...options?.ruleSettings,
  };
  const settings = resolveRuleSettings(ruleSettings);
  const enabled = RULE_NAMES.some(
    (name) => !isComparisonRule(name) && settings[name].severity !== "off",
  );
  const maxMatchDepth =
    options?.maxMatchDepth ??
    projectConfig.maxMatchDepth ??
    DEFAULT_MAX_MATCH_DEPTH;

  const useWholeCheckCache =
    !session &&
    !reportTiming &&
    !options?.cache &&
    isPersistentCheckCacheEnabled();
  const wholeCheckCacheKey = useWholeCheckCache
    ? (() => {
        const {
          cache: _cache,
          typeScriptSession: _session,
          onTypeScriptTiming: _timing,
          ...serializableOptions
        } = options ?? {};
        return computeCheckCacheKey({
          cwd,
          inputs,
          optionsSignature: {
            projectConfig,
            ruleSettings,
            maxMatchDepth,
            banShadowing:
              options?.banShadowing ?? projectConfig.banShadowing ?? true,
            serializableOptions,
          },
        });
      })()
    : undefined;
  if (wholeCheckCacheKey) {
    const cachedDiagnostics = readWholeCheckCache(wholeCheckCacheKey);
    if (cachedDiagnostics) return cachedDiagnostics;
  }

  const prepared = await prepareCheckSources(
    inputs,
    cwd,
    {
      ...options,
      banShadowing: options?.banShadowing ?? projectConfig.banShadowing ?? true,
    },
    sourceTiming,
  );
  const virtualSources = prepared.virtualSources;
  const earlyDiagnostics = prepared.diagnostics.map(
    (diagnostic): TypeScript7Diagnostic => {
      const source = inputs[diagnostic.file] ?? "";
      const { funCode, repairHints } = classifyDiagnostic(diagnostic, source);
      return {
        file: diagnostic.file,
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
      };
    },
  );
  const sources = prepared.sources;
  const files = new Map(
    [...sources].map(([file, source]) => [file, source.tsCode]),
  );
  if (sources.size === 0) {
    session?.close();
    return earlyDiagnostics;
  }

  setBaseProbeIntrinsics(files, cwd);
  syncJsxProbeIntrinsic(
    files,
    [...sources.keys()].some((file) => file.endsWith(".tsx")) &&
      ![...sources.values()].some((source) =>
        /namespace\s+JSX[\s\S]*?IntrinsicElements/.test(source.tsCode),
      ),
    cwd,
  );
  const exactKeys = [...sources.values()].some(({ ast }) =>
    ast.body.some((item) => {
      const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
      return (
        decl.kind === "SchemaDeclaration" &&
        decl.body.kind === "RecordSchema" &&
        decl.body.fields.some((field) => field.optional)
      );
    }),
  );
  const compilerOptions = exactKeys
    ? { exactOptionalPropertyTypes: true, ...options?.compilerOptions }
    : options?.compilerOptions;
  const checkStart = sourceTiming ? performance.now() : 0;
  const project = session?.prepare(files, compilerOptions);
  const context =
    project?.context ??
    new TypeScript7Context({
      cwd,
      compilerOptions,
      api: options?.cache ? (incrementalCheckApi ??= new API()) : undefined,
    });
  let snapshotMs = 0;
  let completed = false;
  try {
    const snapshotStart = reportTiming ? performance.now() : 0;
    const program = context.update(files);
    if (reportTiming) snapshotMs = performance.now() - snapshotStart;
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
      [...sources.values()].map((item) => [item.funPath, item]),
    );
    checkDuplicateServiceTags(
      [...sources.values()].map((item) => ({
        funPath: item.funPath,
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
            source.funSource,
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
    const modules = [...sources.values()].map(({ funPath, ast }) => ({
      file: funPath,
      ast,
    }));
    // One module index, programs map, and checker type cache serve every rule in this check run.
    const ruleModuleIndex = createModuleIndex(modules);
    const effectRulesTypeCache = createEffectRulesTypeCache(checker);
    const resourcePrograms = new Map<string, (typeof modules)[number]["ast"]>();
    for (const entry of modules) {
      if (entry.ast)
        resourcePrograms.set(path.resolve(cwd, entry.file), entry.ast);
    }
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
          source.funPath,
          source.funSource,
          span,
          code,
          message,
          category,
          explanation,
          suggestedAction,
        );
      };
      const authorReport = createAuthoringReport(settings, report);
      if (enabled)
        checkAuthoringRules(
          source.ast,
          settings,
          authorReport,
          source.checkedDecoderSkips,
        );
      checkModuleScopeRefs(source.ast, report);
      checkGenericServiceCalls(
        source.ast,
        report,
        modules,
        source.funPath,
        ruleModuleIndex,
      );
      checkGenericErrorConstraints(
        source.ast,
        report,
        modules,
        source.funPath,
        ruleModuleIndex,
      );
      checkIdentifierScripts(source.ast, report);
      const generatedFile = program.getSourceFile(virtualPath);
      const checkAstSafety = createAstSafetyRule(
        source.ast,
        isEntryModule(source.funPath, source.ast, cwd, projectConfig),
        (span, code, message, ...rest) => {
          if (
            span &&
            code === "UNTYPED_ERROR" &&
            (ruleSettings.strict ||
              ruleSettings.requireTypedErrors !== undefined)
          ) {
            authorReport("requireTypedErrors", span, message);
          } else report(span, code, message, ...rest);
        },
        typeScript7MutationReceivers(
          generatedFile,
          checker,
          source.funPath,
          source.funSource,
          source.traceMap,
        ),
        ruleModuleIndex,
        source.funPath,
      );
      const sourcePath = path.resolve(cwd, source.funPath);
      const controlFlowPolicy = fileCompileOptions(
        options ?? {},
        cwd,
        sourcePath,
      );
      checkMatchDepth(source.ast, maxMatchDepth, report);
      const visit = (
        node: AstInspectNode,
        parent: AstInspectNode | undefined = undefined,
        inMutBlock = false,
      ): void => {
        if (
          node.kind === "TsEscapeDeclaration" ||
          node.kind === "TsEscapeExpression" ||
          node.kind === "JsExpression"
        )
          return;
        const currentInMut = inMutBlock || node.kind === "MutBlockExpression";
        checkControlFlowRules(
          node as unknown as ASTNode,
          controlFlowPolicy,
          report,
        );
        checkUnreachableMatchArms(node as unknown as ASTNode, report);
        if (enabled)
          checkAuthoringTypes(node as unknown as ASTNode, authorReport);
        checkAstSafety(node, parent, currentInMut);
        if (generatedFile)
          checkTypeScript7ResourceScope(
            node as unknown as ASTNode,
            source.ast,
            source.funPath,
            cwd,
            modules,
            virtualSources,
            generatedFile,
            checker,
            report,
            resourcePrograms,
          );
        for (const [key, child] of Object.entries(asRecord(node))) {
          if (key === "span") continue;
          if (Array.isArray(child)) {
            for (const item of child)
              if (isAstNode(item)) visit(item, node, currentInMut);
          } else if (isAstNode(child)) visit(child, node, currentInMut);
        }
      };
      visit(source.ast);
      checkCapturedMutInEffect(source.ast, report);
      if (generatedFile) {
        checkTypeScript7EffectRules(
          generatedFile,
          checker,
          source.ast,
          (
            node,
            code,
            message,
            explanation,
            suggestedAction,
            category = "error",
          ) => {
            const start = node.getStart(generatedFile);
            const location = mapGeneratedDiagnosticLocation(
              {
                start,
                length: node.getWidth(generatedFile),
                position: generatedFile.getLineAndCharacterOfPosition(start),
                message,
              },
              source.funPath,
              source.funSource,
              source.traceMap,
              source.tsCode,
            );
            const diagnosticCode = `FS_${code}`;
            const { funCode, repairHints } = classifyDiagnostic(
              { ...location, code, diagnosticCode, message, category },
              source.funSource,
            );
            astDiagnostics.push({
              ...location,
              code,
              message,
              category,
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
          settings.noBrandWidening.severity,
          effectRulesTypeCache,
        );
      }
    }
    const generatedPaths = [...sources.keys()];
    const emitDeclarations =
      options?.compilerOptions?.declaration ||
      options?.compilerOptions?.composite;
    const diagnostics = [
      ...earlyDiagnostics,
      ...[
        ...program.getSyntacticDiagnostics(generatedPaths),
        ...program.getSemanticDiagnostics(generatedPaths),
        ...(emitDeclarations
          ? program.getDeclarationDiagnostics(generatedPaths)
          : []),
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
          source.funPath,
          source.funSource,
          source.traceMap,
          source.tsCode,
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
            const imported = resolveVirtualFunModule(
              path.resolve(cwd, source.funPath),
              specifier,
              (file) => sources.has(file),
            );
            const target = imported ? sources.get(imported) : undefined;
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
              source.funSource,
              getErrorNames,
              source.tsCode.slice(diagnostic.pos, diagnostic.end),
              source.tsCode,
            ),
          },
        ];
      }),
      ...astDiagnostics,
    ];
    if (wholeCheckCacheKey) {
      const virtualFilePaths = new Set<string>(
        [...files.keys()].map((file) => path.resolve(cwd, file)),
      );
      const verifiers = buildWholeCheckVerifiers(
        cwd,
        virtualFilePaths,
        program.getSourceFileNames(),
        Object.keys(inputs),
      );
      writeWholeCheckCache(wholeCheckCacheKey, verifiers, diagnostics);
    }
    completed = true;
    return diagnostics;
  } finally {
    if (!session) context.close();
    else if (!completed) session.close();
    if (completed && reportTiming && sourceTiming && project)
      reportTiming({
        ...sourceTiming,
        preparationMs: checkStart - preparationStart,
        checkMs: performance.now() - checkStart,
        snapshotMs,
        reusedSnapshot: project.reusedSnapshot,
        native: project.api.getTimingInfo(),
      });
  }
}
