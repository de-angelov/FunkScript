import { describe, expect, it } from "vitest";
import { findFillMatchArmsCodeActions } from "../src/lsp/match-arms.js";

const uri = "file:///tmp/nullish-actions.fun";
const range = {
  start: { line: 1, character: 0 },
  end: { line: 5, character: 0 },
};

describe("JSNullish match completion", () => {
  it("completes Some and counts bare None as both absence cases", () => {
    const source = `export show = (value: JSNullish<String>) =>
  match value
    | Some(text) => text`;
    const inserted = findFillMatchArmsCodeActions(source, uri, range)[0]!.edit!
      .changes![uri]![0]!.newText;
    expect(inserted).toContain("| None(Null) => ???");
    expect(inserted).toContain("| None(Undefined) => ???");
    expect(
      findFillMatchArmsCodeActions(
        source + '\n    | None => "missing"',
        uri,
        range,
      ),
    ).toEqual([]);
  });

  it("offers both nullish arms on required NullishOr fields", () => {
    const source = `schema Props = { text: String |> NullishOr }
export show = (props: Props) =>
  match props.text
    | Some(text) => text`;
    const action = findFillMatchArmsCodeActions(source, uri, range)[0]!;
    const inserted = action.edit!.changes![uri]![0]!.newText;
    expect(inserted).toContain("| None(Null) => ???");
    expect(inserted).toContain("| None(Undefined) => ???");
  });

  it("suggests each missing nullish case", () => {
    const source = `export show = (value: JSNullish<String>) =>
  match value
    | Some(text) => text`;
    const action = findFillMatchArmsCodeActions(source, uri, range)[0]!;
    const inserted = action.edit!.changes![uri]![0]!.newText;
    expect(inserted).toContain("| None(Null) => ???");
    expect(inserted).toContain("| None(Undefined) => ???");
    expect(inserted).not.toContain("Some");
  });

  it("counts only unguarded branches and treats a None binding as both nullish cases", () => {
    const source = `export show = (value: JSNullish<String>) =>
  match value
    | Some(text) when text.length #= 0 => "empty"
    | None(reason) => "missing"`;
    const inserted = findFillMatchArmsCodeActions(source, uri, range)[0]!.edit!
      .changes![uri]![0]!.newText;
    expect(inserted).toContain("| Some(value) => ???");
    expect(inserted).not.toContain("None");
  });

  it("understands inline JSX-style props without mixing parameter scopes", () => {
    const source = `export view = (props: { text: JSNullish<String> }) =>
  match props.text
    | None(Null) => "null"`;
    const inserted = findFillMatchArmsCodeActions(source, uri, range)[0]!.edit!
      .changes![uri]![0]!.newText;
    expect(inserted).toContain("| Some(value) => ???");
    expect(inserted).toContain("| None(Undefined) => ???");
    expect(inserted).not.toContain("None(Null)");
  });

  it("does not treat a different function's matching parameter as JSNullish", () => {
    const source = `first = (value: JSNullish<String>) => value
export show = (value: Unknown) =>
  match value
    | Some(text) => text`;
    // Some alone suggests the ordinary Option case, never raw nullish cases.
    const action = findFillMatchArmsCodeActions(source, uri, range)[0]!;
    expect(action.edit!.changes![uri]![0]!.newText.trim()).toBe(
      "| None => ???",
    );
  });

  it("does not offer an action after complete matching", () => {
    const source = `export show = (value: JSNullish<String>) =>
  match value
    | Some(text) => text
    | None(reason) => "missing"`;
    expect(findFillMatchArmsCodeActions(source, uri, range)).toEqual([]);
  });

  it("tracks BindingDeclaration annotations and OrPattern arms for JSNullish", () => {
    const source = `export out = () =>
  value: JSNullish<String> = "hi"
  => match value
    | None(Null) | None(Undefined) => "missing"`;
    const inserted = findFillMatchArmsCodeActions(source, uri, {
      start: { line: 2, character: 5 },
      end: { line: 2, character: 5 },
    })[0]!.edit!.changes![uri]![0]!.newText;
    expect(inserted).toContain("| Some(value) => ???");
    expect(inserted).not.toContain("None(Null)");
    expect(inserted).not.toContain("None(Undefined)");
  });
});
