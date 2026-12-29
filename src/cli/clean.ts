import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import { existsSync } from "node:fs";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { DEFAULT_TYPE_VIEW_DIR } from "../compiler/type-view-paths.js";
import { COMMAND_PARSE_OPTIONS, tryParseCommandArgs } from "./args.js";
import { FUNKSCRIPT_CACHE_DIR } from "./io.js";

export interface CleanProjectOptions {
  cwd?: string;
  outDir?: string;
  dryRun?: boolean;
}

export interface CleanProjectResult {
  dryRun: boolean;
  outDir: string;
  targets: string[];
  removed: string[];
}

function typeViewRootDir(): string {
  const firstSegment = DEFAULT_TYPE_VIEW_DIR.split(/[\\/]/)[0];
  return firstSegment || ".funkscript";
}

function formatTargetLabel(cwd: string, resolvedTarget: string): string {
  const relative = path.relative(cwd, resolvedTarget);
  if (
    relative !== "" &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  ) {
    return relative;
  }
  return resolvedTarget;
}

/** Remove generated FunkScript build output and type-view directories. */
export async function cleanProject(
  options: CleanProjectOptions = {},
): Promise<CleanProjectResult> {
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const outDir = options.outDir ?? "dist";
  const dryRun = Boolean(options.dryRun);

  const candidates = [outDir, typeViewRootDir(), FUNKSCRIPT_CACHE_DIR];
  const seenResolved = new Set<string>();
  const existingTargets: Array<{ label: string; resolved: string }> = [];

  for (const candidate of candidates) {
    const resolved = path.resolve(cwd, candidate);
    if (resolved === cwd || resolved === path.parse(resolved).root) {
      throw new Error(
        `Refusing to clean unsafe target directory '${candidate}'.`,
      );
    }
    if (seenResolved.has(resolved)) continue;
    seenResolved.add(resolved);

    if (existsSync(resolved)) {
      existingTargets.push({
        label: formatTargetLabel(cwd, resolved),
        resolved,
      });
    }
  }

  const targets = existingTargets.map((entry) => entry.label);
  if (!dryRun) {
    for (const entry of existingTargets) {
      await fs.rm(entry.resolved, { recursive: true, force: true });
    }
  }

  return {
    dryRun,
    outDir,
    targets,
    removed: dryRun ? [] : targets,
  };
}

export const cleanCommand = (args: string[]) =>
  Effect.gen(function* () {
    const parsed = tryParseCommandArgs(
      "clean",
      args,
      COMMAND_PARSE_OPTIONS.clean,
    );
    if (!parsed.ok) {
      process.exitCode = 1;
      return yield* Console.error(parsed.error);
    }
    if (parsed.positionals.length > 0) {
      process.exitCode = 1;
      return yield* Console.error(
        `Unexpected argument '${parsed.positionals[0]}' for 'clean'. Run 'funkscript clean --help' for usage.`,
      );
    }
    const outDir = parsed.values.outDir ?? "dist";
    const dryRun = Boolean(parsed.values["dry-run"]);
    const json = Boolean(parsed.values.json);

    const result = yield* Effect.tryPromise({
      try: () => cleanProject({ outDir, dryRun }),
      catch: (error) =>
        error instanceof Error ? error : new Error(String(error)),
    });

    if (json) {
      yield* Console.log(JSON.stringify(result));
    } else if (result.targets.length === 0) {
      yield* Console.log(
        `Nothing to clean (checked ${outDir}, ${typeViewRootDir()}, ${FUNKSCRIPT_CACHE_DIR}).`,
      );
    } else if (dryRun) {
      yield* Console.log(`Dry run: would remove ${result.targets.join(", ")}`);
    } else {
      yield* Console.log(`✓ Cleaned ${result.removed.join(", ")}`);
    }
  });
