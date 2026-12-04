import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import { existsSync } from "node:fs";
import * as fs from "node:fs/promises";
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { API } from "typescript71/sync";
import { FUNSCRIPT_VERSION } from "../version.js";
import { loadProjectConfig } from "../compiler/project-config.js";
import {
  DEFAULT_TYPE_VIEW_DIR,
  TYPE_VIEW_MANIFEST,
  typeViewManifestSources,
} from "../compiler/type-view-paths.js";
import { isFunSourceFile } from "../compiler/modules/source-files.js";
import {
  isFileNotFoundError,
  isModuleNotFoundError,
  toErrorMessage,
} from "../errors.js";
import { COMMAND_PARSE_OPTIONS, parseCommandArgs } from "./args.js";
import { findFunFiles } from "./io.js";

type DoctorCheck = {
  name: string;
  status: "pass" | "warning" | "fail";
  message: string;
};

type TypeScriptPackage = { version: string; manifest: string };

async function resolveTypeScriptPackage(
  require: NodeJS.Require,
  name: string,
): Promise<TypeScriptPackage | undefined> {
  try {
    const manifest = require.resolve(`${name}/package.json`);
    const parsed: unknown = JSON.parse(await fs.readFile(manifest, "utf8"));
    if (
      !parsed ||
      typeof parsed !== "object" ||
      typeof (parsed as Record<string, unknown>).version !== "string"
    )
      return undefined;
    return {
      version: (parsed as { version: string }).version,
      manifest: await fs.realpath(manifest),
    };
  } catch (error) {
    // Resolution, invalid manifests, and unreadable installs should be visible
    // in the report rather than making doctor itself crash.
    if (
      isModuleNotFoundError(error) ||
      isFileNotFoundError(error) ||
      error instanceof SyntaxError ||
      (error instanceof Error &&
        "code" in error &&
        ["ERR_PACKAGE_PATH_NOT_EXPORTED", "EACCES", "EPERM"].includes(
          String(error.code),
        ))
    )
      return undefined;
    throw error;
  }
}

/** Report the toolchains resolved by the running compiler and the project. */
export async function inspectTypeScriptToolchains(
  projectRoot: string,
  compilerEntry = fileURLToPath(import.meta.url),
): Promise<DoctorCheck[]> {
  const compilerRequire = createRequire(compilerEntry);
  const projectRequire = createRequire(path.join(projectRoot, "package.json"));
  const [legacy, native, project] = await Promise.all([
    resolveTypeScriptPackage(compilerRequire, "typescript"),
    resolveTypeScriptPackage(compilerRequire, "typescript71"),
    resolveTypeScriptPackage(projectRequire, "typescript"),
  ]);
  const checks: DoctorCheck[] = [
    legacy && native
      ? {
          name: "Compiler TypeScript toolchains",
          status: "pass",
          message: `Legacy checker: TypeScript ${legacy.version} (${legacy.manifest}); native tooling: TypeScript ${native.version} (${native.manifest}).`,
        }
      : {
          name: "Compiler TypeScript toolchains",
          status: "fail",
          message: `Cannot resolve ${[!legacy && "legacy checker TypeScript", !native && "native TypeScript tooling"].filter(Boolean).join(" and ")} from the running FunkScript installation; reinstall its dependencies.`,
        },
  ];
  const different =
    project &&
    ((legacy && project.version !== legacy.version) ||
      (native && project.version !== native.version));
  checks.push(
    project
      ? {
          name: "Project TypeScript version",
          status: different ? "warning" : "pass",
          message: `Project resolves TypeScript ${project.version} (${project.manifest}).${different ? " Its version differs from one or more compiler toolchains; project tsc and FunkScript tooling may report different results." : ""}`,
        }
      : {
          name: "Project TypeScript version",
          status: "warning",
          message:
            "Cannot determine the TypeScript version resolved by this project.",
        },
  );
  return checks;
}

async function packageDetailsFromEntry(
  entry: string,
): Promise<{ version: string; root: string } | undefined> {
  let realEntry: string;
  try {
    realEntry = await fs.realpath(entry);
  } catch {
    return undefined;
  }
  let directory = path.dirname(realEntry);
  for (;;) {
    try {
      const pkg = JSON.parse(
        await fs.readFile(path.join(directory, "package.json"), "utf8"),
      ) as { name?: unknown; version?: unknown };
      if (pkg.name === "funkscript" && typeof pkg.version === "string")
        return { version: pkg.version, root: directory };
    } catch {
      // Continue through parents when there is no readable package manifest.
    }
    const parent = path.dirname(directory);
    if (parent === directory) return undefined;
    directory = parent;
  }
}

/** Inspect installed/configured versions without starting an arbitrary executable. */
export async function inspectCompilerVersions(
  root: string,
  runningVersion: string,
  runningEntry?: string,
): Promise<DoctorCheck[]> {
  const checks: DoctorCheck[] = [
    {
      name: "Running compiler",
      status: "pass",
      message: `FunkScript ${runningVersion}`,
    },
  ];
  let installed: { version: string; root: string } | undefined;
  let entry: string | undefined;
  try {
    entry = createRequire(path.join(root, "package.json")).resolve(
      "funkscript",
    );
    installed = await packageDetailsFromEntry(entry);
  } catch (error) {
    if (!isModuleNotFoundError(error)) throw error;
  }
  const running = runningEntry
    ? await packageDetailsFromEntry(runningEntry)
    : undefined;
  const differentRunningInstall = !!(
    running &&
    installed &&
    running.root !== installed.root
  );
  checks.push(
    installed
      ? {
          name: "Project compiler",
          status:
            installed.version === runningVersion && !differentRunningInstall
              ? "pass"
              : "warning",
          message: `Project resolves FunkScript ${installed.version} at ${entry}; running compiler is ${runningVersion}${differentRunningInstall ? " from a different installation" : ""}`,
        }
      : {
          name: "Project compiler",
          status: "warning",
          message:
            "No project FunkScript installation found; commands may use a global compiler.",
        },
  );

  const settingsPath = path.join(root, ".vscode", "settings.json");
  let settingsText: string | undefined;
  try {
    settingsText = await fs.readFile(settingsPath, "utf8");
  } catch (error) {
    if (!isFileNotFoundError(error)) throw error;
  }
  if (settingsText !== undefined) {
    const api = new API();
    let parsed: ReturnType<API["readConfigFile"]>;
    try {
      parsed = api.readConfigFile(settingsPath);
    } finally {
      api.close();
    }
    if (parsed.error) {
      checks.push({
        name: "VS Code server setting",
        status: "warning",
        message:
          "Cannot parse .vscode/settings.json; check the FunkScript server setting in VS Code.",
      });
    } else {
      const settings: unknown = parsed.config;
      const configured =
        typeof settings === "object" && settings !== null
          ? (settings as Record<string, unknown>)["funscript.serverPath"]
          : undefined;
      if (typeof configured === "string" && configured.trim()) {
        const missingPath =
          path.isAbsolute(configured) && !existsSync(configured);
        const configuredPackage =
          path.isAbsolute(configured) && !missingPath
            ? await packageDetailsFromEntry(configured)
            : undefined;
        const differentConfiguredInstall = !!(
          configuredPackage &&
          installed &&
          configuredPackage.root !== installed.root
        );
        checks.push({
          name: "VS Code server setting",
          status:
            !configuredPackage ||
            (installed && configuredPackage.version !== installed.version) ||
            differentConfiguredInstall
              ? "warning"
              : "pass",
          message: `Workspace config specifies ${configured}${configuredPackage ? ` (FunkScript ${configuredPackage.version}${differentConfiguredInstall ? ", different installation from the project" : ""})` : missingPath ? " (file not found)" : " (version not determined)"}; check the VS Code status bar for the running server.`,
        });
      }
    }
  }
  return checks;
}

export const doctorCommand = (args: string[]) =>
  Effect.gen(function* () {
    const { values } = parseCommandArgs(args, COMMAND_PARSE_OPTIONS.doctor);
    const checks: DoctorCheck[] = [];
    const add = (
      name: string,
      status: DoctorCheck["status"],
      message: string,
    ) => checks.push({ name, status, message });

    const major = Number(process.versions.node.split(".")[0]);
    add(
      "Node.js",
      major >= 20 ? "pass" : "fail",
      major >= 20
        ? `Node ${process.versions.node}`
        : `Node ${process.versions.node}; version 20 or newer is required`,
    );

    if (process.versions.bun) {
      add("Bun runtime", "pass", `Bun ${process.versions.bun}`);
    } else if (existsSync(path.resolve("bunfig.toml"))) {
      add("Bun config", "pass", "Found bunfig.toml");
    }

    let packageJson: Record<string, unknown> | undefined;
    const packageText = yield* Effect.promise(() =>
      fs.readFile("package.json", "utf8").catch(() => undefined),
    );
    try {
      if (packageText === undefined) throw new Error("file not found");
      packageJson = JSON.parse(packageText) as Record<string, unknown>;
      add("package.json", "pass", "Found and parsed package.json");
    } catch (error: unknown) {
      add(
        "package.json",
        "fail",
        `Cannot read package.json: ${toErrorMessage(error)}`,
      );
    }
    if (packageJson) {
      add(
        "ES modules",
        packageJson.type === "module" ? "pass" : "fail",
        packageJson.type === "module"
          ? 'package.json sets "type": "module"'
          : 'Set "type": "module" in package.json',
      );
      const require = createRequire(path.resolve("package.json"));
      for (const dependency of ["effect", "typescript"]) {
        try {
          const resolved = require.resolve(dependency);
          add(dependency, "pass", `Resolved ${resolved}`);
        } catch (error) {
          if (!isModuleNotFoundError(error)) throw error;
          add(dependency, "fail", `Install ${dependency} in this project`);
        }
      }
    }

    checks.push(
      ...(yield* Effect.promise(() =>
        inspectCompilerVersions(
          process.cwd(),
          FUNSCRIPT_VERSION,
          process.argv[1],
        ),
      )),
    );

    checks.push(
      ...(yield* Effect.promise(() =>
        inspectTypeScriptToolchains(process.cwd()),
      )),
    );

    try {
      loadProjectConfig(process.cwd());
      add(
        "FunkScript config",
        "pass",
        existsSync(path.resolve("funscript.config.fun"))
          ? "funscript.config.fun is valid"
          : "No funscript.config.fun; defaults are active",
      );
    } catch (error: unknown) {
      add("FunkScript config", "fail", toErrorMessage(error));
    }

    const hasSrc = yield* Effect.tryPromise({
      try: async () => (await fs.stat("src")).isDirectory(),
      catch: () => false,
    });
    const sourceRoot = hasSrc ? "src" : ".";
    const files: string[] = yield* Effect.tryPromise({
      try: () => findFunFiles(sourceRoot),
      catch: (error: unknown) =>
        new Error(`Failed to scan '${sourceRoot}': ${toErrorMessage(error)}`),
    });
    add(
      "FunkScript sources",
      files.length ? "pass" : "warning",
      files.length
        ? `Found ${files.length} .fun/.funx file(s) under ${sourceRoot}`
        : `No .fun or .funx files found under ${sourceRoot}`,
    );

    const stems = new Map<string, Set<string>>();
    for (const file of files) {
      const stem = path.resolve(file).replace(/\.funx?$/, "");
      const extensions = stems.get(stem) ?? new Set<string>();
      extensions.add(path.extname(file));
      stems.set(stem, extensions);
    }
    const duplicates = [...stems]
      .filter(
        ([, extensions]) => extensions.has(".fun") && extensions.has(".funx"),
      )
      .map(([stem]) => stem);
    add(
      "Duplicate module stems",
      duplicates.length ? "fail" : "pass",
      duplicates.length
        ? `Both .fun and .funx exist for: ${duplicates.join(", ")}`
        : "No .fun/.funx stem collisions found",
    );

    const manifestPath = path.resolve(
      DEFAULT_TYPE_VIEW_DIR,
      TYPE_VIEW_MANIFEST,
    );
    const manifestText = yield* Effect.promise(() =>
      fs.readFile(manifestPath, "utf8").catch(() => undefined),
    );
    try {
      if (manifestText === undefined)
        throw Object.assign(new Error("file not found"), { code: "ENOENT" });
      const manifest: unknown = JSON.parse(manifestText);
      const sourcePaths = typeViewManifestSources(manifest);
      const stale = sourcePaths.filter(
        (source): source is string =>
          typeof source === "string" &&
          isFunSourceFile(source) &&
          !existsSync(path.resolve(source)),
      );
      add(
        "Generated type view",
        stale.length ? "warning" : "pass",
        stale.length
          ? `Stale entries in ${manifestPath}: ${stale.join(", ")}`
          : "Generated type view manifest is current",
      );
    } catch (error: unknown) {
      const errCode = (error as { code?: string })?.code;
      add(
        "Generated type view",
        errCode === "ENOENT" ? "pass" : "warning",
        errCode === "ENOENT"
          ? "No generated type view"
          : `Cannot read type view manifest: ${toErrorMessage(error)}`,
      );
    }

    const healthy = checks.every((check) => check.status !== "fail");
    if (!healthy) process.exitCode = 1;
    if (values.json) {
      yield* Console.log(JSON.stringify({ healthy, checks }));
    } else {
      for (const check of checks)
        yield* Console.log(
          `${check.status.toUpperCase()}: ${check.name} — ${check.message}`,
        );
      yield* Console.log(`Overall: ${healthy ? "HEALTHY" : "UNHEALTHY"}`);
    }
  });
