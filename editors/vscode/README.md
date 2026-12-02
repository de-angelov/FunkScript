# FunkScript for VS Code

The extension provides language support and formatting for `.fun` and `.funx`
files through the FunkScript language server.

Syntax highlighting works with your selected VS Code theme. To use the bundled
operator colors, select **FunkScript Dark** with **Preferences: Color Theme**.

While editing a function call, signature help displays parameter types,
overloads, and the active argument. Use VS Code's **Trigger Parameter Hints**
command to reopen it.

The extension enables format-on-save (`editor.formatOnSave: true`), sets `de-angelov.funkscript-vscode` as the default formatter, enables `source.fixAll` on save, and disables inlay hints (`editor.inlayHints.enabled: "off"`) by default for `[funscript]` and `[funscriptx]`. You can override these defaults in your VS Code `settings.json`, for example:

```json
{
  "[funscript]": {
    "editor.formatOnSave": true
  },
  "[funscriptx]": {
    "editor.formatOnSave": true
  }
}
```

## Commands

- **FunkScript: Check Current File** (`funscript.checkFile`)
- **FunkScript: Format Current File** (`funscript.formatFile`)
- **FunkScript: Restart Language Server** (`funscript.restartServer`)
- **FunkScript: Open Generated TypeScript** (`funscript.openGeneratedTs`)

## Settings

- `funscript.serverPath` (default `"funkscript"`): Path to the `funkscript` executable for the LSP server and commands.
- `funscript.trace.server` (`"off"` | `"messages"` | `"verbose"`, default `"off"`): Traces communication between VS Code and the FunkScript language server.

Install the FunkScript CLI separately and make it available on your PATH:

```sh
npm install -g funkscript
```

The extension uses the FunkScript package installed nearest the active `.fun`
or `.funx` file within its workspace, falling back to `funkscript` on PATH.
An explicitly configured `funscript.serverPath` takes precedence. In a
multi-root workspace, the server follows the active FunkScript editor. Changes
to package manifests or lockfiles restart it so it can pick up updates.
Hover over the FunkScript status bar item to see the configured command and
server version; these details also appear in the FunkScript output channel.
