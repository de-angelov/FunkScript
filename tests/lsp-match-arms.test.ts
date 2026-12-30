import { describe, it, expect } from "vitest";
import { findFillMatchArmsCodeActions } from "../src/lsp/match-arms.js";
import { FunkScriptLspServer } from "../src/lsp/index.js";
import * as path from "node:path";

describe("LSP Fill Missing Match Arms Code Action", () => {
  const uri = `file://${path.resolve(process.cwd(), "tests/fixtures/match.fun")}`;

  it("suggests missing schema variants for partial match expression", () => {
    const source = `
export schema Shape =
  | Circle(radius: Number)
  | Rect(width: Number, height: Number)
  | Point

export area = (shape: Shape) =>
  match shape
    | Circle(r) => 1
`;
    const actions = findFillMatchArmsCodeActions(source, uri, {
      start: { line: 7, character: 2 },
      end: { line: 8, character: 10 },
    });

    expect(actions.length).toBe(1);
    expect(actions[0]!.title).toBe("Fill missing match arms (Rect, Point)");
    expect(actions[0]!.kind).toBe("quickfix");
    const edit = actions[0]!.edit?.changes?.[uri]?.[0];
    expect(edit).toBeDefined();
    expect(edit?.newText).toContain("| Rect(width, height) => ???");
    expect(edit?.newText).toContain("| Point => ???");
  });

  it("suggests all variants when match has no arms yet", () => {
    const source = `
export schema Color =
  | Red
  | Green
  | Blue

export name = (c: Color) =>
  match c
`;
    const actions = findFillMatchArmsCodeActions(source, uri, {
      start: { line: 7, character: 2 },
      end: { line: 7, character: 9 },
    });

    expect(actions.length).toBe(1);
    expect(actions[0]!.title).toBe(
      "Fill missing match arms (Red, Green, Blue)",
    );
    const edit = actions[0]!.edit?.changes?.[uri]?.[0];
    expect(edit?.newText).toContain("| Red => ???");
    expect(edit?.newText).toContain("| Green => ???");
    expect(edit?.newText).toContain("| Blue => ???");
  });

  it("suggests missing Option arms", () => {
    const source = `
export unwrap = (opt: Option<Number>) =>
  match opt
    | Some(val) => val
`;
    const actions = findFillMatchArmsCodeActions(source, uri, {
      start: { line: 2, character: 2 },
      end: { line: 3, character: 10 },
    });

    expect(actions.length).toBe(1);
    expect(actions[0]!.title).toContain("None");
    const edit = actions[0]!.edit?.changes?.[uri]?.[0];
    expect(edit?.newText).toContain("| None => ???");
  });

  it("does not suggest code action when all variants or wildcard are present", () => {
    const source = `
export schema Status =
  | Active
  | Inactive

export check = (s: Status) =>
  match s
    | Active => 1
    | Inactive => 0
`;
    const actions = findFillMatchArmsCodeActions(source, uri, {
      start: { line: 6, character: 2 },
      end: { line: 8, character: 10 },
    });

    expect(actions.length).toBe(0);
  });

  it("handles textDocument/codeAction via FunkScriptLspServer", async () => {
    const server = new FunkScriptLspServer();
    server.onInitializeHandler({
      capabilities: {},
      rootUri: `file://${process.cwd()}`,
    } as any);

    const docUri = `file://${process.cwd()}/test-match.fun`;
    const source = `
export schema Animal =
  | Dog(name: String)
  | Cat(name: String)

export sound = (a: Animal) =>
  match a
    | Dog(n) => "woof"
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
        start: { line: 6, character: 2 },
        end: { line: 7, character: 10 },
      },
      context: { diagnostics: [] },
    });

    expect(actions).toBeDefined();
    const matchAction = actions.find((a: any) =>
      a.title.includes("Fill missing match arms"),
    );
    expect(matchAction).toBeDefined();
    expect(matchAction!.title).toContain("Cat");
  });
});

function suggestedArms(source: string) {
  const uri = "file:///match.fun";
  return findFillMatchArmsCodeActions(source, uri, {
    start: { line: 1, character: 0 },
    end: { line: 2, character: 0 },
  })[0]?.edit?.changes?.[uri]?.[0]?.newText.trim();
}

it.each([
  ["Success(x)", "Failure(failure)"],
  ["Failure(e)", "Success(success)"],
])("completes Effect Result after %s", (existing, missing) => {
  expect(
    suggestedArms(`export show = (value: Result<String, String>) =>
  match value
    | ${existing} => 1`),
  ).toBe(`| ${missing} => ???`);
});

it("resolves match types in their own lexical scope", () => {
  const source = `export show = (value: Option<Number>) =>
  match value
    | _ when true => 1`;
  expect(
    suggestedArms(source + "\nexport second = (value: String) => value"),
  ).toContain("Some(value)");
  expect(
    suggestedArms(
      source.replace("Option<Number>", "String") +
        "\nexport second = (value: Option<Number>) => value",
    ),
  ).toBeUndefined();
});

it.each(["Some(n) when n > 3", "Some(3)", "Some(Some(n))"])(
  "keeps a fallback for partial %s",
  (pattern) => {
    expect(
      suggestedArms(`export show = (value: Unknown) =>
  match value
    | ${pattern} => 1
    | None => 0`),
    ).toBe("| Some(value) => ???");
  },
);
