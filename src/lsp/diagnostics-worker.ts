import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { fileURLToPath } from "node:url";
import { parentPort, workerData } from "node:worker_threads";
import {
  type Diagnostic,
  type PublishDiagnosticsParams,
  type TextDocumentItem,
} from "vscode-languageserver/node";
import type {
  TypeCheckCache,
  TypeCheckResult,
  TypeScriptCheckTiming,
} from "../compiler/check.js";
import { collectFunSourceGraph } from "../compiler/modules/source-graph.js";
import { isExpectedUriError } from "../errors.js";
import { loadProjectConfigForFile } from "../compiler/project-config.js";
import { validateFunkScript } from "./validation.js";
import { toLspDiagnostic } from "./diagnostic-presentation.js";
import { TypeScript7CheckSession } from "../compiler/typescript7-check-session.js";

type Request = { revision: number; documents: TextDocumentItem[] };
export type DiagnosticTiming = {
  workerMs: number;
  validationMs: number;
  checks: TypeScriptCheckTiming[];
};
const projects = new Map<
  string,
  { cache: TypeCheckCache; session: TypeScript7CheckSession }
>();
let previousFiles = new Set<string>();
const profile = workerData === true;

parentPort?.on("message", (request: Request) => {
  const start = profile ? performance.now() : 0;
  const checks: DiagnosticTiming["checks"] = [];
  let validationMs = 0;
  const program = Effect.gen(function* () {
    const groups = new Map<
      string,
      {
        files: Record<string, string>;
        config: ReturnType<typeof loadProjectConfigForFile>["config"];
      }
    >();
    const filenames = new Map<string, string>();
    const documentSources = new Map<string, string>();
    const semantic = new Map<string, Diagnostic[]>();
    for (const doc of request.documents) {
      const validationStart = profile ? performance.now() : 0;
      const direct = validateFunkScript(doc.text, doc.uri, doc.version);
      if (profile) validationMs += performance.now() - validationStart;
      semantic.set(doc.uri, direct);
      if (direct.length)
        parentPort?.postMessage({
          revision: request.revision,
          complete: false,
          diagnostics: [
            { uri: doc.uri, version: doc.version, diagnostics: direct },
          ],
        });
      if (!doc.uri.startsWith("file:")) continue;
      try {
        const filename = fileURLToPath(doc.uri);
        const policy = loadProjectConfigForFile(filename);
        const group = groups.get(policy.root) ?? {
          files: {},
          config: policy.config,
        };
        group.files[filename] = doc.text;
        groups.set(policy.root, group);
        filenames.set(doc.uri, filename);
        documentSources.set(filename, doc.text);
      } catch (error) {
        /* Non-file documents still receive semantic diagnostics. */
        if (!isExpectedUriError(error)) return yield* Effect.fail(error);
      }
    }
    // Include local imported modules so exported services, schemas, and other
    // cross-file types resolve exactly as they do in `funkscript check`.
    for (const doc of request.documents) {
      const filename = filenames.get(doc.uri);
      if (!filename) continue;
      const root = loadProjectConfigForFile(filename).root;
      const group = groups.get(root);
      if (!group) continue;
      for (const entry of collectFunSourceGraph([filename], {
        cwd: root,
        sources: documentSources,
      })) {
        group.files[entry.file] ??= entry.source;
      }
    }
    const currentFiles = new Set(
      [...groups.values()].flatMap((group) => Object.keys(group.files)),
    );
    for (const filename of previousFiles)
      if (!currentFiles.has(filename)) {
        for (const project of projects.values()) {
          project.cache.compiledFiles.delete(filename);
        }
      }
    previousFiles = currentFiles;
    for (const [root, { session }] of projects) {
      if (!groups.has(root)) {
        projects.delete(root);
        session.close();
      }
    }
    const checkedDiagnostics = new Map<
      string,
      TypeCheckResult["diagnostics"]
    >();
    if (groups.size) {
      const { createTypeCheckCache, typeCheckVirtualFiles } =
        yield* Effect.promise(() => import("../compiler/check.js"));
      for (const [root, group] of groups) {
        let project = projects.get(root);
        if (!project) {
          project = {
            cache: createTypeCheckCache(),
            session: new TypeScript7CheckSession(root, profile),
          };
          projects.set(root, project);
        }
        const policy = group.config;
        const checked = yield* typeCheckVirtualFiles(group.files, {
          cwd: root,
          cache: project.cache,
          typeScriptSession: project.session,
          onTypeScriptTiming: profile
            ? (sample) => checks.push(sample)
            : undefined,
          noTs: policy.noTs === true,
          noGlobalThis: policy.noGlobalThis === true,
          barePipelines: policy.barePipelines === true,
          noDeepDestructure: policy.noDeepDestructure === true,
          maxDestructureDepth: policy.maxDestructureDepth,
          noTsPaths: Array.isArray(policy.noTs) ? policy.noTs : undefined,
          noGlobalThisPaths: Array.isArray(policy.noGlobalThis)
            ? policy.noGlobalThis
            : undefined,
          barePipelinesPaths: Array.isArray(policy.barePipelines)
            ? policy.barePipelines
            : undefined,
          noDeepDestructurePaths: Array.isArray(policy.noDeepDestructure)
            ? policy.noDeepDestructure
            : undefined,
          allowHoles: policy.allowHoles === true,
          allowHolesPaths: Array.isArray(policy.allowHoles)
            ? policy.allowHoles
            : undefined,
          allowEarlyReturns: policy.allowEarlyReturns === true,
          allowEarlyReturnsPaths: Array.isArray(policy.allowEarlyReturns)
            ? policy.allowEarlyReturns
            : undefined,
          effectOnly: policy.effectOnly,
        });
        for (const filename of Object.keys(group.files))
          checkedDiagnostics.set(
            filename,
            checked.diagnostics.filter((item) => item.file === filename),
          );
      }
    }
    const diagnostics: PublishDiagnosticsParams[] = request.documents.flatMap(
      (doc) => {
        const direct = semantic.get(doc.uri) ?? [];
        const filename = filenames.get(doc.uri);
        if (direct.length || !filename) return [];
        const mapped: Diagnostic[] = (
          checkedDiagnostics.get(filename) ?? []
        ).map((item) => toLspDiagnostic(item, doc.text, doc.version));
        return [{ uri: doc.uri, version: doc.version, diagnostics: mapped }];
      },
    );
    const pipelineInputs = request.documents.flatMap((doc) => {
      const filename = filenames.get(doc.uri);
      if (!filename) return [];
      const root = loadProjectConfigForFile(filename).root;
      const compiled = projects
        .get(root)
        ?.cache.compiledFiles.get(filename)?.compiled;
      const inputs = compiled?.pipelineStageInputCompanions;
      return inputs
        ? [
            {
              uri: doc.uri,
              version: doc.version,
              source: doc.text,
              inputs: [...inputs],
            },
          ]
        : [];
    });
    return { diagnostics, pipelineInputs };
  });

  void Effect.runPromiseExit(program).then((exit) => {
    Exit.match(exit, {
      onSuccess: ({ diagnostics, pipelineInputs }) => {
        parentPort?.postMessage({
          revision: request.revision,
          diagnostics,
          pipelineInputs,
          timing: profile
            ? { workerMs: performance.now() - start, validationMs, checks }
            : undefined,
        });
      },
      onFailure: (cause) => {
        parentPort?.postMessage({
          revision: request.revision,
          error: Cause.pretty(cause),
        });
      },
    });
  });
});
