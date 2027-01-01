import { describe, expect, it } from "vitest";
import { Effect, Exit } from "effect";
import { execute, typeCheck, expectCompileError } from "./helpers/index.js";
import { format } from "../src/formatter/index.js";

const source = `import { Effect } from "effect"
error Missing = { message: String }
error Offline = { message: String }
export recover = (value: Effect<String, Missing | Offline>) =>
  value
  |> catch
    | Missing(cause) => Effect.succeed(cause.message)
  |> Effect.map((text) => text + "!")`;

describe("catch pipeline", () => {
  it("allows catch inside a match arm", async () => {
    const nested = `import { Effect, Option } from "effect"
error Missing = { message: String }
export recover = (opt: Option<Effect<String, Missing>>) =>
  match opt
    | None => Effect.succeed("none")
    | Some(value) => value |> catch
        | Missing => Effect.succeed("missing")`;
    const checked = await typeCheck(nested, "catch-in-match.fun", {
      maxMatchDepth: 1,
    });
    expect(checked.success, checked.formattedOutput).toBe(true);
  });
  it("recovers a tag, preserves other failures, and composes with later stages", async () => {
    const checked = await typeCheck(source, "catch-pipeline.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const { recover } = await execute(source);
    expect(Effect.runSync(recover(Effect.succeed("ok")))).toBe("ok!");
    expect(
      Effect.runSync(
        recover(Effect.fail({ _tag: "Missing", message: "found" })),
      ),
    ).toBe("found!");
    const exit = Effect.runSyncExit(
      recover(Effect.fail({ _tag: "Offline", message: "down" })),
    );
    expect(Exit.isFailure(exit)).toBe(true);
  });

  it("rejects invalid catch patterns, duplicate tags, and arms after catch-all", async () => {
    await expectCompileError(
      "x = Effect.void |> catch\n  | 1 => Effect.void",
      /Catch arms require/,
    );
    await expectCompileError(
      "x = Effect.void |> catch\n  | Missing => Effect.void\n  | Missing => Effect.void",
      /Duplicate tag/,
    );
    await expectCompileError(
      "x = Effect.void |> catch\n  | _ => Effect.void\n  | Missing => Effect.void",
      /Catch-all arm must be the last arm/,
    );
    await expectCompileError(
      "x = Effect.void |> catch\n  | err => Effect.void\n  | _ => Effect.void",
      /Catch-all arm must be the last arm/,
    );
    await expectCompileError(
      "x = Effect.void |> catch\n  | err when true => Effect.void",
      /guards are not supported/,
    );
  });

  it("checks tags, handler results, and the remaining error type", async () => {
    const wrongTag = await typeCheck(
      source.replace("Missing(cause) =>", "UnknownTag(cause) =>"),
      "catch-unknown.fun",
    );
    expect(wrongTag.success).toBe(false);
    const pureHandler = await typeCheck(
      source.replace("Effect.succeed(cause.message)", "cause.message"),
      "catch-pure.fun",
    );
    expect(pureHandler.success).toBe(false);
    const wrongField = await typeCheck(
      source.replace("cause.message", "cause.noSuchField"),
      "catch-field.fun",
    );
    expect(wrongField.success).toBe(false);
    const remaining = await typeCheck(
      source +
        `
ts {
  const remaining: Effect.Effect<string, Offline> = recover(Effect.fail(new Offline({ message: "down" })));
  const impossible: Effect.Effect<string, never> = recover(Effect.fail(new Offline({ message: "down" })));
}`,
      "catch-remaining.fun",
    );
    expect(remaining.success).toBe(false);
    expect(remaining.formattedOutput).toContain("impossible");
  });

  it("handles multiple tags and leaves defects untouched", async () => {
    const multiple = source.replace(
      '  |> Effect.map((text) => text + "!")',
      '    | Offline => Effect.succeed("offline")\n  |> Effect.map((text) => text + "!")',
    );
    const checked = await typeCheck(multiple, "catch-multiple.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const { recover } = await execute(multiple);
    expect(
      Effect.runSync(
        recover(Effect.fail({ _tag: "Offline", message: "down" })),
      ),
    ).toBe("offline!");
    expect(
      Exit.isFailure(Effect.runSyncExit(recover(Effect.die("defect")))),
    ).toBe(true);
  });

  it("formats catch syntax idempotently", () => {
    const formatted = format(source);
    expect(formatted).toContain("|> catch");
    expect(format(formatted)).toBe(formatted);
  });

  it("supports standalone catch (eff) and catch eff with Tag(_) and OrPattern tags", async () => {
    const standalone = `import { Effect } from "effect"
error Missing = { message: String }
error Offline = { message: String }
export recoverParen = (value: Effect<String, Missing | Offline>) =>
  catch (value)
    | Missing(cause) => Effect.succeed(cause.message)
    | Offline(_) => Effect.succeed("offline")
export recoverBoth = (value: Effect<String, Missing | Offline>) =>
  catch value
    | Missing(cause) | Offline(cause) => Effect.succeed(cause.message)`;
    const checked = await typeCheck(standalone, "catch-standalone.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);
    const { recoverParen, recoverBoth } = await execute(standalone);
    expect(
      Effect.runSync(
        recoverParen(Effect.fail({ _tag: "Missing", message: "m" })),
      ),
    ).toBe("m");
    expect(
      Effect.runSync(
        recoverParen(Effect.fail({ _tag: "Offline", message: "o" })),
      ),
    ).toBe("offline");
    expect(
      Effect.runSync(
        recoverBoth(Effect.fail({ _tag: "Offline", message: "down" })),
      ),
    ).toBe("down");
    const formatted = format(standalone);
    expect(formatted).toContain("catch value");
    expect(formatted).toContain("| Missing(cause) | Offline(cause) =>");
    expect(format(formatted)).toBe(formatted);
  });

  it("rejects standalone catch without scrutinee, duplicate tags in OrPattern, and when guards", async () => {
    await expectCompileError(
      "x = catch\n  | Missing => Effect.void",
      /Expected Effect expression after 'catch'/,
    );
    await expectCompileError(
      "x = Effect.void |> catch\n  | Missing | Missing => Effect.void",
      /Duplicate tag/,
    );
    await expectCompileError(
      'x = Effect.void |> catch\n  | Missing(e) when e.message #= "x" => Effect.void',
      /guards are not supported/,
    );
  });

  it("supports catch-all wildcard and variable arms in piped and standalone catch", async () => {
    const catchAllSource = `import { Effect } from "effect"
error Missing = { message: String }
error Offline = { message: String }

export recoverAny = (value: Effect<String, Missing | Offline>) =>
  value
  |> catch
    | cause => Effect.succeed("err:" + cause.message)

export recoverWildcard = (value: Effect<String, Missing | Offline>) =>
  value
  |> catch
    | _ => Effect.succeed("fallback")

export recoverStandalone = (value: Effect<String, Missing | Offline>) =>
  catch value
    | cause => Effect.succeed("standalone:" + cause.message)`;

    const checked = await typeCheck(catchAllSource, "catch-all.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);

    const mod = await execute(catchAllSource);
    expect(Effect.runSync(mod.recoverAny(Effect.succeed("ok")))).toBe("ok");
    expect(
      Effect.runSync(
        mod.recoverAny(Effect.fail({ _tag: "Missing", message: "gone" })),
      ),
    ).toBe("err:gone");
    expect(
      Effect.runSync(
        mod.recoverWildcard(Effect.fail({ _tag: "Offline", message: "down" })),
      ),
    ).toBe("fallback");
    expect(
      Effect.runSync(
        mod.recoverStandalone(
          Effect.fail({ _tag: "Offline", message: "down" }),
        ),
      ),
    ).toBe("standalone:down");
    // Defects remain untouched
    expect(
      Exit.isFailure(Effect.runSyncExit(mod.recoverAny(Effect.die("boom")))),
    ).toBe(true);

    const formatted = format(catchAllSource);
    expect(formatted).toContain("| cause =>");
    expect(formatted).toContain("| _ =>");
    expect(format(formatted)).toBe(formatted);
  });

  it("combines tagged arms with a final catch-all arm with narrowed remaining error type and mutually exclusive dispatch", async () => {
    const combinedSource = `import { Effect } from "effect"
error Missing = { message: String }
error Offline = { message: String }
error Timeout = { seconds: Number }
error Escalated = { reason: String }

export recoverMixed = (value: Effect<String, Missing | Offline | Timeout>) =>
  value
  |> catch
    | Missing(e) => Effect.succeed("missing:" + e.message)
    | Offline(_) => Effect.succeed("offline")
    | other => Effect.succeed("timeout:" + String(other.seconds))

export escalateTagged = (value: Effect<String, Missing | Timeout>) =>
  value
  |> catch
    | Missing(e) => Effect.fail(Escalated({ reason: e.message }))
    | other => Effect.succeed("timeout:" + String(other.seconds))

export recoverWithOr = (value: Effect<String, Missing | Offline | Timeout>) =>
  catch value
    | Missing(e) | Offline(e) => Effect.succeed("known:" + e.message)
    | other => Effect.succeed("other:" + String(other.seconds))`;

    const checked = await typeCheck(combinedSource, "catch-combined.fun");
    expect(checked.success, checked.formattedOutput).toBe(true);

    const mod = await execute(combinedSource);
    expect(
      Effect.runSync(
        mod.recoverMixed(Effect.fail({ _tag: "Missing", message: "404" })),
      ),
    ).toBe("missing:404");
    expect(
      Effect.runSync(
        mod.recoverMixed(Effect.fail({ _tag: "Offline", message: "down" })),
      ),
    ).toBe("offline");
    expect(
      Effect.runSync(
        mod.recoverMixed(Effect.fail({ _tag: "Timeout", seconds: 30 })),
      ),
    ).toBe("timeout:30");

    // Tagged arm failing with Escalated must NOT be caught by the sibling catch-all arm
    const escalatedExit = Effect.runSyncExit(
      mod.escalateTagged(Effect.fail({ _tag: "Missing", message: "gone" })),
    );
    expect(Exit.isFailure(escalatedExit)).toBe(true);
    expect(
      Effect.runSync(
        mod.escalateTagged(Effect.fail({ _tag: "Timeout", seconds: 5 })),
      ),
    ).toBe("timeout:5");

    expect(
      Effect.runSync(
        mod.recoverWithOr(Effect.fail({ _tag: "Offline", message: "down" })),
      ),
    ).toBe("known:down");
    expect(
      Effect.runSync(
        mod.recoverWithOr(Effect.fail({ _tag: "Timeout", seconds: 12 })),
      ),
    ).toBe("other:12");

    // Unknown tag alongside catch-all is still caught by TypeScript
    const badTag = await typeCheck(
      combinedSource.replace(
        '| Offline(_) => Effect.succeed("offline")',
        '| Bogus(_) => Effect.succeed("bogus")',
      ),
      "catch-combined-bad-tag.fun",
    );
    expect(badTag.success).toBe(false);
  });
});
