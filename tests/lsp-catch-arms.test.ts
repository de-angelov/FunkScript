import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { findFillCatchArmsCodeActions } from "../src/lsp/catch-arms.js";
import { complete } from "../src/lsp/completion.js";
import { FunkScriptLspServer } from "../src/lsp/index.js";

describe("LSP catch arms quick-fixes and autocomplete", () => {
  const uri = `file://${path.resolve(process.cwd(), "tests/fixtures/catch.fun")}`;

  it("suggests missing error tags for partial |> catch expressions", () => {
    const source = `
error Missing = { message: String }
error Offline = { retryAfter: Number }
error Unauthorized = {}

export recover = (value: Effect<String, Missing | Offline | Unauthorized>) =>
  value
  |> catch
    | Missing(e) => Effect.succeed(e.message)
`;
    const actions = findFillCatchArmsCodeActions(source, uri, {
      start: { line: 6, character: 2 },
      end: { line: 7, character: 10 },
    });

    expect(actions).toHaveLength(1);
    expect(actions[0]!.title).toBe(
      "Fill missing catch arms (Offline, Unauthorized)",
    );
    expect(actions[0]!.kind).toBe("quickfix");
    const edit = actions[0]!.edit?.changes?.[uri]?.[0];
    expect(edit?.newText).toContain("| Offline(err) => ???");
    expect(edit?.newText).toContain("| Unauthorized => ???");
  });

  it("suggests all error tags when |> catch has no arms yet", () => {
    const source = `
error Missing = { message: String }
error Offline = { message: String }

export recover = (value: Effect<String, Missing | Offline>) =>
  value
  |> catch
`;
    const actions = findFillCatchArmsCodeActions(source, uri, {
      start: { line: 6, character: 2 },
      end: { line: 6, character: 10 },
    });

    expect(actions).toHaveLength(1);
    expect(actions[0]!.title).toBe(
      "Fill missing catch arms (Missing, Offline)",
    );
    const edit = actions[0]!.edit?.changes?.[uri]?.[0];
    expect(edit?.newText).toContain("| Missing(err) => ???");
    expect(edit?.newText).toContain("| Offline(err) => ???");
  });

  it("resolves error tags from service methods, error unions, and standalone catch", () => {
    const source = `
error Missing = { message: String }
error Offline = { message: String }
error Timeout = { seconds: Number }
schema ApiError = Missing | Offline | Timeout

service Users = {
  get: (id: String) => Effect<String, ApiError>
}

export load = (id: String) =>
  catch Users.get(id)
    | Missing(e) | Offline(e) => Effect.succeed(e.message)
`;
    const actions = findFillCatchArmsCodeActions(source, uri, {
      start: { line: 10, character: 2 },
      end: { line: 11, character: 10 },
    });

    expect(actions).toHaveLength(1);
    expect(actions[0]!.title).toBe("Fill missing catch arms (Timeout)");
    const edit = actions[0]!.edit?.changes?.[uri]?.[0];
    expect(edit?.newText).toContain("| Timeout(err) => ???");
  });

  it("returns no quick-fix when all error tags or a catch-all arm are present", () => {
    const exhaustive = `
error Missing = { message: String }
error Offline = { message: String }

export recover = (value: Effect<String, Missing | Offline>) =>
  value
  |> catch
    | Missing(e) => Effect.succeed(e.message)
    | Offline(e) => Effect.succeed(e.message)
`;
    expect(
      findFillCatchArmsCodeActions(exhaustive, uri, {
        start: { line: 5, character: 2 },
        end: { line: 7, character: 10 },
      }),
    ).toHaveLength(0);

    const withCatchAll = `
error Missing = { message: String }
error Offline = { message: String }

export recover = (value: Effect<String, Missing | Offline>) =>
  value
  |> catch
    | Missing(e) => Effect.succeed(e.message)
    | other => Effect.succeed(other.message)
`;
    expect(
      findFillCatchArmsCodeActions(withCatchAll, uri, {
        start: { line: 5, character: 2 },
        end: { line: 7, character: 10 },
      }),
    ).toHaveLength(0);
  });

  it("autocompletes unhandled error tags and wildcard inside |> catch arms", () => {
    const source = `
error Missing = { message: String }
error Offline = { message: String }
error Timeout = { seconds: Number }

export recover = (value: Effect<String, Missing | Offline | Timeout>) =>
  value
  |> catch
    | Missing(e) => Effect.succeed(e.message)
    | 
`;
    const items = complete(source, uri, { line: 9, character: 6 }, [
      { uri, text: source },
    ]);
    const labels = items.map((item) => item.label);
    expect(labels).toEqual(["Offline", "Timeout", "_"]);

    const prefixedSource = source.replace("    | \n", "    | Off\n");
    const prefixedItems = complete(
      prefixedSource,
      uri,
      { line: 9, character: 9 },
      [{ uri, text: prefixedSource }],
    );
    expect(prefixedItems.map((item) => item.label)).toEqual(["Offline"]);
  });

  it("wires catch quick-fixes and completions through FunkScriptLspServer", () => {
    const server = new FunkScriptLspServer();
    server.onInitializeHandler({
      capabilities: {},
      rootUri: `file://${process.cwd()}`,
    } as never);

    const docUri = `file://${process.cwd()}/test-catch.fun`;
    const source = `
error Missing = { message: String }
error Offline = { message: String }

export recover = (value: Effect<String, Missing | Offline>) =>
  value
  |> catch
    | Missing(e) => Effect.succeed(e.message)
`;
    server.onDidOpenHandler({
      textDocument: {
        uri: docUri,
        languageId: "funkscript",
        version: 1,
        text: source,
      },
    });

    const actions = server.onCodeActionHandler({
      textDocument: { uri: docUri },
      range: {
        start: { line: 5, character: 2 },
        end: { line: 6, character: 10 },
      },
      context: { diagnostics: [] },
    });

    const catchAction = actions.find((a) =>
      a.title.includes("Fill missing catch arms"),
    );
    expect(catchAction).toBeDefined();
    expect(catchAction!.title).toContain("Offline");
  });
});
