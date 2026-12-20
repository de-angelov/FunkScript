import { basicSetup, EditorView } from "codemirror";
import { Compartment, EditorState } from "@codemirror/state";
import { keymap } from "@codemirror/view";
import { javascript } from "@codemirror/lang-javascript";
import { oneDark } from "@codemirror/theme-one-dark";
import { lintGutter, setDiagnostics, type Diagnostic } from "@codemirror/lint";
import {
  compileFunkScript,
  formatFunkScript,
  FUNKSCRIPT_VERSION,
} from "./funkscript-browser.js";
import { funkscriptLanguage } from "./funkscript-lang.js";
import { PLAYGROUND_EXAMPLES } from "./playground-examples.js";

const lightTheme = EditorView.theme(
  {
    "&": {
      backgroundColor: "#fdf7f0",
      color: "#2a1b3d",
    },
    ".cm-gutters": {
      backgroundColor: "#f1e8ee",
      color: "#6f6280",
      borderRight: "1px solid #dccfe0",
    },
    ".cm-activeLine": {
      backgroundColor: "rgba(126, 54, 178, 0.06)",
    },
    ".cm-activeLineGutter": {
      backgroundColor: "rgba(126, 54, 178, 0.1)",
    },
  },
  { dark: false },
);

const sharedLayoutTheme = EditorView.theme({
  "&": {
    height: "100%",
    fontSize: "14px",
  },
  ".cm-scroller": {
    overflow: "auto",
    fontFamily:
      'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
  },
});

function isDarkTheme(): boolean {
  return document.documentElement.dataset.theme !== "light";
}

function encodeShareState(code: string, jsx: boolean): string {
  const bytes = new TextEncoder().encode(JSON.stringify({ code, jsx }));
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function decodeShareState(hash: string): { code: string; jsx: boolean } | null {
  if (!hash.startsWith("#code=")) return null;
  try {
    const raw = hash.slice("#code=".length);
    const padded =
      raw.replace(/-/g, "+").replace(/_/g, "/") +
      "===".slice((raw.length + 3) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as {
      code?: unknown;
      jsx?: unknown;
    };
    if (typeof parsed.code === "string") {
      return { code: parsed.code, jsx: Boolean(parsed.jsx) };
    }
    return null;
  } catch {
    return null;
  }
}

function lineColToOffset(
  doc: EditorState["doc"],
  line?: number,
  column?: number,
): { from: number; to: number } {
  if (!line || line < 1 || line > doc.lines) {
    return { from: 0, to: Math.min(doc.length, 1) };
  }
  const lineInfo = doc.line(line);
  const colOffset = Math.max(0, (column ?? 1) - 1);
  const from = Math.min(lineInfo.from + colOffset, lineInfo.to);
  const to = Math.min(Math.max(from + 1, from), lineInfo.to);
  return { from, to };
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
  const copyButton = root.querySelector<HTMLButtonElement>("[data-pg-copy]");
  const shareButton = root.querySelector<HTMLButtonElement>("[data-pg-share]");
  const statusEl = root.querySelector<HTMLElement>("[data-pg-status]");
  const diagnosticEl = root.querySelector<HTMLElement>("[data-pg-diagnostic]");
  const outputExtEl = root.querySelector<HTMLElement>("[data-pg-output-ext]");
  const inputExtEl = root.querySelector<HTMLElement>("[data-pg-input-ext]");
  const versionEl = root.querySelector<HTMLElement>("[data-pg-version]");

  if (!inputMount || !outputMount) return;

  if (versionEl) {
    versionEl.textContent = `v${FUNKSCRIPT_VERSION}`;
  }

  const shared = decodeShareState(window.location.hash);
  const initialExample = PLAYGROUND_EXAMPLES[0]!;
  let isJsx = shared ? shared.jsx : initialExample.jsx;
  const initialCode = shared ? shared.code : initialExample.code;

  if (exampleSelect) {
    exampleSelect.innerHTML = "";
    for (const ex of PLAYGROUND_EXAMPLES) {
      const opt = document.createElement("option");
      opt.value = ex.id;
      opt.textContent = ex.label;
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

  const inputThemeCompartment = new Compartment();
  const outputThemeCompartment = new Compartment();

  const currentThemeExt = () => (isDarkTheme() ? oneDark : lightTheme);

  let latestTs = "";

  const outputView = new EditorView({
    state: EditorState.create({
      doc: "",
      extensions: [
        basicSetup,
        EditorState.readOnly.of(true),
        EditorView.editable.of(false),
        javascript({ typescript: true, jsx: true }),
        sharedLayoutTheme,
        outputThemeCompartment.of(currentThemeExt()),
      ],
    }),
    parent: outputMount,
  });

  let compileTimer: number | undefined;

  const updateModeUI = () => {
    if (modeButton) {
      modeButton.textContent = isJsx ? ".funx (JSX)" : ".fun";
      modeButton.setAttribute("aria-pressed", String(isJsx));
    }
    if (inputExtEl)
      inputExtEl.textContent = isJsx ? "playground.funx" : "playground.fun";
    if (outputExtEl)
      outputExtEl.textContent = isJsx ? "playground.tsx" : "playground.ts";
  };

  const runCompile = () => {
    const source = inputView.state.doc.toString();
    const start = performance.now();
    const result = compileFunkScript(source, {
      jsx: isJsx,
      modularEffectImports: Boolean(modularCheckbox?.checked),
    });
    const elapsed = (performance.now() - start).toFixed(1);

    if (result.ok) {
      latestTs = result.typescript;
      outputView.dispatch({
        changes: {
          from: 0,
          to: outputView.state.doc.length,
          insert: result.typescript,
        },
      });
      inputView.dispatch(setDiagnostics(inputView.state, []));
      if (statusEl) {
        statusEl.textContent = `Compiled in ${elapsed} ms`;
        statusEl.dataset.state = "ok";
      }
      if (diagnosticEl) {
        diagnosticEl.hidden = true;
        diagnosticEl.textContent = "";
      }
    } else {
      const { from, to } = lineColToOffset(
        inputView.state.doc,
        result.error.line,
        result.error.column,
      );
      const diagnostics: Diagnostic[] = [
        {
          from,
          to,
          severity: "error",
          message: result.error.message,
        },
      ];
      inputView.dispatch(setDiagnostics(inputView.state, diagnostics));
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

  const scheduleCompile = () => {
    if (compileTimer !== undefined) window.clearTimeout(compileTimer);
    compileTimer = window.setTimeout(runCompile, 90);
  };

  const runFormat = () => {
    const source = inputView.state.doc.toString();
    const res = formatFunkScript(source, { jsx: isJsx });
    if (res.ok) {
      if (res.formatted !== source) {
        inputView.dispatch({
          changes: {
            from: 0,
            to: inputView.state.doc.length,
            insert: res.formatted,
          },
        });
      }
      runCompile();
    } else if (diagnosticEl && statusEl) {
      statusEl.textContent = `Format error`;
      statusEl.dataset.state = "error";
      diagnosticEl.hidden = false;
      diagnosticEl.textContent = res.error.formatted;
    }
  };

  const inputView = new EditorView({
    state: EditorState.create({
      doc: initialCode,
      extensions: [
        basicSetup,
        lintGutter(),
        funkscriptLanguage,
        keymap.of([
          {
            key: "Mod-Shift-f",
            run: () => {
              runFormat();
              return true;
            },
          },
        ]),
        sharedLayoutTheme,
        inputThemeCompartment.of(currentThemeExt()),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            scheduleCompile();
          }
        }),
      ],
    }),
    parent: inputMount,
  });

  exampleSelect?.addEventListener("change", () => {
    const selected = PLAYGROUND_EXAMPLES.find(
      (ex) => ex.id === exampleSelect.value,
    );
    if (!selected) return;
    isJsx = selected.jsx;
    updateModeUI();
    inputView.dispatch({
      changes: {
        from: 0,
        to: inputView.state.doc.length,
        insert: selected.code,
      },
    });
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
    if (!latestTs) return;
    try {
      await navigator.clipboard.writeText(latestTs);
      const prev = copyButton.textContent;
      copyButton.textContent = "Copied!";
      window.setTimeout(() => {
        copyButton.textContent = prev;
      }, 1400);
    } catch {
      // Clipboard may be unavailable in non-secure contexts.
    }
  });

  shareButton?.addEventListener("click", async () => {
    const encoded = encodeShareState(inputView.state.doc.toString(), isJsx);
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
    const theme = currentThemeExt();
    inputView.dispatch({
      effects: inputThemeCompartment.reconfigure(theme),
    });
    outputView.dispatch({
      effects: outputThemeCompartment.reconfigure(theme),
    });
  });
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });

  updateModeUI();
  runCompile();
}
