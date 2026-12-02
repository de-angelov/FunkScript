import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { format, checkFormat, Formatter } from "../src/formatter/index.js";
import type { Program } from "../src/ast/types.js";

const fmt = (source: string, indentSize = 2) =>
  format(source, { filename: "component.funx", indentSize });

describe("FunX (.funx) AST-driven JSX Formatter", () => {
  it("formats self-closing elements, components, and member-expression tags", () => {
    const unformatted = [
      `a = <br/>`,
      `b = <Avatar/>`,
      `c = <Icons.Close   size={ 24 }   disabled />`,
    ].join("\n");

    const formatted = fmt(unformatted);
    expect(formatted).toBe(
      [
        `a = <br />`,
        `b = <Avatar />`,
        `c = <Icons.Close size={24} disabled />`,
        ``,
      ].join("\n"),
    );
    expect(fmt(formatted)).toBe(formatted);
    expect(
      checkFormat(formatted, { filename: "component.funx" }).isFormatted,
    ).toBe(true);
  });

  it("formats multiline self-closing and opening tag attributes with 2-space indent", () => {
    const unformatted = [
      `export Btn = () => <button`,
      `    className="btn"`,
      `      disabled={   count   +   1   #=   0 }`,
      `    data-testid="submit"`,
      `  on:click={handleClick}`,
      `>Submit</button>`,
      ``,
      `export Icon = () => <Icons.Alert`,
      `    size={16}`,
      `      title="warn"`,
      `    />`,
    ].join("\n");

    const formatted = fmt(unformatted);
    expect(formatted).toBe(
      [
        `export Btn = () => <button`,
        `  className="btn"`,
        `  disabled={count + 1 #= 0}`,
        `  data-testid="submit"`,
        `  on:click={handleClick}`,
        `>`,
        `  Submit`,
        `</button>`,
        ``,
        `export Icon = () => <Icons.Alert`,
        `  size={16}`,
        `  title="warn"`,
        `/>`,
        ``,
      ].join("\n"),
    );
    expect(fmt(formatted)).toBe(formatted);
  });

  it("formats JSX fragments inline and multiline idempotently", () => {
    const inline = `export Pair = () => <><span>One</span><span>Two</span></>`;
    expect(fmt(inline)).toBe(
      `export Pair = () => <><span>One</span><span>Two</span></>\n`,
    );

    const multiline = [
      `export Page = () => <>`,
      `    <Header />`,
      `  <Main>Body</Main>`,
      `</>`,
    ].join("\n");

    const formatted = fmt(multiline);
    expect(formatted).toBe(
      [
        `export Page = () => <>`,
        `  <Header />`,
        `  <Main>Body</Main>`,
        `</>`,
        ``,
      ].join("\n"),
    );
    expect(fmt(formatted)).toBe(formatted);
  });

  it("formats expressions inside attributes and children rather than slicing raw source", () => {
    const unformatted = `export Counter = (n: Number) => <div   className="box"  count={  n  +  1  }>{  n   *   2  }</div>`;
    const formatted = fmt(unformatted);

    expect(formatted).toBe(
      `export Counter = (n: Number) => <div className="box" count={n + 1}>{n * 2}</div>\n`,
    );
    expect(fmt(formatted)).toBe(formatted);
  });

  it("normalizes nested JSX indentation and preserves inline text + expression runs", () => {
    const unformatted = [
      `export Card = (name: String, items: Array<String>) =>`,
      `  => <section className="card">`,
      `      <header>`,
      `          <h1>Hello, { name }!</h1>`,
      `      </header>`,
      `    <p>`,
      `        Welcome, {  name  }!`,
      `    </p>`,
      `    <div>`,
      `        Intro line`,
      `        <span>Nested</span>`,
      `    </div>`,
      `      <ul>`,
      `        {items |> Array.map((item) => <li   key={item}>{  item  }</li>)}`,
      `      </ul>`,
      `  </section>`,
    ].join("\n");

    const formatted = fmt(unformatted);
    expect(formatted).toBe(
      [
        `export Card = (name: String, items: Array<String>) =>`,
        `  <section className="card">`,
        `    <header>`,
        `      <h1>Hello, {name}!</h1>`,
        `    </header>`,
        `    <p>`,
        `      Welcome, {name}!`,
        `    </p>`,
        `    <div>`,
        `      Intro line`,
        `      <span>Nested</span>`,
        `    </div>`,
        `    <ul>`,
        `      {items |> map((item) => <li key={item}>{item}</li>)}`,
        `    </ul>`,
        `  </section>`,
        ``,
      ].join("\n"),
    );
    expect(fmt(formatted)).toBe(formatted);
  });

  it("normalizes interpolated string attributes and preserves idempotency", () => {
    const unformatted = `export Badge = (variant: String) => <span className="badge-\${variant}">{variant}</span>`;
    const formatted = fmt(unformatted);
    expect(formatted).toBe(
      `export Badge = (variant: String) => <span className="badge-{variant}">{variant}</span>\n`,
    );
    expect(fmt(formatted)).toBe(formatted);
  });

  it("handles JSX inside match arms and effect blocks cleanly", () => {
    const unformatted = [
      `export View = (ready: Boolean) =>`,
      `  match ready`,
      `      | true => <div className="ok"><span>Ready</span></div>`,
      `      | false => <span   className="wait" />`,
    ].join("\n");

    const formatted = fmt(unformatted);
    expect(formatted).toBe(
      [
        `export View = (ready: Boolean) =>`,
        `  match ready`,
        `    | true => <div className="ok"><span>Ready</span></div>`,
        `    | false => <span className="wait" />`,
        ``,
      ].join("\n"),
    );
    expect(fmt(formatted)).toBe(formatted);
  });

  it("formats JSXSpreadAttribute nodes cleanly", () => {
    const span = {
      start: { line: 1, column: 1, offset: 0 },
      end: { line: 1, column: 1, offset: 0 },
    };
    const syntheticAst = {
      kind: "Program",
      span,
      body: [
        {
          kind: "BindingDeclaration",
          id: { kind: "Identifier", name: "el", span },
          isMut: false,
          isJs: false,
          span,
          init: {
            kind: "JSXSelfClosingElement",
            name: { kind: "UpperIdentifier", name: "Button", span },
            attributes: [
              {
                kind: "JSXSpreadAttribute",
                argument: { kind: "Identifier", name: "props", span },
                span,
              },
              {
                kind: "JSXAttribute",
                name: { kind: "Identifier", name: "disabled", span },
                span,
              },
            ],
            span,
          },
        },
      ],
    } as unknown as Program;

    const formatter = new Formatter("", syntheticAst);
    expect(formatter.format()).toBe("el = <Button {...props} disabled />\n");
  });

  it("keeps single-line multi-stage pipelines inline inside JSX expression containers", () => {
    const source = `export Summary = (todos: Array<Todo>) => <div>{StatCard("Active", todos   |>   filter((todo) => not todo.completed)   |>   length)}</div>`;
    const formatted = fmt(source);
    expect(formatted).toBe(
      `export Summary = (todos: Array<Todo>) => <div>{StatCard("Active", todos |> filter((todo) => not todo.completed) |> length)}</div>\n`,
    );
    expect(fmt(formatted)).toBe(formatted);
  });

  it("is idempotent across all .funx fixture and showcase files", () => {
    const funxFiles = [
      "tests/fixtures/formatter/widget.funx",
      "tests/fixtures/benchmarks/widget.funx",
      "examples/reactive-widget.funx",
      "examples/todo-dashboard.funx",
    ];

    for (const file of funxFiles) {
      const fullPath = path.resolve(file);
      if (!fs.existsSync(fullPath)) continue;
      const src = fs.readFileSync(fullPath, "utf-8");
      const pass1 = format(src, { filename: file });
      const pass2 = format(pass1, { filename: file });
      expect(pass2, `Idempotency failure for ${file}`).toBe(pass1);
    }
  });
});
