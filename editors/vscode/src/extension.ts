import * as vscode from "vscode";
import * as cp from "node:child_process";
import * as path from "node:path";
import { existsSync, readFileSync } from "node:fs";
import type { ExtensionAPI as NativeTypeScriptAPI } from "typescript71/vscode";
import {
  LanguageClient,
  type LanguageClientOptions,
  type ServerOptions,
  Trace,
  State,
} from "vscode-languageclient/node";

let client: LanguageClient | undefined;
let statusBarItem: vscode.StatusBarItem | undefined;
let outputChannel: vscode.LogOutputChannel | undefined;
let traceOutputChannel: vscode.LogOutputChannel | undefined;
let fileWatcher: vscode.FileSystemWatcher | undefined;
let restartQueue: Promise<void> = Promise.resolve();
let shuttingDown = false;
let activeServerPath: string | undefined;
let dependencyTimer: ReturnType<typeof setTimeout> | undefined;

/** Find the nearest installed compiler without searching outside the workspace. */
export function findWorkspaceServer(
  filePath: string,
  workspaceRoot: string,
): string | undefined {
  const root = path.resolve(workspaceRoot);
  let directory = path.resolve(filePath);
  if (!directory.startsWith(root + path.sep) && directory !== root)
    return undefined;
  for (;;) {
    const packageDir = path.join(directory, "node_modules", "funkscript");
    try {
      const pkg = JSON.parse(
        readFileSync(path.join(packageDir, "package.json"), "utf8"),
      ) as { bin?: string | Record<string, string> };
      const bin = typeof pkg.bin === "string" ? pkg.bin : pkg.bin?.funkscript;
      if (bin) {
        const executable = path.resolve(packageDir, bin);
        if (existsSync(executable)) return executable;
      }
    } catch {
      // Missing or incomplete installs fall back to the next ancestor.
    }
    if (directory === root) return undefined;
    const parent = path.dirname(directory);
    if (parent === directory) return undefined;
    directory = parent;
  }
}

export function resolveServerPath(doc?: vscode.TextDocument): string {
  const config = vscode.workspace.getConfiguration("funkscript", doc?.uri);
  const configured = config.get<string>("serverPath") || "funkscript";
  const inspected = config.inspect?.<string>("serverPath");
  const explicit = inspected
    ? (inspected.workspaceFolderValue ??
      inspected.workspaceValue ??
      inspected.globalValue)
    : configured !== "funkscript"
      ? configured
      : undefined;
  if (explicit) return explicit;
  const folder = doc
    ? vscode.workspace.getWorkspaceFolder(doc.uri)
    : vscode.workspace.workspaceFolders?.[0];
  const root = folder?.uri?.fsPath;
  if (!root) return "funkscript";
  const directory = doc && !doc.isUntitled ? path.dirname(doc.fileName) : root;
  return findWorkspaceServer(directory, root) ?? "funkscript";
}

function selectedDocument(): vscode.TextDocument | undefined {
  const doc = vscode.window.activeTextEditor?.document;
  return doc && isFunkScriptDocument(doc) ? doc : undefined;
}

function scheduleDependencyRestart(): void {
  if (dependencyTimer) clearTimeout(dependencyTimer);
  dependencyTimer = setTimeout(() => {
    dependencyTimer = undefined;
    if (!shuttingDown) void restartServer();
  }, 500);
}

function releaseWatcher(): void {
  fileWatcher?.dispose();
  fileWatcher = undefined;
}

function trackedClientOptions(): LanguageClientOptions {
  releaseWatcher();
  const options = buildClientOptions(outputChannel, traceOutputChannel);
  fileWatcher = options.synchronize?.fileEvents as vscode.FileSystemWatcher;
  return options;
}

function documentWorkingDirectory(doc: vscode.TextDocument): string {
  let directory = path.dirname(doc.fileName);
  for (;;) {
    if (existsSync(path.join(directory, "funkscript.config.fun")))
      return directory;
    const parent = path.dirname(directory);
    if (parent === directory) break;
    directory = parent;
  }
  return (
    vscode.workspace.getWorkspaceFolder(doc.uri)?.uri?.fsPath ??
    path.dirname(doc.fileName)
  );
}

export enum ServerStatus {
  Starting = "starting",
  Ready = "ready",
  Stopped = "stopped",
  Error = "error",
}

export function getClient(): LanguageClient | undefined {
  return client;
}

export function getStatusBarItem(): vscode.StatusBarItem | undefined {
  return statusBarItem;
}

export function getOutputChannel(): vscode.LogOutputChannel | undefined {
  return outputChannel;
}

export function updateStatusBar(status: ServerStatus, tooltip?: string): void {
  if (!statusBarItem) {
    return;
  }
  switch (status) {
    case ServerStatus.Starting:
      statusBarItem.text = "$(sync~spin) FunkScript";
      statusBarItem.tooltip =
        tooltip ?? "FunkScript Language Server is initializing...";
      statusBarItem.command = "funkscript.restartServer";
      break;
    case ServerStatus.Ready:
      statusBarItem.text = "$(check) FunkScript";
      statusBarItem.tooltip =
        tooltip ?? "FunkScript Language Server is active (click to restart)";
      statusBarItem.command = "funkscript.restartServer";
      break;
    case ServerStatus.Stopped:
      statusBarItem.text = "$(circle-slash) FunkScript";
      statusBarItem.tooltip =
        tooltip ?? "FunkScript Language Server is stopped (click to restart)";
      statusBarItem.command = "funkscript.restartServer";
      break;
    case ServerStatus.Error:
      statusBarItem.text = "$(error) FunkScript";
      statusBarItem.tooltip =
        tooltip ??
        "FunkScript Language Server encountered an error (click to restart)";
      statusBarItem.command = "funkscript.restartServer";
      break;
  }
  statusBarItem.show();
}

function cliInvocation(
  serverPath: string,
  cliArgs: string[],
): { command: string; args: string[]; env?: NodeJS.ProcessEnv } {
  if (/\.(?:m|c)?js$/i.test(serverPath)) {
    return {
      command: process.execPath,
      args: [serverPath, ...cliArgs],
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
    };
  }
  return { command: serverPath, args: cliArgs };
}

export function buildServerOptions(serverPath = "funkscript"): ServerOptions {
  const { command, args, env } = cliInvocation(serverPath, ["lsp", "--stdio"]);
  return env ? { command, args, options: { env } } : { command, args };
}

function showServerDetails(
  serverPath: string,
  activeClient: LanguageClient,
): void {
  const { command, args, env } = cliInvocation(serverPath, ["version"]);
  cp.execFile(
    command,
    args,
    { timeout: 5000, ...(env ? { env } : {}) },
    (error, stdout) => {
      if (client !== activeClient || activeClient.state !== State.Running)
        return;
      const version =
        !error && stdout.trim() ? stdout.trim() : "version unavailable";
      const details = `FunkScript Language Server: ${version}\nCommand: ${serverPath}`;
      updateStatusBar(ServerStatus.Ready, `${details}\nClick to restart`);
      outputChannel?.appendLine(details);
    },
  );
}

export function buildClientOptions(
  outChannel?: vscode.LogOutputChannel,
  traceChannel?: vscode.LogOutputChannel,
): LanguageClientOptions {
  return {
    documentSelector: [
      { scheme: "file", language: "funkscript" },
      { scheme: "file", language: "funkscriptx" },
      { scheme: "untitled", language: "funkscript" },
      { scheme: "untitled", language: "funkscriptx" },
    ],
    synchronize: {
      fileEvents: vscode.workspace.createFileSystemWatcher("**/*.{fun,funx}"),
    },
    outputChannel: outChannel,
    traceOutputChannel: traceChannel,
  };
}

export async function checkCliAvailability(
  serverPath: string,
  cwd?: string,
): Promise<boolean> {
  const { command, args, env } = cliInvocation(serverPath, ["version"]);
  return new Promise<boolean>((resolve) => {
    try {
      const proc = cp.spawn(command, args, {
        stdio: "ignore",
        cwd,
        ...(env ? { env } : {}),
      });
      proc.on("error", () => resolve(false));
      proc.on("exit", (code) => resolve(code === 0));
    } catch {
      resolve(false);
    }
  });
}

function isFunkScriptDocument(doc: vscode.TextDocument): boolean {
  if (doc.languageId === "funkscript" || doc.languageId === "funkscriptx") {
    return true;
  }
  return /\.funx?$/.test(doc.fileName);
}

function isInteropDocument(doc: vscode.TextDocument): boolean {
  return (
    doc.uri.scheme === "file" &&
    /\.[cm]?[jt]sx?$/.test(doc.fileName) &&
    !/(?:^|[\\/])(?:node_modules|\.git|\.funkscript|dist|build|coverage)(?:[\\/]|$)/.test(
      doc.fileName,
    ) &&
    Boolean(vscode.workspace.getWorkspaceFolder(doc.uri))
  );
}

function syncInteropDocument(
  target: LanguageClient,
  doc: vscode.TextDocument,
): void {
  if (!isInteropDocument(doc)) return;
  void target
    .sendNotification("funkscript/interopDocument", {
      kind: "upsert",
      textDocument: {
        uri: doc.uri.toString(),
        languageId: doc.languageId,
        version: doc.version,
        text: doc.getText(),
      },
    })
    .catch(() => {
      /* A restart will send the latest open buffers. */
    });
}

function syncOpenInteropDocuments(target: LanguageClient): void {
  for (const doc of vscode.workspace.textDocuments)
    syncInteropDocument(target, doc);
}

function handleOpenSettings(selection: string | undefined): void {
  if (selection === "Open Settings") {
    vscode.commands.executeCommand(
      "workbench.action.openSettings",
      "funkscript",
    );
  }
}

export function restartServer(): Promise<void> {
  if (shuttingDown) return Promise.resolve();
  const pending = restartQueue.then(performRestart);
  restartQueue = pending.catch(() => {});
  return pending;
}

async function performRestart(): Promise<void> {
  const config = vscode.workspace.getConfiguration("funkscript");
  const serverPath = resolveServerPath(selectedDocument());

  updateStatusBar(
    ServerStatus.Starting,
    `Restarting FunkScript server using '${serverPath}'...`,
  );

  const available = await checkCliAvailability(serverPath);
  if (!available) {
    updateStatusBar(
      ServerStatus.Error,
      `FunkScript CLI not found at '${serverPath}'`,
    );
    outputChannel?.appendLine(
      `[Error] FunkScript CLI is unavailable at '${serverPath}'.`,
    );
    void vscode.window
      .showErrorMessage(
        `FunkScript CLI is unavailable at '${serverPath}'. Please check your 'funkscript.serverPath' setting or ensure 'funkscript' is in PATH.`,
        "Open Settings",
      )
      .then(handleOpenSettings);
    return;
  }

  if (client) {
    try {
      await client.stop();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      outputChannel?.appendLine(
        `[Warn] Error stopping existing server: ${msg}`,
      );
    }
    client = undefined;
  }
  releaseWatcher();

  const serverOptions = buildServerOptions(serverPath);
  activeServerPath = serverPath;
  const clientOptions = trackedClientOptions();

  client = new LanguageClient(
    "funkscriptLsp",
    "FunkScript Language Server",
    serverOptions,
    clientOptions,
  );
  const activeClient = client;

  activeClient.onDidChangeState((e) => {
    if (client !== activeClient) return;
    if (e.newState === State.Running) {
      if (client) syncOpenInteropDocuments(client);
      updateStatusBar(ServerStatus.Ready);
    } else if (e.newState === State.Stopped) {
      updateStatusBar(ServerStatus.Stopped);
    }
  });

  const traceSetting = config.get<string>("trace.server") || "off";
  try {
    await activeClient.setTrace(Trace.fromString(traceSetting));
  } catch {
    // ignore trace configuration errors
  }

  try {
    await activeClient.start();
    if (client !== activeClient) return;
    syncOpenInteropDocuments(activeClient);
    updateStatusBar(ServerStatus.Ready);
    showServerDetails(serverPath, activeClient);
    vscode.window.showInformationMessage(
      "FunkScript Language Server restarted successfully.",
    );
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    updateStatusBar(ServerStatus.Error, "Failed to start language server");
    outputChannel?.appendLine(
      `[Error] Failed to start FunkScript language server: ${msg}`,
    );
    void vscode.window
      .showErrorMessage(
        `Failed to start FunkScript language server with command '${serverPath}'. Check 'funkscript.serverPath' in settings.`,
        "Open Settings",
      )
      .then(handleOpenSettings);
  }
}

export async function checkCurrentFile(): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor || !isFunkScriptDocument(editor.document)) {
    vscode.window.showWarningMessage("No active FunkScript document to check.");
    return;
  }

  if (editor.document.isUntitled) {
    vscode.window.showWarningMessage(
      "Please save the FunkScript file to disk before checking.",
    );
    return;
  }

  if (editor.document.isDirty && !(await editor.document.save())) return;

  const serverPath = resolveServerPath(editor.document);

  const cwd = documentWorkingDirectory(editor.document);
  const available = await checkCliAvailability(serverPath, cwd);
  if (!available) {
    void vscode.window
      .showErrorMessage(
        `FunkScript CLI is unavailable at '${serverPath}'. Cannot check file. Please ensure 'funkscript' is installed or configure 'funkscript.serverPath'.`,
        "Open Settings",
      )
      .then(handleOpenSettings);
    return;
  }

  const filePath = editor.document.fileName;
  const checkCmd = cliInvocation(serverPath, ["check", filePath]);
  cp.execFile(
    checkCmd.command,
    checkCmd.args,
    { cwd, ...(checkCmd.env ? { env: checkCmd.env } : {}) },
    (error, stdout, stderr) => {
      if (error) {
        const output = `${stdout || ""}\n${stderr || ""}`.trim();
        outputChannel?.appendLine(`[Check Failed] ${filePath}\n${output}`);
        outputChannel?.show(true);
        vscode.window.showErrorMessage(
          `FunkScript check found errors in ${path.basename(filePath)}. See FunkScript output channel for details.`,
        );
      } else {
        vscode.window.showInformationMessage(
          `✓ ${path.basename(filePath)} checked successfully (0 errors).`,
        );
      }
    },
  );
}

export async function formatCurrentFile(): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor || !isFunkScriptDocument(editor.document)) {
    vscode.window.showWarningMessage(
      "No active FunkScript document to format.",
    );
    return;
  }

  const serverPath = resolveServerPath(editor.document);

  const available = await checkCliAvailability(serverPath);
  if (!available) {
    void vscode.window
      .showErrorMessage(
        `FunkScript CLI is unavailable at '${serverPath}'. Cannot format file. Please ensure 'funkscript' is installed or configure 'funkscript.serverPath'.`,
        "Open Settings",
      )
      .then(handleOpenSettings);
    return;
  }

  await vscode.commands.executeCommand("editor.action.formatDocument");
}

export async function openGeneratedTypeScript(): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor || !isFunkScriptDocument(editor.document)) {
    vscode.window.showWarningMessage(
      "No active FunkScript document to emit TypeScript.",
    );
    return;
  }

  if (editor.document.isUntitled) {
    vscode.window.showWarningMessage(
      "Please save the FunkScript file to disk before viewing generated TypeScript.",
    );
    return;
  }

  if (editor.document.isDirty && !(await editor.document.save())) return;

  const serverPath = resolveServerPath(editor.document);

  const cwd = documentWorkingDirectory(editor.document);
  const available = await checkCliAvailability(serverPath, cwd);
  if (!available) {
    void vscode.window
      .showErrorMessage(
        `FunkScript CLI is unavailable at '${serverPath}'. Cannot generate TypeScript. Please ensure 'funkscript' is installed or configure 'funkscript.serverPath'.`,
        "Open Settings",
      )
      .then(handleOpenSettings);
    return;
  }

  const filePath = editor.document.fileName;
  const emitCmd = cliInvocation(serverPath, ["emit", filePath]);
  cp.execFile(
    emitCmd.command,
    emitCmd.args,
    { cwd, ...(emitCmd.env ? { env: emitCmd.env } : {}) },
    async (error, stdout, stderr) => {
      if (error) {
        const output = `${stdout || ""}\n${stderr || ""}`.trim();
        outputChannel?.appendLine(`[Emit Failed] ${filePath}\n${output}`);
        outputChannel?.show(true);
        vscode.window.showErrorMessage(
          `Failed to generate TypeScript for ${path.basename(filePath)}. See FunkScript output channel.`,
        );
        return;
      }

      const isFunx = filePath.endsWith(".funx");
      const doc = await vscode.workspace.openTextDocument({
        language: isFunx ? "typescriptreact" : "typescript",
        content: stdout,
      });
      await vscode.window.showTextDocument(doc, {
        viewColumn: vscode.ViewColumn.Beside,
      });
    },
  );
}

export function activate(context: vscode.ExtensionContext): void {
  shuttingDown = false;
  outputChannel = vscode.window.createOutputChannel("FunkScript", {
    log: true,
  });
  traceOutputChannel = vscode.window.createOutputChannel(
    "FunkScript Language Server Trace",
    { log: true },
  );
  context.subscriptions.push(outputChannel, traceOutputChannel);

  const nativeTypeScript = vscode.extensions.getExtension<NativeTypeScriptAPI>(
    "TypeScriptTeam.native-preview",
  );
  if (nativeTypeScript) {
    void nativeTypeScript
      .activate()
      .then((api) => {
        if (shuttingDown || !api?.registerContentMappers) return;
        context.subscriptions.push(
          api.registerContentMappers(context.extension.id, [
            { extensions: [".fun", ".funx"] },
          ]),
        );
      })
      .then(undefined, (error: unknown) => {
        outputChannel?.warn(
          `Could not register FunkScript with TypeScript 7: ${String(error)}`,
        );
      });
  }

  statusBarItem = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Right,
    100,
  );
  statusBarItem.name = "FunkScript Language Server";
  context.subscriptions.push(statusBarItem);

  context.subscriptions.push(
    vscode.commands.registerCommand("funkscript.checkFile", checkCurrentFile),
    vscode.commands.registerCommand("funkscript.formatFile", formatCurrentFile),
    vscode.commands.registerCommand("funkscript.restartServer", restartServer),
    vscode.commands.registerCommand(
      "funkscript.openGeneratedTs",
      openGeneratedTypeScript,
    ),
  );

  const dependencyWatcher = vscode.workspace.createFileSystemWatcher(
    "**/{package.json,package-lock.json,pnpm-lock.yaml,yarn.lock,bun.lock,bun.lockb}",
  );
  const dependencyChanged = (uri: vscode.Uri) => {
    const doc = selectedDocument();
    const folder = doc
      ? vscode.workspace.getWorkspaceFolder(doc.uri)
      : vscode.workspace.workspaceFolders?.[0];
    if (
      !folder ||
      vscode.workspace.getWorkspaceFolder(uri)?.uri.fsPath === folder.uri.fsPath
    )
      scheduleDependencyRestart();
  };
  context.subscriptions.push(
    dependencyWatcher,
    dependencyWatcher.onDidCreate(dependencyChanged),
    dependencyWatcher.onDidChange(dependencyChanged),
    dependencyWatcher.onDidDelete(dependencyChanged),
    vscode.window.onDidChangeActiveTextEditor((editor) => {
      if (!editor || !isFunkScriptDocument(editor.document)) return;
      if (resolveServerPath(editor.document) !== activeServerPath)
        void restartServer();
    }),
  );

  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument((doc) => {
      if (client?.state === State.Running) syncInteropDocument(client, doc);
    }),
    vscode.workspace.onDidChangeTextDocument((event) => {
      if (client?.state === State.Running)
        syncInteropDocument(client, event.document);
    }),
    vscode.workspace.onDidCloseTextDocument((doc) => {
      if (client?.state === State.Running && isInteropDocument(doc)) {
        void client
          .sendNotification("funkscript/interopDocument", {
            kind: "close",
            uri: doc.uri.toString(),
          })
          .catch(() => {});
      }
    }),
    vscode.workspace.onDidChangeConfiguration(async (event) => {
      if (event.affectsConfiguration("funkscript.serverPath")) {
        const answer = await vscode.window.showInformationMessage(
          "FunkScript server path setting changed. Restart language server?",
          "Restart",
          "Later",
        );
        if (answer === "Restart") {
          await restartServer();
        }
      } else if (event.affectsConfiguration("funkscript.trace.server")) {
        const config = vscode.workspace.getConfiguration("funkscript");
        const traceSetting = config.get<string>("trace.server") || "off";
        if (client) {
          try {
            await client.setTrace(Trace.fromString(traceSetting));
          } catch {
            // ignore
          }
        }
      }
    }),
  );

  const config = vscode.workspace.getConfiguration("funkscript");
  const serverPath = resolveServerPath(selectedDocument());

  updateStatusBar(ServerStatus.Starting);

  const serverOptions = buildServerOptions(serverPath);
  activeServerPath = serverPath;
  const clientOptions = trackedClientOptions();

  client = new LanguageClient(
    "funkscriptLsp",
    "FunkScript Language Server",
    serverOptions,
    clientOptions,
  );
  const activeClient = client;

  activeClient.onDidChangeState((e) => {
    if (client !== activeClient) return;
    if (e.newState === State.Running) {
      if (client) syncOpenInteropDocuments(client);
      updateStatusBar(ServerStatus.Ready);
    } else if (e.newState === State.Stopped) {
      updateStatusBar(ServerStatus.Stopped);
    }
  });

  const traceSetting = config.get<string>("trace.server") || "off";
  try {
    void activeClient.setTrace(Trace.fromString(traceSetting));
  } catch {
    // ignore trace configuration errors
  }

  activeClient.start().then(
    () => {
      if (client !== activeClient) return;
      if (client) syncOpenInteropDocuments(client);
      updateStatusBar(ServerStatus.Ready);
      if (client) showServerDetails(serverPath, client);
    },
    (error: unknown) => {
      if (client !== activeClient) return;
      const msg = error instanceof Error ? error.message : String(error);
      updateStatusBar(ServerStatus.Error, "Language server failed to start");
      outputChannel?.appendLine(
        `[Error] Failed to start FunkScript language server: ${msg}`,
      );
      void vscode.window
        .showErrorMessage(
          `Failed to start FunkScript language server with command '${serverPath}'. Check 'funkscript.serverPath' in settings.`,
          "Open Settings",
        )
        .then(handleOpenSettings);
    },
  );
}

export async function deactivate(): Promise<void> {
  shuttingDown = true;
  if (dependencyTimer) clearTimeout(dependencyTimer);
  dependencyTimer = undefined;
  activeServerPath = undefined;
  await restartQueue;
  const current = client;
  client = undefined;
  try {
    await current?.stop();
  } finally {
    releaseWatcher();
  }
}
