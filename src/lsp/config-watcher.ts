import { isExpectedFsAccessError } from "./workspace.js";
import { existsSync, watch as watchDirectory, type FSWatcher } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { isExpectedUriError, toErrorMessage } from "../errors.js";
import { type TextDocumentItem } from "vscode-languageserver/node";
import { loadProjectConfigForFile } from "../compiler/project-config.js";

export class ConfigWatcher {
  constructor(
    private readonly changed: () => void,
    private readonly warn: (message: string) => void,
  ) {}
  private readonly projectConfigWatchers = new Map<string, FSWatcher>();
  public sync(
    workspaceRoots: readonly string[],
    documents: Iterable<TextDocumentItem>,
  ): void {
    const directories = new Set(workspaceRoots);
    for (const document of documents) {
      try {
        const filename = fileURLToPath(document.uri);
        const workspaceRoot = workspaceRoots
          .filter((root) => {
            const rel = relative(root, filename);
            return (
              rel === "" ||
              (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel))
            );
          })
          .sort((a, b) => b.length - a.length)[0];
        const cwd = resolve(process.cwd());
        const cwdRelative = relative(cwd, filename);
        const watchRoot =
          workspaceRoot ??
          (cwdRelative === "" ||
          (cwdRelative !== ".." &&
            !cwdRelative.startsWith(`..${sep}`) &&
            !isAbsolute(cwdRelative))
            ? cwd
            : dirname(filename));
        let directory = dirname(filename);
        for (;;) {
          directories.add(directory);
          if (directory === watchRoot || dirname(directory) === directory)
            break;
          directory = dirname(directory);
        }
        const policyRoot = loadProjectConfigForFile(filename).root;
        if (existsSync(join(policyRoot, "funkscript.config.fun")))
          directories.add(policyRoot);
      } catch (error) {
        /* Non-file documents do not have project config files. */
        if (!isExpectedUriError(error)) throw error;
      }
    }

    for (const [directory, watcher] of this.projectConfigWatchers) {
      if (directories.has(directory)) continue;
      watcher.close();
      this.projectConfigWatchers.delete(directory);
    }
    for (const directory of directories) {
      if (this.projectConfigWatchers.has(directory) || !existsSync(directory))
        continue;
      try {
        const watcher = watchDirectory(directory, (_event, filename) => {
          if (filename?.toString() === "funkscript.config.fun") this.changed();
        });
        watcher.on("error", () => {
          watcher.close();
          this.projectConfigWatchers.delete(directory);
        });
        this.projectConfigWatchers.set(directory, watcher);
      } catch (error) {
        /* Some virtual or restricted workspaces cannot be watched. */
        if (!isExpectedFsAccessError(error)) {
          this.warn(`Failed to watch ${directory}: ${toErrorMessage(error)}`);
        }
      }
    }
  }

  public stop(): void {
    for (const watcher of this.projectConfigWatchers.values()) watcher.close();
    this.projectConfigWatchers.clear();
  }
}
