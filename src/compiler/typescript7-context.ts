import * as path from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { ScriptTarget } from "typescript71/ast";
import { createFileSystemLayer } from "typescript71/fs";
import {
  API,
  JsxEmit,
  ModuleKind,
  ModuleResolutionKind,
  type Checker,
  type ModuleResolutionEntry,
  type ModuleResolver,
  type Program,
  type RawCompilerOptions,
  type Snapshot,
  type SyntheticProjectId,
} from "typescript71/sync";
import {
  resolveVirtualFunModule,
  sourceFileExists,
} from "./modules/resolution.js";
import { isBunRuntime } from "../bun-env.js";

const RELATIVE_SPECIFIER_RE =
  /(?:from\s+|import\s*\(\s*|import\s+|require\s*\(\s*)["'](\.[^"']+)["']/g;

function extractRelativeSpecifiers(source: string): string[] {
  const result: string[] = [];
  RELATIVE_SPECIFIER_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = RELATIVE_SPECIFIER_RE.exec(source)) !== null) {
    if (match[1]) result.push(match[1]);
  }
  return result;
}

const LOCAL_TS_EXTENSIONS = [
  "",
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".d.ts",
  ".d.mts",
  ".d.cts",
];

function resolveLocalDiskTsFile(
  containingDirectory: string,
  specifier: string,
  fileExists: (file: string) => boolean,
): string | undefined {
  const requested = path.resolve(containingDirectory, specifier);
  const stem = requested
    .replace(/\.jsx?$/, "")
    .replace(/\.mjs$/, "")
    .replace(/\.cjs$/, "");
  for (const ext of LOCAL_TS_EXTENSIONS) {
    const candidate = ext === "" ? requested : `${stem}${ext}`;
    if (/\.(?:ts|tsx|mts|cts)$/.test(candidate) && fileExists(candidate)) {
      return candidate;
    }
  }
  if (!/\.[^/\\.]+$/.test(requested)) {
    for (const indexName of ["index.ts", "index.tsx", "index.d.ts"]) {
      const candidate = path.join(requested, indexName);
      if (fileExists(candidate)) return candidate;
    }
  }
  return undefined;
}

/** Experimental native TypeScript project. Files are generated in memory. */
export class TypeScript7Context {
  private readonly api: API;
  private readonly ownsApi: boolean;
  private defaultResolver?: ModuleResolver | undefined;
  private resolver?: ModuleResolver | undefined;
  private resolverKey?: string | undefined;
  private readonly fileExists: (file: string) => boolean;
  private readonly cwd: string;
  private readonly options: RawCompilerOptions;
  private readonly dependencySources: ReadonlyMap<string, string>;
  private snapshot?: Snapshot | undefined;
  private programId?: SyntheticProjectId | undefined;
  private files = new Map<string, string>();
  private closed = false;

  constructor(
    settings: {
      cwd?: string | undefined;
      compilerOptions?: RawCompilerOptions | undefined;
      useProjectConfig?: boolean | undefined;
      api?: API | undefined;
      fileExists?: ((file: string) => boolean) | undefined;
      dependencySources?: ReadonlyMap<string, string> | undefined;
    } = {},
  ) {
    if (isBunRuntime() && !process.env.FUNKSCRIPT_BUN_PRELOADED)
      throw new Error(
        "TypeScript 7's native API requires the FunkScript Bun preload. Run with `bun --preload funkscript/bun/preload ...` or use the FunkScript CLI.",
      );
    this.cwd = path.resolve(settings.cwd ?? process.cwd());
    this.dependencySources = new Map(
      [...(settings.dependencySources ?? [])].map(([file, text]) => [
        path.resolve(this.cwd, file),
        text,
      ]),
    );
    let hostCwd = this.cwd;
    while (!existsSync(hostCwd)) {
      const parent = path.dirname(hostCwd);
      if (parent === hostCwd) break;
      hostCwd = parent;
    }
    this.ownsApi = !settings.api;
    this.api = settings.api ?? new API({ cwd: hostCwd });
    this.fileExists = settings.fileExists ?? sourceFileExists;
    let directory = this.cwd;
    let configPath: string | undefined;
    while (settings.useProjectConfig !== false) {
      const candidate = path.join(directory, "tsconfig.json");
      if (this.fileExists(candidate)) {
        configPath = candidate;
        break;
      }
      const parent = path.dirname(directory);
      if (parent === directory) break;
      directory = parent;
    }
    try {
      const config = configPath
        ? this.api.parseConfigFile(configPath)
        : undefined;
      // The shared native process can have a different working directory.
      // Resolve explicit paths against the project before creating the program.
      const overrides = { ...settings.compilerOptions };
      for (const key of [
        "rootDir",
        "outDir",
        "declarationDir",
        "tsBuildInfoFile",
      ] as const) {
        const value = overrides[key];
        if (value !== undefined) overrides[key] = path.resolve(this.cwd, value);
      }
      for (const key of ["rootDirs", "typeRoots"] as const) {
        const values = overrides[key];
        if (values)
          overrides[key] = values.map((value) => path.resolve(this.cwd, value));
      }
      if (overrides.paths) {
        // TypeScript 7.1 no longer exposes the internal `pathsBasePath` option.
        // Root explicit mappings before passing raw options to its public API.
        const pathsBase = overrides.baseUrl
          ? path.resolve(this.cwd, overrides.baseUrl)
          : overrides.configFilePath
            ? path.dirname(path.resolve(this.cwd, overrides.configFilePath))
            : this.cwd;
        overrides.paths = Object.fromEntries(
          Object.entries(overrides.paths).map(([pattern, targets]) => [
            pattern,
            targets.map((target) => path.resolve(pathsBase, target)),
          ]),
        );
      }
      this.options = {
        strict: true,
        target: ScriptTarget.ES2022,
        module: ModuleKind.NodeNext,
        moduleResolution: ModuleResolutionKind.NodeNext,
        esModuleInterop: true,
        skipLibCheck: true,
        allowSyntheticDefaultImports: true,
        jsx: JsxEmit.Preserve,
        // Preserve TypeScript 5 defaults unless the project overrides them.
        types: ["*"],
        noUncheckedSideEffectImports: false,
        ...(config?.options ?? {}),
        noEmit: true,
        allowImportingTsExtensions: true,
        ...overrides,
      };
    } catch (error) {
      if (this.ownsApi) this.api.close();
      throw error;
    }
  }

  private getDefaultResolver(): ModuleResolver {
    if (this.closed) throw new Error("TypeScript 7 context is closed");
    return (this.defaultResolver ??= this.api.createModuleResolver(
      this.options,
    ));
  }

  private getProgramOptions(roots: string[]): {
    options: { moduleResolver: ModuleResolver } | undefined;
    resolverChanged: boolean;
  } {
    // Only the distinct virtual .fun.ts/.funx.tsx paths require custom
    // resolution. Supply static moduleResolutions with fallback:"resolve" so
    // TypeScript 7 resolves all regular/package imports natively in Go with
    // zero JS callback round-trips.
    const hasVirtualFunRoots = roots.some(
      (file) => file.endsWith(".fun.ts") || file.endsWith(".funx.tsx"),
    );
    if (!hasVirtualFunRoots) {
      const changed = this.resolverKey !== undefined;
      if (this.resolver) {
        this.resolver.dispose();
        this.resolver = undefined;
      }
      this.resolverKey = undefined;
      return { options: undefined, resolverChanged: changed };
    }

    const seenEntries = new Map<string, ModuleResolutionEntry>();
    const scannedFiles = new Set<string>();
    const queue: Array<{ file: string; source: string }> = [];
    for (const [file, source] of this.files) {
      scannedFiles.add(file);
      queue.push({ file, source });
    }
    for (const [file, source] of this.dependencySources) {
      if (!scannedFiles.has(file)) {
        scannedFiles.add(file);
        queue.push({ file, source });
      }
    }

    const hasVirtualFile = (file: string) => this.files.has(file);
    while (queue.length > 0) {
      const { file, source } = queue.pop()!;
      const dir = path.dirname(file);
      const importer = path.join(dir, "__funkscript_importer__.ts");
      for (const specifier of extractRelativeSpecifiers(source)) {
        const entryKey = `${dir}\0${specifier}`;
        if (seenEntries.has(entryKey)) continue;
        const resolvedFileName = resolveVirtualFunModule(
          importer,
          specifier,
          hasVirtualFile,
          this.fileExists,
        );
        if (resolvedFileName) {
          seenEntries.set(entryKey, {
            moduleName: specifier,
            containingDirectory: dir,
            result: { resolvedFileName },
          });
        } else {
          // Follow local disk TS files in case they re-import a virtual .fun module.
          const diskTs = resolveLocalDiskTsFile(
            dir,
            specifier,
            this.fileExists,
          );
          if (
            diskTs &&
            !scannedFiles.has(diskTs) &&
            !diskTs.includes(`${path.sep}node_modules${path.sep}`)
          ) {
            scannedFiles.add(diskTs);
            try {
              queue.push({
                file: diskTs,
                source: readFileSync(diskTs, "utf8"),
              });
            } catch {
              // Ignore unreadable disk files; native resolver handles diagnostics.
            }
          }
        }
      }
    }

    if (seenEntries.size === 0) {
      const changed = this.resolverKey !== undefined;
      if (this.resolver) {
        this.resolver.dispose();
        this.resolver = undefined;
      }
      this.resolverKey = undefined;
      return { options: undefined, resolverChanged: changed };
    }

    const sortedKeys = [...seenEntries.keys()].sort();
    const entries: ModuleResolutionEntry[] = [];
    const keyParts: string[] = [];
    for (const key of sortedKeys) {
      const entry = seenEntries.get(key)!;
      entries.push(entry);
      const target = entry.result.resolvedFileName;
      keyParts.push(`${key}=${typeof target === "string" ? target : ""}`);
    }
    const nextKey = keyParts.join("\n");
    if (this.resolver && this.resolverKey === nextKey) {
      return {
        options: { moduleResolver: this.resolver },
        resolverChanged: false,
      };
    }
    const previousResolver = this.resolver;
    this.resolver = this.api.createModuleResolver(this.options, {
      moduleResolutions: {
        fallback: "resolve",
        entries,
      },
    });
    this.resolverKey = nextKey;
    previousResolver?.dispose();
    return {
      options: { moduleResolver: this.resolver },
      resolverChanged: true,
    };
  }

  /** Native API backing this context, for batched checker requests. */
  getApi(): API {
    if (this.closed) throw new Error("TypeScript 7 context is closed");
    return this.api;
  }

  hasHostModule(specifier: string, importer: string): boolean {
    return (
      this.getDefaultResolver().resolveModuleName(
        specifier,
        path.dirname(importer),
        undefined,
        this.dependencySources.size && this.snapshot
          ? { snapshot: this.snapshot }
          : undefined,
      ).resolvedModule !== undefined
    );
  }

  /** Type checker for the active snapshot, invalidated by the next update. */
  getChecker(): Checker {
    if (this.closed || !this.snapshot || this.programId === undefined)
      throw new Error("TypeScript 7 context has no active project");
    const project = this.snapshot.getProject(this.programId);
    if (!project) throw new Error("TypeScript 7 snapshot lost its project");
    return project.checker;
  }

  /** Replace the virtual project; the previous program is invalidated on success. */
  update(files: ReadonlyMap<string, string>): Program {
    if (this.closed) throw new Error("TypeScript 7 context is closed");
    const previousFiles = this.files;
    this.files = new Map(
      [...files].map(([file, text]) => [path.resolve(this.cwd, file), text]),
    );
    try {
      const roots = [...this.files.keys()];
      // Dependencies are visible to module resolution without making unrelated
      // TypeScript files roots in a historical program.
      const mergedSources = new Map<string, string>(this.dependencySources);
      for (const [file, text] of this.files) mergedSources.set(file, text);
      const sources = [...mergedSources];
      const { options: programOptions, resolverChanged } =
        this.getProgramOptions(roots);
      if (this.snapshot && this.programId !== undefined) {
        const previous = this.snapshot;
        const removedPaths = [...previousFiles.keys()].filter(
          (file) => !this.files.has(file) && !this.dependencySources.has(file),
        );
        const sortedRoots = [...roots].sort();
        const sortedPreviousRoots = [...previousFiles.keys()].sort();
        const rootsChanged =
          resolverChanged ||
          sortedRoots.length !== sortedPreviousRoots.length ||
          sortedRoots.some(
            (file, index) => file !== sortedPreviousRoots[index],
          );
        const next = previous.update({
          fileSystem: createFileSystemLayer(sources, { removedPaths }),
          ...(rootsChanged
            ? {
                reconfigurePrograms: [
                  {
                    id: this.programId,
                    rootFiles: roots,
                    compilerOptions: this.options,
                    options: programOptions,
                  },
                ],
              }
            : { ensurePrograms: true }),
        });
        const program = next.getProgram(this.programId);
        if (!program) {
          next.dispose();
          throw new Error("TypeScript 7 snapshot lost its program");
        }
        this.snapshot = next;
        previous.dispose();
        return program;
      }
      const next = this.api.createSnapshot({
        fileSystem: createFileSystemLayer(sources),
        createPrograms: [
          {
            rootFiles: roots,
            compilerOptions: this.options,
            options: programOptions,
          },
        ],
      });
      this.snapshot = next;
      this.programId = next.operation.createdPrograms[0].id;
      return next.operation.createdPrograms[0];
    } catch (error) {
      this.files = previousFiles;
      throw error;
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    try {
      this.snapshot?.dispose();
    } finally {
      try {
        this.resolver?.dispose();
      } finally {
        try {
          this.defaultResolver?.dispose();
        } finally {
          if (this.ownsApi) this.api.close();
        }
      }
    }
  }
}
