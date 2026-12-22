import { runProgram } from "./playground-runner.js";
import * as monaco from "monaco-editor";
import {
  compileFunkScript,
  formatFunkScript,
  FUNKSCRIPT_VERSION,
} from "./funkscript-browser.js";
import {
  ensureMonacoConfigured,
  registerFunkScriptSymbolHover,
} from "./monaco-funkscript.js";
import {
  PLAYGROUND_EXAMPLES,
  restorePresetSource,
} from "./playground-examples.js";
import {
  decodeShareState,
  encodeShareState,
  formatTokens,
} from "./playground-helpers.js";

const STORAGE_KEY = "funkscript-playground-v1";

export type OutputTab = "typescript" | "ast" | "tokens";

interface StoredPlaygroundState {
  exampleId?: string;
  code?: string;
  jsx: boolean;
  modular?: boolean;
}

function isDarkTheme(): boolean {
  return document.documentElement.dataset.theme !== "light";
}

function currentMonacoTheme(): string {
  return isDarkTheme() ? "funkscript-dark" : "funkscript-light";
}

function loadStoredState(): StoredPlaygroundState | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredPlaygroundState>;
    if (typeof parsed.code !== "string" && typeof parsed.exampleId !== "string")
      return null;
    return {
      exampleId:
        typeof parsed.exampleId === "string" ? parsed.exampleId : undefined,
      code: typeof parsed.code === "string" ? parsed.code : undefined,
      jsx: Boolean(parsed.jsx),
      modular: Boolean(parsed.modular),
    };
  } catch {
    return null;
  }
}

function saveStoredState(state: StoredPlaygroundState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota or privacy-mode storage errors.
  }
}

export function initPlayground(root: HTMLElement): void {
  const inputMount = root.querySelector<HTMLElement>("[data-pg-input]");
  const outputMount = root.querySelector<HTMLElement>("[data-pg-output]");
  const exampleSelect =
    root.querySelector<HTMLSelectElement>("[data-pg-examples]");
  const modeButton = root.querySelector<HTMLButtonElement>("[data-pg-mode]");
  const modularCheckbox =
    root.querySelector<HTMLInputElement>("[data-pg-modular]");
  const formatButton =
    root.querySelector<HTMLButtonElement>("[data-pg-format]");
  const resetButton = root.querySelector<HTMLButtonElement>("[data-pg-reset]");
  const copyButton = root.querySelector<HTMLButtonElement>("[data-pg-copy]");
  const downloadButton =
    root.querySelector<HTMLButtonElement>("[data-pg-download]");
  const shareButton = root.querySelector<HTMLButtonElement>("[data-pg-share]");
  const statusEl = root.querySelector<HTMLElement>("[data-pg-status]");
  const diagnosticEl = root.querySelector<HTMLElement>("[data-pg-diagnostic]");
  const outputExtEl = root.querySelector<HTMLElement>("[data-pg-output-ext]");
  const inputExtEl = root.querySelector<HTMLElement>("[data-pg-input-ext]");
  const versionEl = root.querySelector<HTMLElement>("[data-pg-version]");
  const tabButtons = Array.from(
    root.querySelectorAll<HTMLButtonElement>("[data-pg-tab]"),
  );

  if (!inputMount || !outputMount) return;

  const typesReady = ensureMonacoConfigured();

  if (versionEl) {
    versionEl.textContent = `v${FUNKSCRIPT_VERSION}`;
  }

  const shared = decodeShareState(window.location.hash);
  const initialUrl = new URL(window.location.href);
  const linkedExample = shared
    ? undefined
    : PLAYGROUND_EXAMPLES.find(
        (example) => example.id === initialUrl.searchParams.get("example"),
      );
  const stored = loadStoredState();
  const draft = shared ?? (linkedExample ? null : stored);
  const initialExample =
    linkedExample ??
    PLAYGROUND_EXAMPLES.find((ex) => ex.id === stored?.exampleId) ??
    PLAYGROUND_EXAMPLES[0]!;

  let isJsx = draft?.jsx ?? initialExample.jsx;
  const initialCode =
    shared?.code ??
    (draft?.code !== undefined
      ? restorePresetSource(initialExample, draft.code)
      : initialExample.code);
  if (!shared && modularCheckbox && stored?.modular !== undefined) {
    modularCheckbox.checked = stored.modular;
  }

  if (exampleSelect) {
    exampleSelect.innerHTML = "";
    for (const ex of PLAYGROUND_EXAMPLES) {
      const opt = document.createElement("option");
      opt.value = ex.id;
      opt.textContent = ex.label;
      if (!shared && ex.id === initialExample.id) opt.selected = true;
      exampleSelect.appendChild(opt);
    }
    if (shared) {
      const customOpt = document.createElement("option");
      customOpt.value = "__custom__";
      customOpt.textContent = "Shared snippet";
      customOpt.selected = true;
      exampleSelect.appendChild(customOpt);
    }
  }

  const inputModel = monaco.editor.createModel(initialCode, "funkscript");
  const tsModels = [".ts", ".tsx"].map((extension) =>
    monaco.editor.createModel(
      "",
      "typescript",
      monaco.Uri.parse(`file:///playground${extension}`),
    ),
  );
  const outputTypeScript = () => tsModels[isJsx ? 1 : 0]!;
  let hoverPositions:
    { version: number; offsets: ReadonlyMap<number, number> } | undefined;
  registerFunkScriptSymbolHover(inputModel, outputTypeScript, (offset) =>
    hoverPositions?.version === inputModel.getVersionId()
      ? hoverPositions.offsets.get(offset)
      : undefined,
  );
  const astModel = monaco.editor.createModel(
    "",
    "json",
    monaco.Uri.parse("file:///ast.json"),
  );
  const tokensModel = monaco.editor.createModel(
    "",
    "plaintext",
    monaco.Uri.parse("file:///tokens.txt"),
  );

  const sharedEditorOptions: monaco.editor.IStandaloneEditorConstructionOptions =
    {
      theme: currentMonacoTheme(),
      automaticLayout: true,
      minimap: { enabled: false },
      fontSize: 14,
      lineHeight: 22,
      tabSize: 2,
      insertSpaces: true,
      scrollBeyondLastLine: false,
      padding: { top: 10, bottom: 10 },
      smoothScrolling: true,
      cursorSmoothCaretAnimation: "on",
      renderLineHighlight: "line",
      fixedOverflowWidgets: true,
    };

  const inputEditor = monaco.editor.create(inputMount, {
    ...sharedEditorOptions,
    model: inputModel,
    quickSuggestions: true,
    hover: { enabled: "on", delay: 200 },
  });

  const outputEditor = monaco.editor.create(outputMount, {
    ...sharedEditorOptions,
    model: outputTypeScript(),
    readOnly: true,
    domReadOnly: true,
    hover: { enabled: "off", delay: 200 },
  });
  void typesReady.then(() =>
    outputEditor.updateOptions({ hover: { enabled: "on" } }),
  );

  let activeTab: OutputTab = "typescript";
  let latestTs = "";
  let latestAst = "";
  let latestTokens = "";
  let lastErrorLocation: { line?: number; column?: number } | null = null;

  const renderOutputTab = () => {
    if (activeTab === "typescript") {
      outputEditor.setModel(outputTypeScript());
    } else if (activeTab === "ast") {
      outputEditor.setModel(astModel);
    } else {
      outputEditor.setModel(tokensModel);
    }

    for (const btn of tabButtons) {
      const isActive = btn.dataset.pgTab === activeTab;
      btn.setAttribute("aria-selected", String(isActive));
      btn.classList.toggle("is-active", isActive);
    }
    if (outputExtEl) {
      outputExtEl.textContent =
        activeTab === "typescript"
          ? isJsx
            ? "playground.tsx"
            : "playground.ts"
          : activeTab === "ast"
            ? "ast.json"
            : "tokens.txt";
    }
  };

  let compileTimer: number | undefined;

  const updateModeUI = () => {
    if (modeButton) {
      modeButton.textContent = isJsx ? ".funx (JSX)" : ".fun";
      modeButton.setAttribute("aria-pressed", String(isJsx));
    }
    if (inputExtEl)
      inputExtEl.textContent = isJsx ? "playground.funx" : "playground.fun";
    if (outputExtEl && activeTab === "typescript") {
      outputExtEl.textContent = isJsx ? "playground.tsx" : "playground.ts";
    }
  };

  const persist = (code: string) => {
    if (linkedExample) {
      const url = new URL(window.location.href);
      if (url.searchParams.has("example")) {
        if (
          code === linkedExample.code &&
          isJsx === linkedExample.jsx &&
          exampleSelect?.value === linkedExample.id
        ) {
          return;
        }
        url.searchParams.delete("example");
        window.history.replaceState(null, "", url);
      }
    }
    const exampleId = exampleSelect?.value;
    const preset = PLAYGROUND_EXAMPLES.find(
      (example) => example.id === exampleId,
    );
    saveStoredState({
      exampleId,
      code: preset?.code === code ? undefined : code,
      jsx: isJsx,
      modular: Boolean(modularCheckbox?.checked),
    });
  };

  const setInputCode = (code: string) => {
    inputModel.setValue(code);
  };

  const runButton = root.querySelector<HTMLButtonElement>("[data-pg-run]")!;
  const consoleView = root.querySelector<HTMLElement>("[data-pg-console]")!;
  const runState = root.querySelector<HTMLElement>("[data-pg-run-state]")!;
  const stopButton = root.querySelector<HTMLButtonElement>("[data-pg-stop]")!;
  stopButton.addEventListener("click", () => stopRun?.());
  let stopRun: ReturnType<typeof runProgram> | undefined;
  const print = (kind: string, text: string) => {
    const line = document.createElement("div");
    line.dataset.kind = kind;
    line.textContent = text || " ";
    consoleView.append(line);
    consoleView.scrollTop = consoleView.scrollHeight;
  };
  root.querySelector("[data-pg-clear]")?.addEventListener("click", () => {
    consoleView.replaceChildren();
    if (!stopRun) runState.textContent = "Ready";
  });

  const runCompile = () => {
    const source = inputModel.getValue();
    persist(source);
    const start = performance.now();
    const result = compileFunkScript(source, {
      jsx: isJsx,
      modularEffectImports: Boolean(modularCheckbox?.checked),
      includeIdentifierOffsets: true,
    });
    const elapsed = (performance.now() - start).toFixed(1);

    if (result.ok) {
      lastErrorLocation = null;
      hoverPositions = result.identifierOffsets && {
        version: inputModel.getVersionId(),
        offsets: result.identifierOffsets,
      };
      latestTs = result.typescript;
      latestAst = JSON.stringify(result.ast, null, 2);
      latestTokens = formatTokens(result.tokens);

      const tsModel = outputTypeScript();
      if (tsModel.getValue() !== latestTs) tsModel.setValue(latestTs);
      if (astModel.getValue() !== latestAst) astModel.setValue(latestAst);
      if (tokensModel.getValue() !== latestTokens)
        tokensModel.setValue(latestTokens);
      renderOutputTab();

      monaco.editor.setModelMarkers(inputModel, "funkscript", []);

      if (statusEl) {
        statusEl.textContent = `Compiled in ${elapsed} ms`;
        statusEl.dataset.state = "ok";
      }
      if (diagnosticEl) {
        diagnosticEl.hidden = true;
        diagnosticEl.textContent = "";
      }
    } else {
      hoverPositions = undefined;
      latestTs = latestAst = latestTokens = "";
      for (const model of [...tsModels, astModel, tokensModel]) {
        if (model.getValue()) model.setValue("");
      }
      lastErrorLocation = {
        line: result.error.line,
        column: result.error.column,
      };
      const line = Math.min(
        Math.max(1, result.error.line ?? 1),
        inputModel.getLineCount(),
      );
      const lineLen = inputModel.getLineLength(line);
      const col = Math.min(Math.max(1, result.error.column ?? 1), lineLen + 1);
      const endCol = Math.min(col + 1, lineLen + 1);

      monaco.editor.setModelMarkers(inputModel, "funkscript", [
        {
          severity: monaco.MarkerSeverity.Error,
          message: result.error.message,
          startLineNumber: line,
          startColumn: col,
          endLineNumber: line,
          endColumn: Math.max(col, endCol),
        },
      ]);

      if (statusEl) {
        const loc =
          result.error.line !== undefined
            ? ` (line ${result.error.line}, col ${result.error.column ?? 1})`
            : "";
        statusEl.textContent = `${result.error.phase.toUpperCase()} error${loc}`;
        statusEl.dataset.state = "error";
      }
      if (diagnosticEl) {
        diagnosticEl.hidden = false;
        diagnosticEl.textContent = result.error.formatted;
      }
    }
  };

  const run = () => {
    if (stopRun) {
      stopRun();
      return;
    }
    consoleView.replaceChildren();
    consoleView.scrollIntoView({ block: "nearest" });
    const runnable = compileFunkScript(inputModel.getValue(), {
      jsx: isJsx,
      modularEffectImports: Boolean(modularCheckbox?.checked),
      guardAddition: true,
    });
    if (!runnable.ok) {
      print("error", runnable.error.formatted);
      runState.textContent = "Compile error";
      return;
    }
    runButton.textContent = "Stop";
    stopButton.hidden = false;
    runState.textContent = "Running…";
    stopRun = runProgram(runnable.typescript, isJsx, print, (status) => {
      stopRun = undefined;
      stopButton.hidden = true;
      runButton.textContent = "Run";
      runState.textContent = status;
      if (status === "Finished" && !consoleView.childElementCount)
        print("info", "No output.");
    });
  };
  runButton.addEventListener("click", run);
  inputEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, run);

  const scheduleCompile = () => {
    if (compileTimer !== undefined) window.clearTimeout(compileTimer);
    compileTimer = window.setTimeout(runCompile, 90);
  };

  const runFormat = () => {
    const source = inputModel.getValue();
    const res = formatFunkScript(source, { jsx: isJsx });
    if (res.ok) {
      if (res.formatted !== source) {
        inputEditor.pushUndoStop();
        inputEditor.executeEdits("funkscript-format", [
          {
            range: inputModel.getFullModelRange(),
            text: res.formatted,
          },
        ]);
        inputEditor.pushUndoStop();
      }
      runCompile();
    } else if (diagnosticEl && statusEl) {
      lastErrorLocation = {
        line: res.error.line,
        column: res.error.column,
      };
      statusEl.textContent = "Format error";
      statusEl.dataset.state = "error";
      diagnosticEl.hidden = false;
      diagnosticEl.textContent = res.error.formatted;
    }
  };

  inputModel.onDidChangeContent(() => {
    stopRun?.();
    if (consoleView.childElementCount) runState.textContent = "Previous run";
    scheduleCompile();
  });

  inputEditor.addCommand(
    monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyF,
    runFormat,
  );

  const jumpToError = () => {
    if (!lastErrorLocation) return;
    const line = Math.min(
      Math.max(1, lastErrorLocation.line ?? 1),
      inputModel.getLineCount(),
    );
    const col = Math.min(
      Math.max(1, lastErrorLocation.column ?? 1),
      inputModel.getLineLength(line) + 1,
    );
    inputEditor.setPosition({ lineNumber: line, column: col });
    inputEditor.revealPositionInCenter({ lineNumber: line, column: col });
    inputEditor.focus();
  };

  diagnosticEl?.addEventListener("click", jumpToError);
  statusEl?.addEventListener("click", jumpToError);

  for (const btn of tabButtons) {
    btn.addEventListener("click", () => {
      const tab = btn.dataset.pgTab as OutputTab | undefined;
      if (!tab) return;
      activeTab = tab;
      renderOutputTab();
    });
  }

  exampleSelect?.addEventListener("change", () => {
    const selected = PLAYGROUND_EXAMPLES.find(
      (ex) => ex.id === exampleSelect.value,
    );
    if (!selected) return;
    isJsx = selected.jsx;
    updateModeUI();
    if (window.location.hash.startsWith("#code=")) {
      window.history.replaceState(null, "", window.location.pathname);
    }
    setInputCode(selected.code);
    runCompile();
  });

  resetButton?.addEventListener("click", () => {
    const selected =
      PLAYGROUND_EXAMPLES.find((ex) => ex.id === exampleSelect?.value) ??
      PLAYGROUND_EXAMPLES[0]!;
    isJsx = selected.jsx;
    updateModeUI();
    if (window.location.hash.startsWith("#code=")) {
      window.history.replaceState(null, "", window.location.pathname);
    }
    setInputCode(selected.code);
    runCompile();
  });

  modeButton?.addEventListener("click", () => {
    isJsx = !isJsx;
    updateModeUI();
    runCompile();
  });

  modularCheckbox?.addEventListener("change", runCompile);
  formatButton?.addEventListener("click", runFormat);

  copyButton?.addEventListener("click", async () => {
    const text =
      activeTab === "typescript"
        ? latestTs
        : activeTab === "ast"
          ? latestAst
          : latestTokens;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      const prev = copyButton.textContent;
      copyButton.textContent = "Copied!";
      window.setTimeout(() => {
        copyButton.textContent = prev;
      }, 1400);
    } catch {
      // Clipboard may be unavailable in non-secure contexts.
    }
  });

  downloadButton?.addEventListener("click", () => {
    const text =
      activeTab === "typescript"
        ? latestTs
        : activeTab === "ast"
          ? latestAst
          : latestTokens;
    if (!text) return;
    const filename =
      activeTab === "typescript"
        ? isJsx
          ? "playground.tsx"
          : "playground.ts"
        : activeTab === "ast"
          ? "ast.json"
          : "tokens.txt";
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  });

  shareButton?.addEventListener("click", async () => {
    const encoded = encodeShareState(inputModel.getValue(), isJsx);
    const url = `${window.location.origin}${window.location.pathname}#code=${encoded}`;
    window.history.replaceState(null, "", `#code=${encoded}`);
    try {
      await navigator.clipboard.writeText(url);
      const prev = shareButton.textContent;
      shareButton.textContent = "Link copied!";
      window.setTimeout(() => {
        shareButton.textContent = prev;
      }, 1400);
    } catch {
      // Fallback: URL hash is still updated in address bar.
    }
  });

  const observer = new MutationObserver(() => {
    monaco.editor.setTheme(currentMonacoTheme());
  });
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });

  updateModeUI();
  runCompile();
}
