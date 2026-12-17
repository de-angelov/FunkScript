import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import { DEFAULT_TYPE_VIEW_DIR } from "../compiler/type-view-paths.js";
import { TypeView } from "../plugins/type-view.js";
import { COMMAND_PARSE_OPTIONS, tryParseCommandArgs } from "./args.js";

/** Generate disk-backed TypeScript views for external type-checking tools. */
export const typegenCommand = (args: string[]) =>
  Effect.gen(function* () {
    const parsed = tryParseCommandArgs(
      "typegen",
      args,
      COMMAND_PARSE_OPTIONS.typegen,
    );
    if (!parsed.ok) {
      process.exitCode = 1;
      return yield* Console.error(parsed.error);
    }

    const include = parsed.positionals.length ? parsed.positionals : undefined;
    const outDir = parsed.values.outDir ?? DEFAULT_TYPE_VIEW_DIR;
    yield* Effect.tryPromise({
      try: () => new TypeView(process.cwd(), { include, outDir }).generate(),
      catch: (error) =>
        error instanceof Error ? error : new Error(String(error)),
    });
    yield* Console.log(`Generated FunkScript type views in ${outDir}.`);
  });
