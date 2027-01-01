import * as Effect from "effect/Effect";
import { parentPort, workerData } from "node:worker_threads";
import type { Program } from "../ast/types.js";
import { compileString } from "../compiler.js";
import type { CheckedDecoderSkip } from "../semantic/record-contracts.js";
import type { TypeCheckDiagnostic } from "./check.js";
import { compileFailureDiagnostic } from "./compile-diagnostic.js";
import type { CompilePolicy, DepthPaths } from "./project-config.js";
import {
  closeSharedParserApi,
  runWithProbeSessionAsync,
} from "./typescript7-probe.js";

export interface CheckWorkerTask {
  readonly index: number;
  readonly file: string;
  readonly source: string;
  readonly sourcePath: string;
  readonly policy: CompilePolicy &
    DepthPaths & {
      effectOnly?: boolean | undefined;
      effectOnlyDirectories?: string[] | undefined;
      allowEarlyReturnsPaths?: string[] | undefined;
      policyRoot?: string | undefined;
    };
  readonly auxiliary?: ReadonlyArray<readonly [string, string]> | undefined;
  readonly highlightCode?: boolean | undefined;
}

export interface CheckWorkerInitData {
  readonly cwd: string;
  readonly virtualSources: ReadonlyArray<readonly [string, string]>;
  readonly sharedAuxiliary: ReadonlyArray<readonly [string, string]>;
}

export type CheckWorkerMessageToWorker =
  | { readonly type: "task"; readonly task: CheckWorkerTask }
  | { readonly type: "shutdown" };

export type CheckWorkerResult =
  | {
      readonly ok: true;
      readonly index: number;
      readonly typescript: string;
      readonly mapString: string;
      readonly ast: Program;
      readonly checkedDecoderSkips: ReadonlyMap<string, CheckedDecoderSkip>;
    }
  | {
      readonly ok: false;
      readonly index: number;
      readonly diagnostic: TypeCheckDiagnostic;
    };

async function run(): Promise<void> {
  const port = parentPort;
  if (!port) return;
  const data = workerData as CheckWorkerInitData;
  const virtualSources = new Map<string, string>(data.virtualSources);
  const sharedAuxiliary = new Map<string, string>(data.sharedAuxiliary);

  try {
    await runWithProbeSessionAsync(async () => {
      await new Promise<void>((resolve) => {
        const handleMessage = (msg: CheckWorkerMessageToWorker): void => {
          if (msg.type === "shutdown") {
            port.off("message", handleMessage);
            resolve();
            return;
          }
          const task = msg.task;
          void (async () => {
            try {
              const cachedAux = task.auxiliary
                ? new Map<string, string>(task.auxiliary)
                : undefined;
              const compiled = await Effect.runPromise(
                compileString(task.source, task.file, {
                  ...task.policy,
                  sourcemap: true,
                  preserveFunImports: true,
                  sourcePath: task.sourcePath,
                  virtualSources,
                  ...(cachedAux
                    ? {
                        probeSources: {
                          virtualSources,
                          auxiliary: cachedAux,
                        },
                      }
                    : {}),
                  maxMatchDepth: 0,
                }),
              );
              if (!compiled.map || !compiled.ast) {
                throw new Error(`Missing compiler output for ${task.file}`);
              }
              const res: CheckWorkerResult = {
                ok: true,
                index: task.index,
                typescript: compiled.typescript,
                mapString: compiled.map.toString(),
                ast: compiled.ast,
                checkedDecoderSkips: compiled.checkedDecoderSkips ?? new Map(),
              };
              port.postMessage(res);
            } catch (error) {
              const res: CheckWorkerResult = {
                ok: false,
                index: task.index,
                diagnostic: compileFailureDiagnostic(
                  error,
                  task.file,
                  task.source,
                  task.highlightCode,
                ),
              };
              port.postMessage(res);
            }
          })();
        };
        port.on("message", handleMessage);
        port.postMessage({ ready: true });
      });
    }, sharedAuxiliary);
  } finally {
    closeSharedParserApi();
  }
}

if (parentPort) {
  void run().catch((error: unknown) => {
    closeSharedParserApi();
    throw error;
  });
}
