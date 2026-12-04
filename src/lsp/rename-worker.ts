import { parentPort } from "node:worker_threads";
import type {
  PrepareRenameParams,
  RenameParams,
  TextDocumentItem,
} from "vscode-languageserver/node";
import { FunScriptLspServer } from "./server.js";
import { renameTypeScript7 } from "./typescript7-rename.js";

type Request = {
  id: number;
  roots: string[];
  documents: TextDocumentItem[];
  method: "prepare" | "rename";
  params: PrepareRenameParams | RenameParams;
};

const server = new FunScriptLspServer();
let initialized = false;
let verification: AbortController | undefined;
parentPort?.on("message", (request: Request | { method: "cancel-parity" }) => {
  verification?.abort();
  verification = undefined;
  if (request.method === "cancel-parity") return;
  try {
    if (!initialized) {
      server.onInitializeHandler({
        processId: null,
        rootUri: null,
        workspaceFolders: request.roots.map((uri) => ({ uri, name: uri })),
        capabilities: {},
      });
      initialized = true;
    }
    server.setRenameWorkerDocuments(request.documents);
    const result =
      request.method === "prepare"
        ? server.onPrepareRenameHandler(request.params)
        : server.onRenameHandler(request.params as RenameParams);
    parentPort?.postMessage({ id: request.id, result });
    const plan = server.takeNativeRenamePlan();
    if (request.method === "rename" && result && plan) {
      const controller = new AbortController();
      verification = controller;
      void renameTypeScript7({ ...plan, signal: controller.signal })
        .then((native) => {
          if (verification !== controller || controller.signal.aborted) return;
          verification = undefined;
          parentPort?.postMessage({
            kind: "native-rename-parity",
            id: request.id,
            matched: native !== null,
          });
        })
        .catch(() => {
          if (verification === controller) verification = undefined;
        });
    }
  } catch (error) {
    console.error("rename-worker failed:", error);
    parentPort?.postMessage({ id: request.id, result: null });
  }
});
