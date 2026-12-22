import * as monaco from "monaco-editor";
import typesUrl from "./generated/types.json.gz?url";

let typesReady: Promise<void> | undefined;

async function loadPlaygroundTypes(
  defaults: typeof monaco.typescript.typescriptDefaults,
): Promise<void> {
  const response = await fetch(typesUrl);
  if (!response.ok || !response.body) {
    throw new Error("Cannot load playground TypeScript declarations.");
  }
  const decoded = response.body.pipeThrough(new DecompressionStream("gzip"));
  const { paths, libs } = (await new Response(decoded).json()) as {
    paths: Record<string, string[]>;
    libs: Record<string, string>;
  };
  defaults.setCompilerOptions({ ...defaults.getCompilerOptions(), paths });
  defaults.setExtraLibs(
    Object.entries(libs).map(([filePath, content]) => ({ filePath, content })),
  );
}

export function registerFunkScriptSymbolHover(
  source: monaco.editor.ITextModel,
  getOutputModel: () => monaco.editor.ITextModel,
  getOutputOffset: (sourceOffset: number) => number | undefined,
): void {
  const provider = monaco.languages.registerHoverProvider("funkscript", {
    async provideHover(model, position, token) {
      const output = getOutputModel();
      if (model !== source || output.isDisposed()) return null;
      const word = model.getWordAtPosition(position);
      if (!word) return null;
      const start = {
        lineNumber: position.lineNumber,
        column: word.startColumn,
      };
      const offset = getOutputOffset(model.getOffsetAt(start));
      if (offset === undefined) return null;

      const sourceVersion = model.getVersionId();
      const outputVersion = output.getVersionId();
      try {
        await typesReady;
        if (token.isCancellationRequested || output.isDisposed()) return null;
        const getWorker = await monaco.typescript.getTypeScriptWorker();
        const worker = await getWorker(output.uri);
        const info:
          | {
              displayParts?: { text: string }[];
              documentation?: { text: string }[];
            }
          | undefined = await worker.getQuickInfoAtPosition(
          output.uri.toString(),
          offset,
        );
        if (
          token.isCancellationRequested ||
          model.isDisposed() ||
          output.isDisposed() ||
          output !== getOutputModel() ||
          model.getVersionId() !== sourceVersion ||
          output.getVersionId() !== outputVersion
        )
          return null;

        const signature = info?.displayParts?.map((part) => part.text).join("");
        if (!signature) return null;
        const documentation = info?.documentation
          ?.map((part) => part.text)
          .join("");
        return {
          range: new monaco.Range(
            start.lineNumber,
            start.column,
            start.lineNumber,
            word.endColumn,
          ),
          contents: [
            { value: `\`\`\`typescript\n${signature}\n\`\`\`` },
            ...(documentation ? [{ value: documentation }] : []),
          ],
        };
      } catch {
        return null;
      }
    },
  });
  source.onWillDispose(() => provider.dispose());
}

const HOVER_DOCS: Record<string, { signature: string; doc: string }> = {
  schema: {
    signature: "schema Name = { ... } | Variant(...)",
    doc: "Declares an immutable record schema or tagged-union algebraic data type backed by Effect `Schema` / `Data.TaggedEnum`.",
  },
  error: {
    signature: "error Name = { ... }",
    doc: "Declares a typed, tagged Effect error (`Schema.TaggedError`) that can be failed with `Effect.fail(...)` and matched in `catch`.",
  },
  service: {
    signature: "service Name = { ... }",
    doc: "Declares an Effect service tag (`Context.Service`) with typed capability methods.",
  },
  effect: {
    signature: "effect { x <- expr; => result }",
    doc: "Effect `do`-notation block. Bind Effect results with `<-` and return the final value with `=>`.",
  },
  par: {
    signature: "par { a <- expr1; b <- expr2; => ... }",
    doc: "Concurrent Effect block (`Effect.all(..., { concurrency: 'unbounded' })`).",
  },
  match: {
    signature: "match value | Pattern => result",
    doc: "Exhaustive pattern matching lowered to `ts-pattern`. Supports guards with `when`.",
  },
  when: {
    signature: "| Pattern when cond => expr",
    doc: "Guard clause inside a `match` arm (or early-return guard when enabled).",
  },
  ts: {
    signature: "ts { ... }",
    doc: "Raw TypeScript escape block for interop declarations or host code.",
  },
  "|>": {
    signature: "value |> stage",
    doc: "Data-last pipeline operator (`pipe(value, stage)`). Bare stages like `map` or `trim` resolve via companion modules when the input type is known.",
  },
  "<-": {
    signature: "name <- effectExpr",
    doc: "Monadic bind inside an `effect { ... }` or `par { ... }` block.",
  },
  "=>": {
    signature: "(args) => expr  |  => returnValue",
    doc: "Function/arm arrow, or explicit final return inside a multi-statement block or `effect` block.",
  },
  "#=": {
    signature: "a #= b",
    doc: "Structural equality check.",
  },
  String: {
    signature: "String -> string",
    doc: "FunkScript string type (compiles to TypeScript `string`).",
  },
  Number: {
    signature: "Number -> number",
    doc: "FunkScript number type (compiles to TypeScript `number`).",
  },
  Boolean: {
    signature: "Boolean -> boolean",
    doc: "FunkScript boolean type (compiles to TypeScript `boolean`).",
  },
  Array: {
    signature: "Array<T> -> readonly T[]",
    doc: "Immutable array type.",
  },
  Option: {
    signature: "Option<T>",
    doc: "Effect `Option` (`some(v)` / `none()`).",
  },
  Effect: {
    signature: "Effect<A, E, R>",
    doc: "Effect computation producing `A`, failing with `E`, requiring `R`.",
  },
};

export function ensureMonacoConfigured(): Promise<void> {
  if (typesReady) return typesReady;

  (globalThis as { MonacoEnvironment?: unknown }).MonacoEnvironment = {
    getWorker(_moduleId: string, label: string) {
      if (label === "json") {
        return new Worker(
          new URL(
            "../../node_modules/monaco-editor/esm/vs/language/json/json.worker.js",
            import.meta.url,
          ),
          { type: "module" },
        );
      }
      if (label === "typescript" || label === "javascript") {
        return new Worker(
          new URL(
            "../../node_modules/monaco-editor/esm/vs/language/typescript/ts.worker.js",
            import.meta.url,
          ),
          { type: "module" },
        );
      }
      return new Worker(
        new URL(
          "../../node_modules/monaco-editor/esm/vs/editor/editor.worker.js",
          import.meta.url,
        ),
        { type: "module" },
      );
    },
  };

  const tsApi = monaco.typescript;
  tsApi.typescriptDefaults.setCompilerOptions({
    target: tsApi.ScriptTarget.ESNext,
    module: tsApi.ModuleKind.ESNext,
    moduleResolution: tsApi.ModuleResolutionKind.NodeJs,
    jsx: tsApi.JsxEmit.ReactJSX,
    strict: true,
    skipLibCheck: true,
    allowNonTsExtensions: true,
  });

  tsApi.typescriptDefaults.setDiagnosticsOptions({
    noSemanticValidation: false,
    noSyntaxValidation: false,
    // The browser only has declarations for packages shipped with the playground.
    diagnosticCodesToIgnore: [2307, 2792],
  });
  typesReady = loadPlaygroundTypes(tsApi.typescriptDefaults).catch((error) =>
    console.warn("Playground type declarations could not be loaded.", error),
  );

  monaco.languages.register({
    id: "funkscript",
    extensions: [".fun", ".funx"],
    aliases: ["FunkScript", "funkscript"],
  });

  monaco.languages.setLanguageConfiguration("funkscript", {
    comments: {
      lineComment: "//",
      blockComment: ["/*", "*/"],
    },
    brackets: [
      ["{", "}"],
      ["[", "]"],
      ["(", ")"],
    ],
    autoClosingPairs: [
      { open: "{", close: "}" },
      { open: "[", close: "]" },
      { open: "(", close: ")" },
      { open: '"', close: '"' },
      { open: "'", close: "'" },
      { open: "`", close: "`" },
    ],
    surroundingPairs: [
      { open: "{", close: "}" },
      { open: "[", close: "]" },
      { open: "(", close: ")" },
      { open: '"', close: '"' },
      { open: "'", close: "'" },
      { open: "`", close: "`" },
    ],
    indentationRules: {
      increaseIndentPattern: /(?:=>|\{|\(|\[|\|)\s*$/,
      decreaseIndentPattern: /^\s*[}\])]/,
    },
  });

  monaco.languages.setMonarchTokensProvider("funkscript", {
    keywords: [
      "import",
      "export",
      "from",
      "as",
      "schema",
      "error",
      "service",
      "effect",
      "par",
      "match",
      "when",
      "if",
      "else",
      "for",
      "in",
      "do",
      "try",
      "catch",
      "finally",
      "return",
      "throw",
      "type",
      "ts",
      "and",
      "or",
      "not",
      "is",
      "with",
    ],
    atoms: ["true", "false", "null", "undefined", "none", "some", "ok", "fail"],
    tokenizer: {
      root: [
        [/[ \t\r\n]+/, "white"],
        [/\/\/.*$/, "comment"],
        [/\/\*/, "comment", "@comment"],
        [/r"[^"]*"/, "string"],
        [/r'[^']*'/, "string"],
        [/"([^"\\]|\\.)*$/, "string.invalid"],
        [/'([^'\\]|\\.)*$/, "string.invalid"],
        [/"/, "string", "@stringDouble"],
        [/'/, "string", "@stringSingle"],
        [/`/, "string", "@stringBacktick"],
        [/0[xX][\da-fA-F_]+/, "number.hex"],
        [/0[bB][01_]+/, "number.binary"],
        [/0[oO][0-7_]+/, "number.octal"],
        [/\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?/, "number"],
        [/\|>|=>|<-|#=|::|\.\.\.|\?\?|<=|>=|==|!=|&&|\|\|/, "operator"],
        [/[+\-*/%=<>!&|^~?:]/, "operator"],
        [/[{}()\[\]]/, "@brackets"],
        [/[A-Z][\w$]*/, "type.identifier"],
        [
          /[a-z_$][\w$]*/,
          {
            cases: {
              "@keywords": "keyword",
              "@atoms": "constant",
              "@default": "identifier",
            },
          },
        ],
      ],
      comment: [
        [/[^/*]+/, "comment"],
        [/\*\//, "comment", "@pop"],
        [/[/*]/, "comment"],
      ],
      stringDouble: [
        [/[^\\"]+/, "string"],
        [/\\./, "string.escape"],
        [/"/, "string", "@pop"],
      ],
      stringSingle: [
        [/[^\\']+/, "string"],
        [/\\./, "string.escape"],
        [/'/, "string", "@pop"],
      ],
      stringBacktick: [
        [/[^\\`]+/, "string"],
        [/\\./, "string.escape"],
        [/`/, "string", "@pop"],
      ],
    },
  });

  monaco.languages.registerHoverProvider("funkscript", {
    provideHover(model, position) {
      const word = model.getWordAtPosition(position);
      const line = model.getLineContent(position.lineNumber);

      // Check two-char operators around cursor if not on an identifier
      let key = word?.word ?? "";
      let range: monaco.IRange | undefined = word
        ? {
            startLineNumber: position.lineNumber,
            endLineNumber: position.lineNumber,
            startColumn: word.startColumn,
            endColumn: word.endColumn,
          }
        : undefined;

      if (!key) {
        const col0 = position.column - 1;
        for (const op of ["|>", "<-", "=>", "#="]) {
          const idx = line.indexOf(op, Math.max(0, col0 - 1));
          if (idx !== -1 && col0 >= idx && col0 <= idx + op.length) {
            key = op;
            range = {
              startLineNumber: position.lineNumber,
              endLineNumber: position.lineNumber,
              startColumn: idx + 1,
              endColumn: idx + 1 + op.length,
            };
            break;
          }
        }
      }

      if (!Object.hasOwn(HOVER_DOCS, key)) return null;
      const info = HOVER_DOCS[key];

      return {
        range,
        contents: [
          { value: `\`\`\`funkscript\n${info.signature}\n\`\`\`` },
          { value: info.doc },
        ],
      };
    },
  });

  monaco.languages.registerCompletionItemProvider("funkscript", {
    provideCompletionItems(model, position) {
      const word = model.getWordUntilPosition(position);
      const range: monaco.IRange = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn,
      };
      const items: monaco.languages.CompletionItem[] = [
        {
          label: "schema",
          kind: monaco.languages.CompletionItemKind.Snippet,
          insertText: "schema ${1:Name} = {\n  ${2:field}: ${3:String}\n}",
          insertTextRules:
            monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          documentation: "Declare a FunkScript record schema",
          range,
        },
        {
          label: "effect",
          kind: monaco.languages.CompletionItemKind.Snippet,
          insertText: "effect {\n  ${1:x} <- ${2:expr}\n  => ${3:x}\n}",
          insertTextRules:
            monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          documentation: "Effect do-notation block",
          range,
        },
        {
          label: "match",
          kind: monaco.languages.CompletionItemKind.Snippet,
          insertText: "match ${1:value}\n  | ${2:Pattern} => ${3:result}",
          insertTextRules:
            monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          documentation: "Pattern match expression",
          range,
        },
        {
          label: "error",
          kind: monaco.languages.CompletionItemKind.Snippet,
          insertText: "error ${1:MyError} = {\n  ${2:message}: String\n}",
          insertTextRules:
            monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          documentation: "Declare a typed Effect error",
          range,
        },
        ...Object.keys(HOVER_DOCS).map((kw) => ({
          label: kw,
          kind: monaco.languages.CompletionItemKind.Keyword,
          insertText: kw,
          documentation: HOVER_DOCS[kw]!.doc,
          range,
        })),
      ];
      return { suggestions: items };
    },
  });

  monaco.editor.defineTheme("funkscript-dark", {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "keyword", foreground: "f55574", fontStyle: "bold" },
      { token: "type.identifier", foreground: "4fbcbc" },
      { token: "operator", foreground: "fe9037" },
      { token: "string", foreground: "fecd2b" },
      { token: "number", foreground: "eb438a" },
      { token: "comment", foreground: "8e82a0", fontStyle: "italic" },
    ],
    colors: {
      "editor.background": "#1c1433",
      "editor.foreground": "#fdf7f0",
      "editorLineNumber.foreground": "#8e82a0",
      "editor.lineHighlightBackground": "#2a2047",
    },
  });

  monaco.editor.defineTheme("funkscript-light", {
    base: "vs",
    inherit: true,
    rules: [
      { token: "keyword", foreground: "7e36b2", fontStyle: "bold" },
      { token: "type.identifier", foreground: "145c5c" },
      { token: "operator", foreground: "c25400" },
      { token: "string", foreground: "8a4f00" },
      { token: "number", foreground: "eb438a" },
      { token: "comment", foreground: "6f6280", fontStyle: "italic" },
    ],
    colors: {
      "editor.background": "#fdf7f0",
      "editor.foreground": "#2a1b3d",
      "editorLineNumber.foreground": "#6f6280",
      "editor.lineHighlightBackground": "#f1e8ee",
    },
  });

  return typesReady;
}
