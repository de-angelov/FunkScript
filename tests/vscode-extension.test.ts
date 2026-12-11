import { describe, it, expect, vi } from "vitest";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import * as os from "node:os";
import { spawn } from "node:child_process";
import { StreamMessageReader, StreamMessageWriter } from "../src/lsp/index.js";

// Mock 'vscode' and 'vscode-languageclient/node' for extension entry point tests
const mockStatusBarItem = {
  text: "",
  tooltip: "",
  command: "",
  name: "",
  show: vi.fn(),
  hide: vi.fn(),
  dispose: vi.fn(),
};

const mockOutputChannel = {
  name: "",
  appendLine: vi.fn(),
  show: vi.fn(),
  dispose: vi.fn(),
};

const registeredCommands = new Map<string, Function>();
const workspaceEvents = new Map<string, Function>();
const openDocuments: any[] = [];
const createdClients: any[] = [];

vi.mock("vscode", () => {
  return {
    extensions: { getExtension: vi.fn() },
    window: {
      createOutputChannel: vi.fn((name: string) => ({
        ...mockOutputChannel,
        name,
      })),
      createStatusBarItem: vi.fn(() => mockStatusBarItem),
      showInformationMessage: vi.fn().mockResolvedValue(undefined),
      showWarningMessage: vi.fn().mockResolvedValue(undefined),
      showErrorMessage: vi.fn().mockResolvedValue(undefined),
      showTextDocument: vi.fn().mockResolvedValue({}),
      onDidChangeActiveTextEditor: vi.fn((callback: Function) => {
        workspaceEvents.set("activeEditor", callback);
        return { dispose: vi.fn() };
      }),
      activeTextEditor: undefined,
    },
    commands: {
      registerCommand: vi.fn((command: string, callback: Function) => {
        registeredCommands.set(command, callback);
        return { dispose: vi.fn() };
      }),
      executeCommand: vi.fn().mockResolvedValue(undefined),
    },
    workspace: {
      textDocuments: openDocuments,
      getWorkspaceFolder: vi.fn(() => ({})),
      getConfiguration: vi.fn(() => ({
        get: vi.fn(
          (key: string, defaultValue?: any) => defaultValue ?? "funkscript",
        ),
      })),
      createFileSystemWatcher: vi.fn((pattern: string) => ({
        pattern,
        dispose: vi.fn(),
        onDidCreate: vi.fn((callback: Function) => {
          workspaceEvents.set("dependencyCreate", callback);
          return { dispose: vi.fn() };
        }),
        onDidChange: vi.fn((callback: Function) => {
          workspaceEvents.set("dependencyChange", callback);
          return { dispose: vi.fn() };
        }),
        onDidDelete: vi.fn((callback: Function) => {
          workspaceEvents.set("dependencyDelete", callback);
          return { dispose: vi.fn() };
        }),
      })),
      onDidChangeConfiguration: vi.fn(() => ({ dispose: vi.fn() })),
      onDidOpenTextDocument: vi.fn((callback: Function) => {
        workspaceEvents.set("open", callback);
        return { dispose: vi.fn() };
      }),
      onDidChangeTextDocument: vi.fn((callback: Function) => {
        workspaceEvents.set("change", callback);
        return { dispose: vi.fn() };
      }),
      onDidCloseTextDocument: vi.fn((callback: Function) => {
        workspaceEvents.set("close", callback);
        return { dispose: vi.fn() };
      }),
      openTextDocument: vi
        .fn()
        .mockResolvedValue({ uri: "untitled:test.ts", getText: () => "" }),
    },
    StatusBarAlignment: {
      Left: 1,
      Right: 2,
    },
    ViewColumn: {
      Beside: -2,
    },
  };
});

vi.mock("vscode-languageclient/node", () => {
  class MockLanguageClient {
    id: string;
    name: string;
    serverOptions: any;
    clientOptions: any;
    started = false;
    stopped = false;
    trace: any = undefined;
    sendNotification = vi.fn().mockResolvedValue(undefined);
    get state() {
      return this.started && !this.stopped ? 2 : 1;
    }

    constructor(
      id: string,
      name: string,
      serverOptions: any,
      clientOptions: any,
    ) {
      this.id = id;
      this.name = name;
      this.serverOptions = serverOptions;
      this.clientOptions = clientOptions;
      createdClients.push(this);
    }

    start() {
      this.started = true;
      return Promise.resolve();
    }

    stop() {
      this.stopped = true;
      return Promise.resolve();
    }

    onDidChangeState() {
      return { dispose: vi.fn() };
    }

    setTrace(trace: any) {
      this.trace = trace;
      return Promise.resolve();
    }
  }

  return {
    LanguageClient: MockLanguageClient,
    Trace: {
      fromString: (s: string) => s,
      Off: "off",
      Messages: "messages",
      Verbose: "verbose",
    },
    State: {
      Stopped: 1,
      Running: 2,
    },
  };
});

describe("VS Code Extension Package (TASK-018)", () => {
  const extensionDir = path.resolve(__dirname, "../editors/vscode");
  const packageJsonPath = path.join(extensionDir, "package.json");
  const langConfigPath = path.join(extensionDir, "language-configuration.json");
  const grammarPath = path.join(
    extensionDir,
    "syntaxes/funkscript.tmLanguage.json",
  );

  describe("Extension Manifest & Language Contributions", () => {
    it("has a valid package.json with standard VS Code metadata", async () => {
      const content = await fs.readFile(packageJsonPath, "utf-8");
      const pkg = JSON.parse(content);

      expect(pkg.name).toBe("funkscript-vscode");
      expect(pkg.displayName).toBe("FunkScript");
      expect(pkg.publisher).toBe("de-angelov");
      expect(pkg.main).toBe("./dist/extension.bundle.js");
      expect(pkg.engines?.vscode).toBeDefined();
    });

    it("registers language contributions for .fun and .funx", async () => {
      const content = await fs.readFile(packageJsonPath, "utf-8");
      const pkg = JSON.parse(content);

      const languages: any[] = pkg.contributes?.languages;
      expect(Array.isArray(languages)).toBe(true);

      const funLang = languages.find((l) => l.id === "funkscript");
      expect(funLang).toBeDefined();
      expect(funLang.extensions).toContain(".fun");
      expect(funLang.configuration).toBe("./language-configuration.json");

      const funxLang = languages.find((l) => l.id === "funkscriptx");
      expect(funxLang).toBeDefined();
      expect(funxLang.extensions).toContain(".funx");
      expect(funxLang.configuration).toBe("./language-configuration.json");
    });

    it("registers TextMate grammar contributions for funkscript and funkscriptx", async () => {
      const content = await fs.readFile(packageJsonPath, "utf-8");
      const pkg = JSON.parse(content);

      const grammars: any[] = pkg.contributes?.grammars;
      expect(Array.isArray(grammars)).toBe(true);

      const funGrammar = grammars.find((g) => g.language === "funkscript");
      expect(funGrammar).toBeDefined();
      expect(funGrammar.scopeName).toBe("source.fun");
      expect(funGrammar.path).toBe("./syntaxes/funkscript.tmLanguage.json");

      const funxGrammar = grammars.find((g) => g.language === "funkscriptx");
      expect(funxGrammar).toBeDefined();
      expect(funxGrammar.scopeName).toBe("source.funx");
      expect(funxGrammar.path).toBe("./syntaxes/funkscriptx.tmLanguage.json");
    });

    it("configures activation events for onLanguage:funkscript and onLanguage:funkscriptx", async () => {
      const content = await fs.readFile(packageJsonPath, "utf-8");
      const pkg = JSON.parse(content);

      expect(pkg.activationEvents).toContain("onLanguage:funkscript");
      expect(pkg.activationEvents).toContain("onLanguage:funkscriptx");
    });

    it("has a valid language-configuration.json with comments, brackets, and autoClosingPairs", async () => {
      const content = await fs.readFile(langConfigPath, "utf-8");
      const config = JSON.parse(content);

      expect(config.comments?.lineComment).toBe("//");
      expect(config.brackets).toEqual(
        expect.arrayContaining([
          ["{", "}"],
          ["[", "]"],
          ["(", ")"],
        ]),
      );
      expect(config.autoClosingPairs).toBeDefined();
    });
  });

  describe("TextMate Grammar (funkscript.tmLanguage.json)", () => {
    it("has a valid schema and scopeName", async () => {
      const content = await fs.readFile(grammarPath, "utf-8");
      const grammar = JSON.parse(content);

      expect(grammar.name).toBe("FunkScript");
      expect(grammar.scopeName).toBe("source.fun");
      expect(Array.isArray(grammar.patterns)).toBe(true);
      expect(grammar.repository).toBeDefined();
    });

    it("compiles all pattern regular expressions without error", async () => {
      const content = await fs.readFile(grammarPath, "utf-8");
      const grammar = JSON.parse(content);

      function checkPatterns(patterns: any[]) {
        for (const p of patterns) {
          if (p.match) {
            expect(() => new RegExp(p.match, "u")).not.toThrow();
          }
          if (p.begin) {
            // TextMate uses Oniguruma's \\G anchor, which JavaScript lacks.
            // The actual Oniguruma grammar is exercised by vscode-grammar tests.
            expect(
              () => new RegExp(p.begin.replaceAll("\\G", ""), "u"),
            ).not.toThrow();
          }
          if (p.end) {
            expect(() => new RegExp(p.end, "u")).not.toThrow();
          }
          if (p.patterns) {
            checkPatterns(p.patterns);
          }
        }
      }

      checkPatterns(grammar.patterns);
      for (const repoItem of Object.values(grammar.repository) as any[]) {
        if (repoItem.patterns) {
          checkPatterns(repoItem.patterns);
        }
      }
    });

    it("tokenizes keywords: effect, match, mut, schema, service, error, export, import, js, ts, etc.", async () => {
      const content = await fs.readFile(grammarPath, "utf-8");
      const grammar = JSON.parse(content);

      const controlKeywords = grammar.repository.keywords.patterns.find(
        (p: any) => p.name === "keyword.control.funkscript",
      );
      expect(controlKeywords).toBeDefined();
      const controlRegex = new RegExp(controlKeywords.match);
      for (const kw of [
        "effect",
        "match",
        "catch",
        "mut",
        "schema",
        "service",
        "error",
        "export",
        "import",
        "from",
        "when",
        "default",
      ]) {
        expect(controlRegex.test(kw)).toBe(true);
      }

      const otherKeywords = grammar.repository.keywords.patterns.find(
        (p: any) => p.name === "keyword.other.funkscript",
      );
      expect(otherKeywords).toBeDefined();
      const otherRegex = new RegExp(otherKeywords.match);
      expect(otherRegex.test("js")).toBe(true);
      expect(otherRegex.test("ts")).toBe(true);

      const logicalKeywords = grammar.repository.keywords.patterns.find(
        (p: any) => p.name === "keyword.operator.logical.funkscript",
      );
      expect(logicalKeywords).toBeDefined();
      const logicalRegex = new RegExp(logicalKeywords.match);
      expect(logicalRegex.test("and")).toBe(true);
      expect(logicalRegex.test("or")).toBe(true);
      expect(logicalRegex.test("not")).toBe(true);
    });

    it("marks banned keywords as invalid.illegal", async () => {
      const content = await fs.readFile(grammarPath, "utf-8");
      const grammar = JSON.parse(content);

      const illegalPattern = grammar.repository.keywords.patterns.find(
        (p: any) => p.name === "invalid.illegal.funkscript",
      );
      expect(illegalPattern).toBeDefined();
      const regex = new RegExp(illegalPattern.match);
      for (const banned of [
        "fn",
        "let",
        "var",
        "const",
        "function",
        "class",
        "return",
        "try",
      ]) {
        expect(regex.test(banned)).toBe(true);
      }
    });

    it("tokenizes pipeline operator, bind operator, arrow, and typed hole", async () => {
      const content = await fs.readFile(grammarPath, "utf-8");
      const grammar = JSON.parse(content);
      const pipelinePatterns: any[] = grammar.repository.pipeline.patterns;

      const pipeRule = pipelinePatterns.find(
        (p) => p.name === "keyword.operator.pipeline.funkscript",
      );
      expect(pipeRule).toBeDefined();
      expect(new RegExp(pipeRule.match).test("|>")).toBe(true);

      const bindRule = pipelinePatterns.find(
        (p) => p.name === "keyword.operator.arrow.left.funkscript",
      );
      expect(bindRule).toBeDefined();
      expect(new RegExp(bindRule.match).test("<-")).toBe(true);

      const arrowRule = pipelinePatterns.find(
        (p) => p.name === "keyword.operator.arrow.right.funkscript",
      );
      expect(arrowRule).toBeDefined();
      expect(new RegExp(arrowRule.match).test("=>")).toBe(true);

      const holeRule = pipelinePatterns.find(
        (p) => p.name === "keyword.operator.typed-hole.funkscript",
      );
      expect(holeRule).toBeDefined();
      expect(new RegExp(holeRule.match).test("???")).toBe(true);
    });

    it("tokenizes primitive types and UpperCamelCase custom type identifiers", async () => {
      const content = await fs.readFile(grammarPath, "utf-8");
      const grammar = JSON.parse(content);
      const typePatterns: any[] = grammar.repository.types.patterns;

      const primRule = typePatterns.find(
        (p) => p.name === "support.type.primitive.funkscript",
      );
      const primRegex = new RegExp(primRule.match);
      for (const t of [
        "number",
        "string",
        "boolean",
        "unknown",
        "never",
        "void",
        "Effect",
        "Option",
        "Result",
      ]) {
        expect(primRegex.test(t)).toBe(true);
      }

      const customTypeRule = typePatterns.find(
        (p) => p.name === "entity.name.type.funkscript",
      );
      const customRegex = new RegExp(customTypeRule.match);
      expect(customRegex.test("User")).toBe(true);
      expect(customRegex.test("OrderService")).toBe(true);
      expect(customRegex.test("variableName")).toBe(false);
    });

    it("tokenizes JSX tags and component elements in .funx files", async () => {
      const content = await fs.readFile(grammarPath, "utf-8");
      const grammar = JSON.parse(content);
      const jsxPatterns: any[] = grammar.repository.jsx.patterns;

      const compTagRule = jsxPatterns.find(
        (p) =>
          p.beginCaptures?.["2"]?.name === "support.class.component.funkscript",
      );
      expect(compTagRule).toBeDefined();
      expect(new RegExp(compTagRule.begin).test("<Button")).toBe(true);
      expect(new RegExp(compTagRule.begin).test("<div")).toBe(false);

      const htmlTagRule = jsxPatterns.find(
        (p) =>
          p.begin?.startsWith("(<)([a-z]") &&
          p.beginCaptures?.["2"]?.name === "entity.name.tag.funkscript",
      );
      expect(htmlTagRule).toBeDefined();
      expect(new RegExp(htmlTagRule.begin).test("<div")).toBe(true);
      expect(new RegExp(htmlTagRule.begin).test("<span")).toBe(true);

      const closeTagRule = jsxPatterns.find(
        (p) => p.name === "meta.jsx.tag.closing.funkscript",
      );
      expect(closeTagRule).toBeDefined();
      expect(new RegExp(closeTagRule.begin).test("</div>")).toBe(true);
      expect(new RegExp(closeTagRule.begin).test("</Button>")).toBe(true);
    });

    it("tokenizes comments, strings, and ts escape syntax", async () => {
      const content = await fs.readFile(grammarPath, "utf-8");
      const grammar = JSON.parse(content);

      const commentRule = grammar.repository.comments.patterns[0];
      expect(new RegExp(commentRule.match).test("// This is a comment")).toBe(
        true,
      );

      const tsRule = grammar.repository["ts-escape"].patterns[0];
      const tsMatch = "ts { import('effect').Effect }".match(
        new RegExp(tsRule.begin),
      );

      expect(tsMatch).not.toBeNull();
      expect(tsMatch?.[1]).toBe("ts");
      expect(tsMatch?.[2]).toBe("{");
      expect(tsRule.contentName).toBe("meta.embedded.block.typescript");
      expect(tsRule.patterns).toContainEqual({ include: "source.ts" });
    });
  });

  describe("Extension Entry Point & LSP Client Wire-up", () => {
    it("builds ServerOptions pointing to 'funkscript lsp --stdio'", async () => {
      const { buildServerOptions } =
        await import("../editors/vscode/src/extension.js");
      const serverOptions = buildServerOptions();

      expect(serverOptions.command).toBe("funkscript");
      expect(serverOptions.args).toEqual(["lsp", "--stdio"]);
    });

    it("respects custom server path argument in ServerOptions", async () => {
      const { buildServerOptions } =
        await import("../editors/vscode/src/extension.js");
      const customOptions = buildServerOptions(
        "/usr/local/bin/custom-funkscript",
      );

      expect(customOptions.command).toBe("/usr/local/bin/custom-funkscript");
      expect(customOptions.args).toEqual(["lsp", "--stdio"]);
    });

    it("builds ClientOptions with document selectors for .fun and .funx", async () => {
      const { buildClientOptions } =
        await import("../editors/vscode/src/extension.js");
      const clientOptions = buildClientOptions();

      expect(clientOptions.documentSelector).toEqual([
        { scheme: "file", language: "funkscript" },
        { scheme: "file", language: "funkscriptx" },
        { scheme: "untitled", language: "funkscript" },
        { scheme: "untitled", language: "funkscriptx" },
      ]);
      expect(clientOptions.synchronize?.fileEvents).toBeDefined();
    });

    it("activates and starts the language client", async () => {
      const { activate, deactivate, getClient } =
        await import("../editors/vscode/src/extension.js");

      const subscriptions: any[] = [];
      const mockContext: any = {
        subscriptions,
      };

      activate(mockContext);
      const client = getClient();
      expect(client).toBeDefined();
      expect(client?.name).toBe("FunkScript Language Server");
      expect((client as any).started).toBe(true);

      const deactResult = deactivate();
      if (deactResult && typeof deactResult.then === "function") {
        await deactResult;
      }
      expect((client as any).stopped).toBe(true);
    });

    it("registers configured mapper extensions with the native TypeScript extension", async () => {
      const { activate, deactivate } =
        await import("../editors/vscode/src/extension.js");
      const { extensions } = await import("vscode");
      const registration = { dispose: vi.fn() };
      const registerContentMappers = vi.fn(() => registration);
      vi.mocked(extensions.getExtension).mockReturnValueOnce({
        activate: async () => ({ registerContentMappers }),
      } as unknown as ReturnType<typeof extensions.getExtension>);
      const context = {
        subscriptions: [],
        extension: { id: "de-angelov.funkscript-vscode" },
      };

      try {
        activate(context as unknown as import("vscode").ExtensionContext);
        await vi.waitFor(() =>
          expect(registerContentMappers).toHaveBeenCalledWith(
            context.extension.id,
            [{ extensions: [".fun", ".funx"] }],
          ),
        );
        expect(extensions.getExtension).toHaveBeenCalledWith(
          "TypeScriptTeam.native-preview",
        );
        expect(context.subscriptions).toContain(registration);
      } finally {
        await deactivate();
      }
    });
  });

  describe("LSP Server Launch over Stdio Integration", () => {
    it("successfully launches 'funkscript lsp --stdio' and communicates JSON-RPC lifecycle", async () => {
      const cliPath = path.resolve(__dirname, "../dist/cli/index.js");
      const child = spawn("node", [cliPath, "lsp", "--stdio"]);

      const reader = new StreamMessageReader(child.stdout);
      const writer = new StreamMessageWriter(child.stdin);

      const messages: any[] = [];
      reader.listen((msg) => messages.push(msg));

      // 1. Initialize
      writer.write({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          capabilities: {},
        },
      } as any);

      await vi.waitFor(
        () => {
          expect(messages.some((m) => m.id === 1)).toBe(true);
        },
        { timeout: 15000 },
      );

      const initRes = messages.find((m) => m.id === 1);
      expect(initRes.result).toBeDefined();
      expect(initRes.result.capabilities).toBeDefined();
      expect(initRes.result.serverInfo?.name).toBe("funkscript-lsp");

      // 2. Open document
      writer.write({
        jsonrpc: "2.0",
        method: "textDocument/didOpen",
        params: {
          textDocument: {
            uri: "file:///test.fun",
            languageId: "funkscript",
            version: 1,
            text: "x = 42\n",
          },
        },
      } as any);

      await vi.waitFor(
        () => {
          expect(
            messages.some(
              (m) =>
                m.method === "textDocument/publishDiagnostics" &&
                m.params.uri === "file:///test.fun",
            ),
          ).toBe(true);
        },
        { timeout: 15000 },
      );

      // 3. Shutdown
      writer.write({
        jsonrpc: "2.0",
        id: 2,
        method: "shutdown",
      } as any);

      await vi.waitFor(
        () => {
          expect(messages.some((m) => m.id === 2)).toBe(true);
        },
        { timeout: 15000 },
      );

      // 4. Exit
      const exitPromise = new Promise<number>((resolve) => {
        child.on("exit", (code) => resolve(code ?? 0));
      });

      writer.write({
        jsonrpc: "2.0",
        method: "exit",
      } as any);

      const exitCode = await exitPromise;
      expect(exitCode).toBe(0);

      reader.dispose();
      writer.dispose();
    }, 30000);
  });

  describe("VS Code Product Experience (TASK-058)", () => {
    const snippetsPath = path.join(extensionDir, "snippets/funkscript.json");

    it("does not run check or emit when saving fails", async () => {
      const vscode = await import("vscode");
      const { checkCurrentFile, openGeneratedTypeScript } =
        await import("../editors/vscode/src/extension.js");
      const save = vi.fn().mockResolvedValue(false);
      const window = vscode.window as any;
      const previous = window.activeTextEditor;
      const getConfig = vi.mocked(vscode.workspace.getConfiguration);
      getConfig.mockClear();
      window.activeTextEditor = {
        document: {
          languageId: "funkscript",
          fileName: "/project/app.fun",
          isUntitled: false,
          isDirty: true,
          save,
        },
      };
      try {
        await checkCurrentFile();
        await openGeneratedTypeScript();
        expect(save).toHaveBeenCalledTimes(2);
        expect(getConfig).not.toHaveBeenCalled();
      } finally {
        window.activeTextEditor = previous;
      }
    });

    it("runs check and emit in the nearest project directory with a relative CLI path", async () => {
      const vscode = await import("vscode");
      const { checkCurrentFile, openGeneratedTypeScript } =
        await import("../editors/vscode/src/extension.js");
      const directory = await fs.mkdtemp(
        path.join(os.tmpdir(), "funkscript-extension-"),
      );
      const project = path.join(directory, "nested-project");
      await fs.mkdir(path.join(project, "src"), { recursive: true });
      await fs.writeFile(
        path.join(project, "funkscript.config.fun"),
        "export config = {}",
      );
      const executable = path.join(project, "fake-cli");
      const marker = path.join(directory, "calls.txt");
      await fs.writeFile(
        executable,
        `#!/usr/bin/env node\nconst fs = require('node:fs');\nif (process.argv[2] !== 'version') fs.appendFileSync(${JSON.stringify(marker)}, process.argv[2] + ':' + process.cwd() + '\\n');\n`,
      );
      await fs.chmod(executable, 0o755);
      const window = vscode.window as any;
      const previous = window.activeTextEditor;
      const getConfig = vi.mocked(vscode.workspace.getConfiguration);
      const getFolder = vi.mocked(vscode.workspace.getWorkspaceFolder);
      const uri = {
        scheme: "file",
        fsPath: path.join(project, "src", "app.fun"),
        toString: () => "file:///app.fun",
      };
      window.activeTextEditor = {
        document: {
          uri,
          languageId: "funkscript",
          fileName: uri.fsPath,
          isUntitled: false,
          isDirty: false,
        },
      };
      getConfig.mockReturnValue({ get: () => "./fake-cli" } as any);
      getFolder.mockReturnValue({ uri: { fsPath: directory } } as any);
      try {
        await checkCurrentFile();
        await openGeneratedTypeScript();
        await vi.waitFor(async () => {
          const calls = await fs.readFile(marker, "utf8");
          expect(calls).toContain(`check:${project}`);
          expect(calls).toContain(`emit:${project}`);
        });
      } finally {
        window.activeTextEditor = previous;
        getConfig.mockReset().mockImplementation(
          () =>
            ({
              get: (_key: string, value?: any) => value ?? "funkscript",
            }) as any,
        );
        getFolder.mockReset().mockReturnValue({} as any);
        await fs.rm(directory, { recursive: true, force: true });
      }
    });

    it("serializes concurrent restarts and disposes each previous watcher", async () => {
      const vscode = await import("vscode");
      const { activate, restartServer, deactivate } =
        await import("../editors/vscode/src/extension.js");
      const config = vi.mocked(vscode.workspace.getConfiguration);
      config.mockReturnValue({
        get: (key: string) =>
          key === "serverPath" ? path.resolve("dist/cli/index.js") : "off",
      } as any);
      const watcherFactory = vi.mocked(
        vscode.workspace.createFileSystemWatcher,
      );
      watcherFactory.mockClear();
      createdClients.length = 0;
      try {
        activate({ subscriptions: [] } as any);
        await Promise.all([restartServer(), restartServer()]);
        expect(createdClients).toHaveLength(3);
        expect(createdClients[0].stopped).toBe(true);
        expect(createdClients[1].stopped).toBe(true);
        expect(createdClients[2].stopped).toBe(false);
        expect(
          watcherFactory.mock.results[1].value.dispose,
        ).toHaveBeenCalledOnce();
        expect(
          watcherFactory.mock.results[2].value.dispose,
        ).toHaveBeenCalledOnce();
        await deactivate();
        expect(
          watcherFactory.mock.results[3].value.dispose,
        ).toHaveBeenCalledOnce();
      } finally {
        await deactivate();
        config.mockReset().mockImplementation(
          () =>
            ({
              get: (_key: string, value?: any) => value ?? "funkscript",
            }) as any,
        );
      }
    });

    it("uses the nearest workspace compiler and respects explicit configuration", async () => {
      const { findWorkspaceServer, resolveServerPath } =
        await import("../editors/vscode/src/extension.js");
      const vscode = await import("vscode");
      const configuration = vi.mocked(vscode.workspace.getConfiguration);
      const getFolder = vi.mocked(vscode.workspace.getWorkspaceFolder);
      const directory = await fs.mkdtemp(
        path.join(os.tmpdir(), "funkscript-server-"),
      );
      try {
        const outer = path.join(directory, "node_modules/funkscript");
        const inner = path.join(directory, "nested/node_modules/funkscript");
        for (const dir of [outer, inner]) {
          await fs.mkdir(path.join(dir, "dist"), { recursive: true });
          await fs.writeFile(
            path.join(dir, "package.json"),
            JSON.stringify({ bin: { funkscript: "dist/cli.js" } }),
          );
          await fs.writeFile(path.join(dir, "dist/cli.js"), "");
        }
        expect(
          findWorkspaceServer(path.join(directory, "nested"), directory),
        ).toBe(path.join(inner, "dist/cli.js"));
        expect(
          findWorkspaceServer(path.join(directory, "other"), directory),
        ).toBe(path.join(outer, "dist/cli.js"));
        expect(findWorkspaceServer(os.tmpdir(), directory)).toBeUndefined();
        const doc = {
          fileName: path.join(directory, "nested/app.fun"),
          uri: {},
        } as any;
        getFolder.mockReturnValue({ uri: { fsPath: directory } } as any);
        configuration.mockReturnValue({
          get: () => "funkscript",
          inspect: () => ({ globalValue: "funkscript" }),
        } as any);
        expect(resolveServerPath(doc)).toBe("funkscript");
        configuration.mockReturnValue({
          get: () => "funkscript",
          inspect: () => ({ defaultValue: "funkscript" }),
        } as any);
        expect(resolveServerPath(doc)).toBe(path.join(inner, "dist/cli.js"));
      } finally {
        configuration.mockReset().mockImplementation(
          () =>
            ({
              get: (_key: string, value?: any) => value ?? "funkscript",
            }) as any,
        );
        getFolder.mockReset().mockReturnValue({} as any);
        await fs.rm(directory, { recursive: true, force: true });
      }
    });

    it("switches workspace compiler and restarts after dependency changes", async () => {
      const vscode = await import("vscode");
      const { activate, deactivate } =
        await import("../editors/vscode/src/extension.js");
      const directory = await fs.mkdtemp(
        path.join(os.tmpdir(), "funkscript-workspaces-"),
      );
      const configuration = vi.mocked(vscode.workspace.getConfiguration);
      const getFolder = vi.mocked(vscode.workspace.getWorkspaceFolder);
      const window = vscode.window as any;
      const previous = window.activeTextEditor;
      try {
        const docs = [];
        for (const name of ["one", "two"]) {
          const root = path.join(directory, name);
          const pkg = path.join(root, "node_modules/funkscript");
          await fs.mkdir(pkg, { recursive: true });
          await fs.writeFile(
            path.join(pkg, "package.json"),
            JSON.stringify({ bin: "cli.js" }),
          );
          await fs.writeFile(
            path.join(pkg, "cli.js"),
            "console.log('funkscript 1.0.0')",
          );
          docs.push({
            fileName: path.join(root, "app.fun"),
            languageId: "funkscript",
            uri: { fsPath: path.join(root, "app.fun"), scheme: "file" },
          });
        }
        getFolder.mockImplementation(
          (uri: any) =>
            ({
              uri: {
                fsPath: path.join(
                  directory,
                  uri.fsPath.includes("/one/") ? "one" : "two",
                ),
              },
            }) as any,
        );
        configuration.mockReturnValue({
          get: (key: string) => (key === "serverPath" ? "funkscript" : "off"),
          inspect: () => ({ defaultValue: "funkscript" }),
        } as any);
        window.activeTextEditor = { document: docs[0] };
        createdClients.length = 0;
        activate({ subscriptions: [] } as any);
        expect(createdClients[0].serverOptions.args[0]).toContain(
          "one/node_modules/funkscript/cli.js",
        );
        window.activeTextEditor = { document: docs[1] };
        workspaceEvents.get("activeEditor")!({ document: docs[1] });
        await vi.waitFor(() => expect(createdClients).toHaveLength(2));
        expect(createdClients[1].serverOptions.args[0]).toContain(
          "two/node_modules/funkscript/cli.js",
        );
        workspaceEvents.get("dependencyChange")!({
          fsPath: path.join(directory, "two/package-lock.json"),
        });
        await vi.waitFor(() => expect(createdClients).toHaveLength(3), {
          timeout: 5000,
        });
      } finally {
        await deactivate();
        window.activeTextEditor = previous;
        configuration.mockReset().mockImplementation(
          () =>
            ({
              get: (_key: string, value?: any) => value ?? "funkscript",
            }) as any,
        );
        getFolder.mockReset().mockReturnValue({} as any);
        await fs.rm(directory, { recursive: true, force: true });
      }
    });

    it("waits for a pending restart before deactivation", async () => {
      const vscode = await import("vscode");
      const { activate, restartServer, deactivate, getClient } =
        await import("../editors/vscode/src/extension.js");
      const config = vi.mocked(vscode.workspace.getConfiguration);
      config.mockReturnValue({
        get: (key: string) =>
          key === "serverPath" ? path.resolve("dist/cli/index.js") : "off",
      } as any);
      createdClients.length = 0;
      try {
        activate({ subscriptions: [] } as any);
        const restarting = restartServer();
        const stopping = deactivate();
        const lateRestart = restartServer();
        await Promise.all([restarting, stopping, lateRestart]);
        expect(getClient()).toBeUndefined();
        expect(createdClients).toHaveLength(2);
        expect(createdClients.every((item) => item.stopped)).toBe(true);
      } finally {
        await deactivate();
        config.mockReset().mockImplementation(
          () =>
            ({
              get: (_key: string, value?: any) => value ?? "funkscript",
            }) as any,
        );
      }
    });

    it("declares extension commands in package.json", async () => {
      const content = await fs.readFile(packageJsonPath, "utf-8");
      const pkg = JSON.parse(content);
      const commandIds = (pkg.contributes?.commands ?? []).map(
        (c: any) => c.command,
      );

      expect(commandIds).toContain("funkscript.checkFile");
      expect(commandIds).toContain("funkscript.formatFile");
      expect(commandIds).toContain("funkscript.restartServer");
      expect(commandIds).toContain("funkscript.openGeneratedTs");
    });

    it("registers recommended editor behavior (format on save and code actions) in configurationDefaults", async () => {
      const content = await fs.readFile(packageJsonPath, "utf-8");
      const pkg = JSON.parse(content);

      const funDefaults =
        pkg.contributes?.configurationDefaults?.["[funkscript]"];
      expect(funDefaults).toBeDefined();
      expect(funDefaults["editor.formatOnSave"]).toBe(true);
      expect(funDefaults["editor.defaultFormatter"]).toBe(
        "de-angelov.funkscript-vscode",
      );
      expect(funDefaults["editor.codeActionsOnSave"]).toBeDefined();

      const funxDefaults =
        pkg.contributes?.configurationDefaults?.["[funkscriptx]"];
      expect(funxDefaults).toBeDefined();
      expect(funxDefaults["editor.formatOnSave"]).toBe(true);
      expect(funxDefaults["editor.defaultFormatter"]).toBe(
        "de-angelov.funkscript-vscode",
      );
    });

    it("contributes settings for server path and trace logging", async () => {
      const content = await fs.readFile(packageJsonPath, "utf-8");
      const pkg = JSON.parse(content);
      const props = pkg.contributes?.configuration?.properties;

      expect(props?.["funkscript.serverPath"]).toBeDefined();
      expect(props?.["funkscript.trace.server"]).toBeDefined();
      expect(props?.["funkscript.trace.server"]?.enum).toEqual([
        "off",
        "messages",
        "verbose",
      ]);
    });

    it("contributes user snippets for function declarations, Effect blocks, schemas, tagged unions, and typed holes", async () => {
      const content = await fs.readFile(snippetsPath, "utf-8");
      const snippets = JSON.parse(content);

      // 1. Function declarations
      expect(snippets["Function Declaration (Block)"]).toBeDefined();
      const fnBody = Array.isArray(
        snippets["Function Declaration (Block)"].body,
      )
        ? snippets["Function Declaration (Block)"].body.join("\n")
        : snippets["Function Declaration (Block)"].body;
      expect(fnBody).toContain("=>");

      // 2. Effect blocks
      expect(snippets["Effect Block"]).toBeDefined();
      const effectBody = Array.isArray(snippets["Effect Block"].body)
        ? snippets["Effect Block"].body.join("\n")
        : snippets["Effect Block"].body;
      expect(effectBody).toContain("effect {");
      expect(effectBody).toContain("<-");

      // 3. Schemas
      expect(snippets["Schema Definition"]).toBeDefined();
      const schemaBody = Array.isArray(snippets["Schema Definition"].body)
        ? snippets["Schema Definition"].body.join("\n")
        : snippets["Schema Definition"].body;
      expect(schemaBody).toContain("schema");

      // 4. Tagged unions
      expect(snippets["Tagged Union Schema"]).toBeDefined();
      const unionBody = Array.isArray(snippets["Tagged Union Schema"].body)
        ? snippets["Tagged Union Schema"].body.join("\n")
        : snippets["Tagged Union Schema"].body;
      expect(unionBody).toContain("schema");
      expect(unionBody).toContain("|");

      // 5. Typed holes
      expect(snippets["Typed Hole"]).toBeDefined();
      expect(snippets["Typed Hole"].body).toBe("???");
      expect(snippets["Typed Hole with Message"]).toBeDefined();
      expect(snippets["Typed Hole with Message"].body).toContain("???");
    });

    it("registers commands and updates status bar during activation", async () => {
      const {
        activate,
        getStatusBarItem,
        getOutputChannel,
        updateStatusBar,
        ServerStatus,
      } = await import("../editors/vscode/src/extension.js");

      const subscriptions: any[] = [];
      const mockContext: any = { subscriptions };

      activate(mockContext);

      // Verify commands registered
      expect(registeredCommands.has("funkscript.checkFile")).toBe(true);
      expect(registeredCommands.has("funkscript.formatFile")).toBe(true);
      expect(registeredCommands.has("funkscript.restartServer")).toBe(true);
      expect(registeredCommands.has("funkscript.openGeneratedTs")).toBe(true);

      // Verify output channels created and subscribed
      const channel = getOutputChannel();
      expect(channel).toBeDefined();

      // Verify status bar item
      const statusBar = getStatusBarItem();
      expect(statusBar).toBeDefined();

      // Verify status transitions
      updateStatusBar(ServerStatus.Ready);
      expect(statusBar?.text).toContain("FunkScript");

      updateStatusBar(ServerStatus.Error, "Error occurred");
      expect(statusBar?.text).toContain("$(error)");
      expect(statusBar?.tooltip).toBe("Error occurred");
    });

    it("shows the configured server command and version in the status tooltip", async () => {
      const vscode = await import("vscode");
      const executable = path.resolve("dist/cli/index.js");
      const configuration = vi.mocked(vscode.workspace.getConfiguration);
      configuration.mockReturnValue({
        get: (key: string) => (key === "serverPath" ? executable : "off"),
      } as any);
      const { activate, deactivate } =
        await import("../editors/vscode/src/extension.js");
      activate({ subscriptions: [] } as any);
      try {
        await vi.waitFor(
          () => {
            expect(mockStatusBarItem.tooltip).toContain(
              `Command: ${executable}`,
            );
            expect(mockStatusBarItem.tooltip).toMatch(
              /funkscript \d+\.\d+\.\d+|version unavailable/,
            );
          },
          { timeout: 10000 },
        );
      } finally {
        await deactivate();
        configuration.mockReset().mockImplementation(
          () =>
            ({
              get: (_key: string, value?: any) => value ?? "funkscript",
            }) as any,
        );
      }
    });

    it("checks CLI availability and fails gracefully when CLI is missing", async () => {
      const {
        checkCliAvailability,
        checkCurrentFile,
        formatCurrentFile,
        restartServer,
        openGeneratedTypeScript,
      } = await import("../editors/vscode/src/extension.js");

      const notFound = await checkCliAvailability(
        "funkscript-nonexistent-binary-12345",
      );
      expect(notFound).toBe(false);

      // All commands should execute gracefully without uncaught rejection when CLI or file is missing
      await expect(checkCurrentFile()).resolves.not.toThrow();
      await expect(formatCurrentFile()).resolves.not.toThrow();
      await expect(restartServer()).resolves.not.toThrow();
      await expect(openGeneratedTypeScript()).resolves.not.toThrow();
    });

    it("synchronizes open TypeScript buffers for cross-language rename", async () => {
      const { activate, getClient, deactivate } =
        await import("../editors/vscode/src/extension.js");
      let text = 'import { value } from "./lib.js";';
      const doc = {
        fileName: "/project/app.ts",
        languageId: "typescript",
        version: 1,
        uri: { scheme: "file", toString: () => "file:///project/app.ts" },
        getText: () => text,
      };
      openDocuments.push(doc);
      activate({ subscriptions: [] } as any);
      await vi.waitFor(() =>
        expect((getClient() as any).sendNotification).toHaveBeenCalledWith(
          "funkscript/interopDocument",
          expect.objectContaining({
            kind: "upsert",
            textDocument: expect.objectContaining({ text }),
          }),
        ),
      );
      text = "const unsaved = 1;";
      doc.version = 2;
      workspaceEvents.get("change")!({ document: doc });
      expect((getClient() as any).sendNotification).toHaveBeenLastCalledWith(
        "funkscript/interopDocument",
        expect.objectContaining({
          textDocument: expect.objectContaining({ text, version: 2 }),
        }),
      );
      workspaceEvents.get("close")!(doc);
      expect((getClient() as any).sendNotification).toHaveBeenLastCalledWith(
        "funkscript/interopDocument",
        { kind: "close", uri: "file:///project/app.ts" },
      );
      openDocuments.splice(0);
      await deactivate();
    });
  });
});
