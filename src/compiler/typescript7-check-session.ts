import { statFingerprint } from "./disk-input.js";
import { realpathSync, statSync } from "node:fs";
import { serverFS, type FileSystemCallbacks } from "typescript71/fs";
import { API, type RawCompilerOptions } from "typescript71/sync";
import { isFileNotFoundError } from "../errors.js";
import { sourceFileExists } from "./modules/resolution.js";
import { TypeScript7Context } from "./typescript7-context.js";
import { probeCompilerOptions } from "./typescript7-probe.js";

type Observation = "kind" | "stat" | "realpath";
type ProjectKind = "diagnostics" | "optionalArguments";

export interface PreparedTypeScript7Project {
  api: API;
  context: TypeScript7Context;
  reusedSnapshot: boolean;
}

function readObservation(
  file: string,
  observation: Observation,
): string | undefined {
  try {
    if (observation === "realpath") return realpathSync.native(file);
    const stat = statSync(file, { bigint: true });
    if (observation === "kind")
      return stat.isDirectory()
        ? "directory"
        : stat.isFile()
          ? "file"
          : "other";
    return statFingerprint(stat);
  } catch (error) {
    if (isFileNotFoundError(error)) return "missing";
    // Let the native host handle filesystem errors. An unreadable observation
    // prevents reuse on the next check.
    if (error instanceof Error && "code" in error) return undefined;
    throw error;
  }
}

/** Retains native checking and probe projects for an editor project root. */
export class TypeScript7CheckSession {
  private readonly disk = new Map<
    Observation,
    Map<string, string | undefined>
  >();
  private api?: API | undefined;
  private readonly projects = new Map<
    ProjectKind,
    { key: string; context: TypeScript7Context }
  >();

  constructor(
    private readonly cwd: string,
    private readonly collectTiming: boolean,
  ) {}

  private observe(file: string, observation: Observation): string | undefined {
    let paths = this.disk.get(observation);
    if (!paths) {
      paths = new Map();
      this.disk.set(observation, paths);
    }
    if (!paths.has(file)) paths.set(file, readObservation(file, observation));
    return paths.get(file);
  }

  private diskChanged(): boolean {
    for (const [observation, paths] of this.disk)
      for (const [file, value] of paths)
        if (value === undefined || readObservation(file, observation) !== value)
          return true;
    return false;
  }

  private createApi(): API {
    // Record reads and negative resolution probes, including paths outside the
    // workspace. Let the native host perform the actual filesystem operations.
    const track =
      (observation: Observation) =>
      (file: string): typeof serverFS.useOS => {
        this.observe(file, observation);
        return serverFS.useOS;
      };
    const fs: FileSystemCallbacks = {
      directoryExists: track("kind"),
      fileExists: track("kind"),
      readFile: track("stat"),
      stat: track("stat"),
      getAccessibleEntries: track("stat"),
      realpath: track("realpath"),
      writeFile: serverFS.useOS,
      removeFile: serverFS.useOS,
    };
    return new API({ fs, collectTiming: this.collectTiming });
  }

  prepare(
    files: ReadonlyMap<string, string>,
    compilerOptions?: RawCompilerOptions,
  ): PreparedTypeScript7Project {
    return this.prepareProject("diagnostics", files, compilerOptions);
  }

  prepareOptionalArguments(
    files: ReadonlyMap<string, string>,
    source: string,
    filename: string,
  ): TypeScript7Context {
    return this.prepareProject(
      "optionalArguments",
      files,
      probeCompilerOptions(source, filename),
    ).context;
  }

  private prepareProject(
    kind: ProjectKind,
    files: ReadonlyMap<string, string>,
    compilerOptions?: RawCompilerOptions,
  ): PreparedTypeScript7Project {
    if (this.api && this.diskChanged()) this.close();
    const diagnostics = kind === "diagnostics";
    const projectKey = JSON.stringify([
      compilerOptions,
      [...files.keys()].sort(),
    ]);
    // Re-resolve when virtual modules appear or disappear, including an open file
    // becoming invalid and later compiling again.
    let project = this.projects.get(kind);
    if (project && project.key !== projectKey) {
      this.projects.delete(kind);
      project.context.close();
      project = undefined;
    }
    if (diagnostics && this.collectTiming) this.api?.resetTimingInfo();
    const api = (this.api ??= this.createApi());
    if (project) return { api, context: project.context, reusedSnapshot: true };
    try {
      const context = new TypeScript7Context({
        cwd: diagnostics ? this.cwd : process.cwd(),
        useProjectConfig: diagnostics,
        compilerOptions,
        api,
        fileExists: (file) => {
          const kind = this.observe(file, "kind");
          return kind === undefined ? sourceFileExists(file) : kind === "file";
        },
      });
      this.projects.set(kind, { key: projectKey, context });
      return { api, context, reusedSnapshot: false };
    } catch (error) {
      this.close();
      throw error;
    }
  }

  close(): void {
    const api = this.api;
    this.api = undefined;
    this.disk.clear();
    try {
      for (const { context } of this.projects.values()) context.close();
    } finally {
      this.projects.clear();
      api?.close();
    }
  }
}
