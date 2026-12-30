import { describe, expect, it } from "vitest";
import { complete } from "../src/lsp/completion.js";

describe("completion recovery from partial source", () => {
  it("returns schema and service members when field types are invalid", () => {
    const schemaSource =
      "schema User = {\n  name: string\n  age: number\n}\nUser.";
    const schemaItems = complete(
      schemaSource,
      "file:///project/main.fun",
      { line: 4, character: 5 },
      [{ uri: "file:///project/main.fun", text: schemaSource }],
    );
    expect(schemaItems.map((item) => item.label)).toEqual(["age", "name"]);
    expect(schemaItems.find((item) => item.label === "name")?.detail).toBe(
      "string",
    );

    const serviceSource =
      "service Svc = {\n  foo: (x: string) => Effect<String>\n}\nSvc.";
    const serviceItems = complete(
      serviceSource,
      "file:///project/main.fun",
      { line: 3, character: 4 },
      [{ uri: "file:///project/main.fun", text: serviceSource }],
    );
    expect(serviceItems.map((item) => item.label)).toEqual(["foo"]);
    expect(serviceItems[0]?.detail).toBe("(x: string) => Effect<String>");
  });

  it("recovers declarations after lexer errors and unlexable names", () => {
    const afterLexerError =
      "bad = a && b\nschema User = {\n  name: String\n}\nUser.";
    const items = complete(
      afterLexerError,
      "file:///project/main.fun",
      { line: 4, character: 5 },
      [{ uri: "file:///project/main.fun", text: afterLexerError }],
    );
    expect(items.map((item) => item.label)).toEqual(["name"]);

    const dollarName = "schema User$Data = {\n  id: String\n}\nUser$Data.";
    const dollarItems = complete(
      dollarName,
      "file:///project/main.fun",
      { line: 3, character: 10 },
      [{ uri: "file:///project/main.fun", text: dollarName }],
    );
    expect(dollarItems.map((item) => item.label)).toEqual(["id"]);

    const recordName =
      "Icons$Data = {\n  Check: 1,\n  Close: 2,\n}\nIcons$Data.";
    const recordItems = complete(
      recordName,
      "file:///project/main.fun",
      { line: 4, character: 11 },
      [{ uri: "file:///project/main.fun", text: recordName }],
    );
    expect(recordItems.map((item) => item.label)).toEqual(["Check", "Close"]);
  });

  it("recovers record members and component props from incomplete buffers", () => {
    const recordSource = "Icons = {\n  Check: 1,\n  Close: @\n}\nIcons.";
    const recordItems = complete(
      recordSource,
      "file:///project/main.fun",
      { line: 4, character: 6 },
      [{ uri: "file:///project/main.fun", text: recordSource }],
    );
    expect(recordItems.map((item) => item.label)).toEqual(["Check", "Close"]);

    const componentSource = [
      "bad = a && b",
      "Badge = (props: { tone: String, count: Number }) => <span>{props.count}</span>",
      "view = () =>",
      "  <Badge",
      '    tone="info"',
      "    co",
    ].join("\n");
    const propItems = complete(
      componentSource,
      "file:///project/app.funx",
      { line: 5, character: 6 },
      [{ uri: "file:///project/app.funx", text: componentSource }],
    );
    expect(propItems.map((item) => item.label)).toContain("count");
    expect(propItems.find((item) => item.label === "count")?.detail).toBe(
      "Number",
    );
  });

  it("merges recovered exports for namespace completion", () => {
    const iconsUri = "file:///project/icons.fun";
    const iconsText =
      "export good = 1\nexport schema Bad = {\n  x: string\n}\n";
    const appUri = "file:///project/app.fun";
    const appText = 'import * as Icons from "./icons.fun"\nIcons.';
    const items = complete(appText, appUri, { line: 1, character: 6 }, [
      { uri: iconsUri, text: iconsText },
      { uri: appUri, text: appText },
    ]);
    const labels = items.map((item) => item.label);
    expect(labels).toContain("good");
    expect(labels).toContain("Bad");
  });
});
