import { describe, expect, it } from "vitest";
import { complete } from "../src/lsp/completion.js";
import { findDefinition } from "../src/lsp/definition.js";
import { findHover } from "../src/lsp/hover.js";
import { findWorkspaceDefinition } from "../src/lsp/navigation.js";

describe(".funx LSP Completion, Definition, and Hover", () => {
  describe("Completion gating (.funx vs .fun)", () => {
    it("gates JSX completions to .funx files only and excludes .fun files", () => {
      const funSource = "shown = true\n<d\n";
      const funItems = complete(
        funSource,
        "file:///project/logic.fun",
        { line: 1, character: 2 },
        [{ uri: "file:///project/logic.fun", text: funSource }],
      );
      expect(funItems.map((i) => i.label)).not.toContain("div");

      const funClosing = "<div>\n</\n";
      const funClosingItems = complete(
        funClosing,
        "file:///project/logic.fun",
        { line: 1, character: 2 },
        [{ uri: "file:///project/logic.fun", text: funClosing }],
      );
      expect(funClosingItems.map((i) => i.label)).not.toContain("div");

      const funxItems = complete(
        funSource,
        "file:///project/view.funx",
        { line: 1, character: 2 },
        [{ uri: "file:///project/view.funx", text: funSource }],
      );
      expect(funxItems.map((i) => i.label)).toContain("div");
    });

    it("does not trigger JSX completions on numeric comparisons in .funx", () => {
      const source = "count = 1\nisSmall = count < d";
      const items = complete(
        source,
        "file:///project/view.funx",
        { line: 1, character: 19 },
        [{ uri: "file:///project/view.funx", text: source }],
      );
      expect(items.map((i) => i.label)).not.toContain("div");
    });
  });

  describe("Opening tag & PascalCase component completion", () => {
    it("suggests intrinsic JSX tags and PascalCase components in scope", () => {
      const compsUri = "file:///project/components.funx";
      const compsText = [
        "export schema CardProps = { title: String }",
        "export Card = (props: CardProps) => <div>{props.title}</div>",
      ].join("\n");

      const appUri = "file:///project/app.funx";
      const appText = [
        'import { Card } from "./components.funx"',
        "schema LocalState = { count: Number }",
        "MyButton = (props: { label: String }) => <button>{props.label}</button>",
        "render = () => <",
        "LaterComponent = () => <span />",
      ].join("\n");

      const docs = [
        { uri: compsUri, text: compsText },
        { uri: appUri, text: appText },
      ];

      const items = complete(appText, appUri, { line: 3, character: 16 }, docs);
      const labels = items.map((i) => i.label);

      expect(labels).toContain("div");
      expect(labels).toContain("button");
      expect(labels).toContain("MyButton");
      expect(labels).toContain("Card");
      expect(labels).not.toContain("LocalState");
      expect(labels).not.toContain("LaterComponent");
      expect(labels).not.toContain("effect");

      const filtered = complete(
        appText.replace("render = () => <", "render = () => <My"),
        appUri,
        { line: 3, character: 18 },
        docs,
      );
      expect(filtered.map((i) => i.label)).toEqual(["MyButton"]);
      expect(filtered[0]!.textEdit).toMatchObject({
        range: {
          start: { line: 3, character: 16 },
          end: { line: 3, character: 18 },
        },
        newText: "MyButton",
      });
    });
  });

  describe("Closing tag completion", () => {
    it("suggests matching open tag name for </ and partial </ prefix", () => {
      const source = [
        "view = () =>",
        "  <Card>",
        "    <span>hello</span>",
        "    </",
      ].join("\n");

      const items = complete(
        source,
        "file:///project/app.funx",
        { line: 3, character: 6 },
        [{ uri: "file:///project/app.funx", text: source }],
      );
      expect(items.map((i) => i.label)).toEqual(["Card"]);
      expect(items[0]!.textEdit).toMatchObject({
        range: {
          start: { line: 3, character: 6 },
          end: { line: 3, character: 6 },
        },
        newText: "Card",
      });

      const partialSource = ["view = () =>", "  <Card>", "    </Ca"].join("\n");
      const partialItems = complete(
        partialSource,
        "file:///project/app.funx",
        { line: 2, character: 8 },
        [{ uri: "file:///project/app.funx", text: partialSource }],
      );
      expect(partialItems.map((i) => i.label)).toEqual(["Card"]);
      expect(partialItems[0]!.textEdit).toMatchObject({
        range: {
          start: { line: 2, character: 6 },
          end: { line: 2, character: 8 },
        },
        newText: "Card",
      });
    });
  });

  describe("Component & JSX attribute completion", () => {
    it("suggests props from component schema and common JSX props while excluding already used props", () => {
      const btnUri = "file:///project/Button.funx";
      const btnText = [
        "export schema ButtonProps = {",
        "  label: String",
        "  variant: String",
        "  disabled: Boolean",
        "}",
        "export Button = (props: ButtonProps) => <button>{props.label}</button>",
      ].join("\n");

      const appUri = "file:///project/app.funx";
      const appText = [
        'import { Button } from "./Button.funx"',
        'view = () => <Button label="Save" ',
      ].join("\n");

      const docs = [
        { uri: btnUri, text: btnText },
        { uri: appUri, text: appText },
      ];

      const items = complete(appText, appUri, { line: 1, character: 34 }, docs);
      const labels = items.map((i) => i.label);

      expect(labels).toContain("variant");
      expect(labels).toContain("disabled");
      expect(labels).not.toContain("label");
      expect(labels).toContain("class");
      expect(labels).toContain("onClick");
      expect(labels).toContain("children");
      expect(labels).toContain("key");

      const variantItem = items.find((i) => i.label === "variant");
      expect(variantItem?.detail).toBe("String");
    });

    it("supports multi-line JSX attributes and inline record prop types", () => {
      const source = [
        "Badge = (props: { tone: String, count: Number }) => <span>{props.count}</span>",
        "view = () =>",
        "  <Badge",
        '    tone="info"',
        "    co",
      ].join("\n");

      const items = complete(
        source,
        "file:///project/app.funx",
        { line: 4, character: 6 },
        [{ uri: "file:///project/app.funx", text: source }],
      );
      expect(items.map((i) => i.label)).toContain("count");
      expect(items.find((i) => i.label === "count")?.textEdit).toMatchObject({
        range: {
          start: { line: 4, character: 4 },
          end: { line: 4, character: 6 },
        },
        newText: "count",
      });
    });
  });

  describe("Member-tag completion", () => {
    it("suggests props on a component stored in a record", () => {
      const uri = "file:///project/icon.funx";
      const line = "view = () => <Icons.Check ";
      const text =
        "Icons = { Check: (props: { size: Number }) => <svg /> }\n" + line;
      const items = complete(text, uri, { line: 1, character: line.length }, [
        { uri, text },
      ]);
      expect(items.map((item) => item.label)).toContain("size");
    });
    it("suggests properties/exports of namespace in <Icons.|", () => {
      const iconsUri = "file:///project/icons.funx";
      const iconsText = [
        "export Icons = {",
        "  Check: (props: { size: Number }) => <svg />,",
        "  Close: (props: { size: Number }) => <svg />,",
        "}",
      ].join("\n");

      const appUri = "file:///project/app.funx";
      const appText = [
        'import { Icons } from "./icons.funx"',
        "view = () => <Icons.",
      ].join("\n");

      const docs = [
        { uri: iconsUri, text: iconsText },
        { uri: appUri, text: appText },
      ];

      const items = complete(appText, appUri, { line: 1, character: 20 }, docs);
      expect(items.map((i) => i.label)).toEqual(["Check", "Close"]);

      const filteredText = [
        'import { Icons } from "./icons.funx"',
        "view = () => <Icons.Ch",
      ].join("\n");
      const filtered = complete(
        filteredText,
        appUri,
        { line: 1, character: 22 },
        [
          { uri: iconsUri, text: iconsText },
          { uri: appUri, text: filteredText },
        ],
      );
      expect(filtered.map((i) => i.label)).toEqual(["Check"]);
      expect(filtered[0]!.textEdit).toMatchObject({
        range: {
          start: { line: 1, character: 20 },
          end: { line: 1, character: 22 },
        },
        newText: "Check",
      });
    });

    it("suggests local record binding properties in <LocalIcons.|", () => {
      const source = [
        "LocalIcons = {",
        "  Star: () => <svg />,",
        "  Heart: () => <svg />,",
        "}",
        "view = () => <LocalIcons.",
      ].join("\n");

      const items = complete(
        source,
        "file:///project/app.funx",
        { line: 4, character: 25 },
        [{ uri: "file:///project/app.funx", text: source }],
      );
      expect(items.map((i) => i.label)).toEqual(["Heart", "Star"]);
    });
  });

  describe("JSX expression container completions", () => {
    it("provides normal FunkScript expression, dot, and deferred pipeline completions inside { ... }", () => {
      const source = [
        "schema User = {",
        "  displayName: String",
        "}",
        'greetingText = "hello"',
        "view = (user: User) => <div>{gre",
      ].join("\n");

      const exprItems = complete(
        source,
        "file:///project/app.funx",
        { line: 4, character: 32 },
        [{ uri: "file:///project/app.funx", text: source }],
      );
      expect(exprItems.map((i) => i.label)).toContain("greetingText");
      expect(exprItems.map((i) => i.label)).not.toContain("div");

      const memberSource = [
        "schema User = {",
        "  displayName: String",
        "}",
        "view = () => <div>{User.",
      ].join("\n");
      const memberItems = complete(
        memberSource,
        "file:///project/app.funx",
        { line: 3, character: 24 },
        [{ uri: "file:///project/app.funx", text: memberSource }],
      );
      expect(memberItems.map((i) => i.label)).toContain("displayName");

      const deferredSource = "view = () => <div>{1 |>> tr";
      const deferredItems = complete(
        deferredSource,
        "file:///project/app.funx",
        { line: 0, character: 27 },
        [{ uri: "file:///project/app.funx", text: deferredSource }],
      );
      expect(deferredItems.map((i) => i.label)).toEqual(["try", "tryPromise"]);
    });

    it("provides JSX tag completions for nested JSX inside expression containers", () => {
      const source = "view = (ok: Boolean) => <div>{ok ? <s";
      const items = complete(
        source,
        "file:///project/app.funx",
        { line: 0, character: 37 },
        [{ uri: "file:///project/app.funx", text: source }],
      );
      expect(items.map((i) => i.label)).toContain("span");
    });
  });

  describe("Go to Definition on closing JSX tags", () => {
    it("resolves </MyComponent> to MyComponent's local and imported definitions", () => {
      const localSource = [
        "MyComponent = (props: { title: String }) => <div>{props.title}</div>",
        'view = () => <MyComponent title="hi">content</MyComponent>',
      ].join("\n");

      const openDef = findDefinition(localSource, "file:///project/app.funx", {
        line: 1,
        character: 16,
      });
      const closeDef = findDefinition(localSource, "file:///project/app.funx", {
        line: 1,
        character: 48,
      });
      expect(openDef).not.toBeNull();
      expect(closeDef).toEqual(openDef);
      expect(closeDef).toMatchObject({
        range: { start: { line: 0, character: 0 } },
      });

      const compUri = "file:///project/MyComponent.funx";
      const compText =
        "export MyComponent = (props: { title: String }) => <div>{props.title}</div>\n";
      const appUri = "file:///project/app.funx";
      const appText = [
        'import { MyComponent } from "./MyComponent.funx"',
        'view = () => <MyComponent title="hi">content</MyComponent>',
      ].join("\n");

      const importedCloseDef = findWorkspaceDefinition(
        appText,
        appUri,
        { line: 1, character: 48 },
        [
          { uri: compUri, text: compText },
          { uri: appUri, text: appText },
        ],
      );
      expect(importedCloseDef).toMatchObject({
        uri: compUri,
        range: { start: { line: 0, character: 7 } },
      });
    });
  });

  describe("Hover in .funx files", () => {
    it("resolves hover for <MyComponent>, </MyComponent>, and <Icons.check>", () => {
      const source = [
        "// Renders a stylized action card",
        "MyCard = (props: { title: String }) => <div>{props.title}</div>",
        "Icons = {",
        "  check: (props: { size: Number }) => <svg />,",
        "}",
        'view = () => <MyCard title="Hello"><Icons.check size={16} /></MyCard>',
      ].join("\n");

      const openHover = findHover(source, "file:///project/app.funx", {
        line: 5,
        character: 15,
      });
      expect(openHover?.contents).toMatchObject({
        value: expect.stringContaining("MyCard = (props: { title: String })"),
      });
      expect(openHover?.contents).toMatchObject({
        value: expect.stringContaining("Renders a stylized action card"),
      });

      const closeHover = findHover(source, "file:///project/app.funx", {
        line: 5,
        character: 64,
      });
      expect(closeHover?.contents).toMatchObject({
        value: expect.stringContaining("MyCard = (props: { title: String })"),
      });

      const memberHover = findHover(source, "file:///project/app.funx", {
        line: 5,
        character: 44,
      });
      expect(memberHover?.contents).toMatchObject({
        value: expect.stringContaining(
          "Icons.check = (props: { size: Number })",
        ),
      });
    });

    it("resolves component prop type when hovering a known JSX attribute and avoids keyword/banned false positives", () => {
      const btnUri = "file:///project/Button.funx";
      const btnText = [
        "export schema ButtonProps = {",
        "  // Visual button variant",
        "  variant: String",
        "  disabled: Boolean",
        "}",
        "export Button = (props: ButtonProps) => <button>{props.variant}</button>",
      ].join("\n");

      const appUri = "file:///project/app.funx";
      const appText = [
        'import { Button } from "./Button.funx"',
        'view = () => <Button variant="primary" class="extra" />',
      ].join("\n");

      const docs = [
        { uri: btnUri, text: btnText },
        { uri: appUri, text: appText },
      ];

      const variantHover = findHover(
        appText,
        appUri,
        { line: 1, character: 23 },
        docs,
      );
      expect(variantHover?.contents).toMatchObject({
        value: expect.stringContaining("Button.variant: String"),
      });
      expect(variantHover?.contents).toMatchObject({
        value: expect.stringContaining("Visual button variant"),
      });

      // Hovering `class` JSX attribute must NOT trigger banned-keyword hover
      const classAttrHover = findHover(
        appText,
        appUri,
        { line: 1, character: 41 },
        docs,
      );
      expect(classAttrHover).toBeNull();
    });

    it("does not trigger banned-keyword hover on plain prose inside JSX element children", () => {
      const validSource = "view = () => <div>class of 2026</div>";
      const validHover = findHover(validSource, "file:///project/app.funx", {
        line: 0,
        character: 20,
      });
      expect(validHover).toBeNull();

      // Even when the file fails to lex cleanly and falls back to findHoverInLineText
      const brokenSource = [
        "view = () => <div>class of 2026</div>",
        "broken = !",
      ].join("\n");
      const brokenHover = findHover(brokenSource, "file:///project/app.funx", {
        line: 0,
        character: 20,
      });
      expect(brokenHover).toBeNull();

      // Inside a JSX expression container `{class}`, banned-keyword hover still applies
      const exprSource = "view = () => <div>{class}</div>";
      const exprHover = findHover(exprSource, "file:///project/app.funx", {
        line: 0,
        character: 20,
      });
      expect(exprHover?.contents).toMatchObject({
        value: expect.stringContaining("Disallowed in FunkScript"),
      });
    });

    it("does not show numeric comparison hover on JSX angle brackets", () => {
      const source = "view = () => <div>hello</div>";
      expect(
        findHover(source, "file:///project/app.funx", {
          line: 0,
          character: 13,
        }),
      ).toBeNull();
      expect(
        findHover(source, "file:///project/app.funx", {
          line: 0,
          character: 17,
        }),
      ).toBeNull();
    });
  });
});
