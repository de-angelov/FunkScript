import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { findHover } from "../src/lsp/hover.js";
import { findInlayHints } from "../src/lsp/inlay-hints.js";
import { ParsedDocumentCache } from "../src/lsp/parsed-documents.js";
import {
  findSignatureHelp,
  type SignatureHelpTiming,
} from "../src/lsp/signature-help.js";

const URI = "file:///project/hover.fun";

function hoverAt(source: string, word: string, occurrence = 0): string {
  const pattern = new RegExp(`\\b${word}\\b`, "g");
  let match: RegExpExecArray | null;
  let count = 0;
  while ((match = pattern.exec(source))) {
    if (count++ !== occurrence) continue;
    const before = source.slice(0, match.index);
    const line = before.split("\n").length - 1;
    const character = match.index - before.lastIndexOf("\n") - 1;
    const hover = findHover(source, URI, { line, character });
    return (hover?.contents as { value?: string } | undefined)?.value ?? "";
  }
  throw new Error(`missing ${word} #${occurrence}`);
}

describe("hover consistency", () => {
  it("preserves literal import-like text and whitespace in inferred types", () => {
    const source = `export make = () => ts { "import('audit').Foo  bar" as const }`;
    expect(hoverAt(source, "make")).toContain("\"import('audit').Foo  bar\"");
  });

  it("retains tailrec in declaration and call signatures", () => {
    const source = `export tailrec down = (n: Number): Number =>
  match
    | n <= 0 => 0
    | _ => down(n - 1)`;
    expect(hoverAt(source, "down")).toContain("export tailrec down");
    expect(hoverAt(source, "down", 1)).toBe(hoverAt(source, "down"));
  });

  it("uses one FunkScript signature for declarations and usages", () => {
    const source =
      "export add = (a: Number, b: Number): Number => a + b\nresult = add(1, 2)";
    const declaration = hoverAt(source, "add", 0);
    expect(declaration).toContain(
      "```funkscript\nexport add = (a: Number, b: Number) => Number",
    );
    expect(hoverAt(source, "add", 1)).toBe(declaration);
    expect(hoverAt(source, "a", 0)).toContain("**parameter** `a`");
    expect(hoverAt(source, "a", 1)).toBe(hoverAt(source, "a", 0));
  });

  it("renders service layers, members, and parameters consistently", () => {
    const source = `export service Greeter = {
  greet: (name: String) => Effect<String>
}

export GreeterLive = Greeter {
  greet: (name) => Effect.succeed("Hello, {name}!")
}`;
    expect(hoverAt(source, "Greeter", 0)).toContain("export service Greeter");
    expect(hoverAt(source, "Greeter", 1)).toBe(hoverAt(source, "Greeter", 0));
    expect(hoverAt(source, "GreeterLive", 0)).toContain(
      "**service layer** `GreeterLive`",
    );
    expect(hoverAt(source, "greet", 0)).toContain(
      "greet: (name: String) => Effect<String, Never, Never>",
    );
    expect(hoverAt(source, "greet", 1)).toContain("implements `Greeter`");
    expect(hoverAt(source, "name", 0)).toContain("**parameter** `name`");
  });

  it("recognizes service layers piped through provide(...) locally and across imports", () => {
    const depUri = "file:///database.fun";
    const depSource = `export service Database = {
  ping: () => Effect<String>
}
export DatabaseLive = Database {
  ping: () => Effect.succeed("ok")
}`;
    const profilesUri = "file:///profiles.fun";
    const profilesSource = `import { Database, DatabaseLive } from "./database.fun"
export service Profiles = {
  get: (username: String) => Effect<String>
}
export ProfilesLive =
  Profiles {
    effect {
      db <- Database
      => { get: (_username) => db.ping() }
    }
  }
  |> provide(DatabaseLive)`;
    const mainUri = "file:///main.fun";
    const mainSource = `import { ProfilesLive } from "./profiles.fun"
export layer = ProfilesLive`;
    const docs = [
      { uri: depUri, text: depSource },
      { uri: profilesUri, text: profilesSource },
      { uri: mainUri, text: mainSource },
    ];

    const localHover = hoverAt(profilesSource, "ProfilesLive", 0);
    expect(localHover).toContain("export ProfilesLive = Profiles { ... }");
    expect(localHover).toContain("**service layer**");
    expect(localHover).not.toContain("Unknown");

    const importPos = mainSource.indexOf("ProfilesLive");
    const importedHover =
      (
        findHover(mainSource, mainUri, { line: 0, character: importPos }, docs)
          ?.contents as { value?: string }
      )?.value ?? "";
    expect(importedHover).toContain("export ProfilesLive = Profiles { ... }");
    expect(importedHover).toContain("**service layer**");
    expect(importedHover).toContain("imported from `./profiles.fun`");
    expect(importedHover).not.toContain("Unknown");
  });

  it("keeps schema declarations and references consistent", () => {
    const source = `export schema Person = { name: String }
read = (person: Person) => person.name`;
    const declaration = hoverAt(source, "Person", 0);
    expect(declaration).toContain("export schema Person = { name: String }");
    expect(declaration).toContain("**Data schema** `Person`");
    expect(hoverAt(source, "Person", 1)).toBe(declaration);
    expect(hoverAt(source, "name", 0)).toContain("name: String");
    expect(hoverAt(source, "name", 1)).toContain("person.name: String");
  });

  it("preserves multiline schemas and explains generic/contract schemas", () => {
    const source = `export schema Color =
  | "red"
  | "blue"
export schema Page<A> = { items: Array<A> }
export schema Handler<A> = { handle: (value: A) => Void }`;
    expect(hoverAt(source, "Color")).toContain(
      'schema Color =\n  | "red"\n  | "blue"',
    );
    expect(hoverAt(source, "Page")).toContain("Generic data schema");
    expect(hoverAt(source, "Page")).toContain("Page(schemaForA)");
    expect(hoverAt(source, "Handler")).toContain("Compile-time contract");
  });

  it("does not borrow keyword docs for unrelated members", () => {
    const source = `export schema Person = { map: String }
values = [1, 2]
result = values.map((n) => n + 1)`;
    expect(hoverAt(source, "map", 1)).not.toContain("Effect.map");
  });

  it("keeps native array member hovers FunkScript-first", () => {
    const source = `xs = [1, 2, 3]
size = xs.length
mapped = xs.map((value) => value + 1)
count = (xs: Array<Number>) => xs.length`;
    const length = hoverAt(source, "length");
    const map = hoverAt(source, "map");
    const parameterLength = hoverAt(source, "length", 1);

    expect(length).toContain("```funkscript\nxs.length: Number");
    expect(length).not.toContain("**TypeScript:**");
    expect(length).not.toContain("```ts");
    expect(map).toContain("```funkscript\nxs.map:");
    expect(map).not.toContain("```ts");
    expect(parameterLength).toContain("```funkscript\nxs.length: Number");
  });

  it("labels raw native TypeScript hovers without rewriting native types", () => {
    const hover = hoverAt("answer = Math.max(1, 2)", "max");

    expect(hover).toContain("```ts\nmax:");
    expect(hover).toContain("**Native TypeScript**");
    expect(hover).toContain("number");
    expect(hover).not.toContain("Number");
  });

  it("does not confuse a record literal key with a schema field", () => {
    const source = `export schema Person = { name: String }
p = { name: "Ada" }
x = p.name`;
    const key = hoverAt(source, "name", 1);
    expect(key).toContain("name: String");
    expect(key).toContain("**property**");
    expect(key).not.toContain("**field**");
    expect(hoverAt(source, "name", 2)).toContain("p.name: String");
  });

  it("renders unannotated parameter inference in FunkScript spelling", () => {
    const source = `export service Greeter = {
  greet: (name: String) => Effect<String>
}

export GreeterLive = Greeter {
  greet: (name) => Effect.succeed("Hello, {name}!")
}`;
    const parameter = hoverAt(source, "name", 1);
    expect(parameter).toContain("name: String");
    expect(parameter).toContain("**parameter**");
    expect(parameter).not.toContain("```ts");
  });

  it("flags implicit any on parameters without contextual inference", () => {
    const source = "export add = (a, b) => a + b";
    const parameter = hoverAt(source, "a", 0);
    expect(parameter).toContain("a: Unknown");
    expect(parameter).toContain("**parameter**");
    expect(parameter).toContain("Implicit `any`");
    expect(parameter).not.toContain("```ts");
  });

  it("normalizes coarse record property types", () => {
    const source = `p = { nested: { age: 3 }, xs: [1, 2] }
a = p.nested
b = p.xs`;
    expect(hoverAt(source, "nested", 0)).toContain("nested: { age: Number; }");
    expect(hoverAt(source, "nested", 1)).toContain(
      "p.nested: { age: Number; }",
    );
    expect(hoverAt(source, "xs", 0)).toContain("xs: Array<Number>");
    expect(hoverAt(source, "xs", 1)).toContain("p.xs: Array<Number>");
    expect(hoverAt(source, "nested", 0)).toContain("**property**");
  });

  it("omits a TypeScript line that repeats the FunkScript signature", () => {
    const hover = hoverAt("x = 5", "x");
    expect(hover).toContain("x: 5");
    expect(hover).not.toContain("**TypeScript:**");

    const litAny = hoverAt('label = "any"', "label");
    expect(litAny).not.toContain("**TypeScript:**");
  });

  it("shows the TypeScript line when normalization loses `any` into `Unknown`", () => {
    const source = `export echo = (x) => x
export val = echo(1)`;
    const echoHover = hoverAt(source, "echo");
    expect(echoHover).toContain("**TypeScript:** `(x: any) => any`");

    const valHover = hoverAt(source, "val");
    expect(valHover).toContain("export val: Unknown");
    expect(valHover).toContain("**TypeScript:** `any`");
  });

  it("does not let keyword docs shadow local inferred bindings", () => {
    const source = `xs = [1, 2, 3]
result = xs |> map((n) => n + 1)
option = xs |> map((n) => n + 1)`;
    const result = hoverAt(source, "result", 0);
    expect(result).toContain("**binding**");
    expect(result).toContain("result:");
    expect(result).not.toContain("type Result<");
    const option = hoverAt(source, "option", 0);
    expect(option).toContain("**binding**");
    expect(option).not.toContain("type Option<");
  });

  it("hovers unannotated pipeline bindings instead of dropping them", () => {
    const source = `xs = [1, 2, 3]
foo = xs |> map((n) => n + 1)`;
    const hover = hoverAt(source, "foo", 0);
    expect(hover).toContain("**binding**");
    expect(hover).toContain("foo:");
  });

  it("hovers effect blocks without an explicit return type", () => {
    const source = `load = (x: Number) =>
  effect {
    => x
  }`;
    const hover = hoverAt(source, "load", 0);
    expect(hover).toContain("**function**");
    expect(hover).toContain("Effect<Number, Unknown, Unknown>");
  });

  it("infers binary and unary expression types in function properties", () => {
    const source = `p = { add: (n: Number) => n + 1, neg: (n: Number) => -n, flag: (b: Boolean) => not b, str: (s: String) => s + 1, dup: (s: String) => s + s }`;
    expect(hoverAt(source, "add", 0)).toContain("(n: Number) => Number");
    expect(hoverAt(source, "neg", 0)).toContain("(n: Number) => Number");
    expect(hoverAt(source, "flag", 0)).toContain("(b: Boolean) => Boolean");
    expect(hoverAt(source, "str", 0)).toContain("(s: String) => String");
    expect(hoverAt(source, "dup", 0)).toContain("(s: String) => String");
  });

  it("keeps locally bound members ahead of catalog docs", () => {
    const source = `Layer = { scoped: (n: Number) => n }
x = Layer.scoped(1)`;
    const hover = hoverAt(source, "scoped", 0);
    expect(hover).toContain("scoped = (n: Number) => Number");
    expect(hover).not.toContain("Creates a scoped Effect");
  });

  it("hovers generic type parameters and their usages", () => {
    const source = "export identity = <A>(value: A): A => value";
    for (const occurrence of [0, 1, 2]) {
      const hover = hoverAt(source, "A", occurrence);
      expect(hover).toContain("**type parameter**");
      expect(hover).toContain("type A");
    }
  });

  it("shortens expanded generic instantiations with visible type aliases", () => {
    const directory = mkdtempSync(join(process.cwd(), ".tmp-hover-aliases-"));
    try {
      const file = join(directory, "app.fun");
      const source = `import { Component } from "effect/ui"

export schema Person = {
  name: String
  age: Number
  email: String
  bio: String
  image: String
  city: String
  country: String
  phone: String
  website: String
  company: String
  role: String
  active: Boolean
  score: Number
  tags: Array<String>
}

export schema Msg =
  | Renamed(name: String)
  | Aged(age: Number)
  | Saved(person: Person)

export schema Props = {
  route: String
}

export schema PersonUpdate = Component.Update<Person, Msg, Never, Props>

export apply = (step: PersonUpdate, person: Person) => step.set(person)
`;
      writeFileSync(file, source);
      const anchor = source.indexOf("export apply");
      const before = source.slice(0, anchor);
      const hover = findHover(source, pathToFileURL(file).href, {
        line: before.split("\n").length - 1,
        character: "export ".length,
      });
      const value = (hover?.contents as { value?: string })?.value ?? "";

      expect(value).toContain(
        "export apply = (step: PersonUpdate, person: Person) => Component.Step<Person, Msg, Never, Never, {}>",
      );
      expect(value).not.toContain("**TypeScript:**");
      expect(value).not.toContain('import("');
      expect(value).not.toContain("readonly name: string");
      expect(value.length).toBeLessThan(500);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("shortens aliases from imported project modules on member hovers", () => {
    const directory = mkdtempSync(join(process.cwd(), ".tmp-hover-member-"));
    try {
      writeFileSync(
        join(directory, "messages.fun"),
        `export schema Message =
  | First(alpha: String, beta: String, gamma: String)
  | Second(alpha: String, beta: String, gamma: String)
  | Third(alpha: String, beta: String, gamma: String)
  | Fourth(alpha: String, beta: String, gamma: String)
`,
      );
      writeFileSync(
        join(directory, "box.fun"),
        `import { Message } from "./messages.fun"
export schema Box<A> = {
  value: A
  set: (value: A) => A
}
export schema MessageBox = Box<Message>
`,
      );
      const source = `import { MessageBox } from "./box.fun"
export read = (box: MessageBox) => box.set
`;
      const file = join(directory, "app.fun");
      writeFileSync(file, source);
      const match = source.match(/box\.(set)/)!;
      const before = source.slice(0, match.index! + "box.".length);
      const hover = findHover(source, pathToFileURL(file).href, {
        line: before.split("\n").length - 1,
        character: before.length - before.lastIndexOf("\n") - 1,
      });
      const value = (hover?.contents as { value?: string })?.value ?? "";

      expect(value).toContain("box.set: (value: Message) => Message");
      expect(value).not.toContain("readonly alpha");
      expect(value.length).toBeLessThan(500);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("does not report banned syntax for valid member, key, and non-code contexts", () => {
    const hoverTextAt = (source: string, target: string): string => {
      const index = source.indexOf(target);
      const before = source.slice(0, index);
      const hover = findHover(source, URI, {
        line: before.split("\n").length - 1,
        character: index - before.lastIndexOf("\n") - 1,
      });
      return (hover?.contents as { value?: string } | undefined)?.value ?? "";
    };

    const tsSource = "ts { const x: number = 1; class Box {} }";
    for (const target of ["const", "class", ";"]) {
      expect(hoverTextAt(tsSource, target)).not.toContain(
        "Disallowed in FunkScript",
      );
    }
    const comment = "// class const -- &&";
    for (const target of ["class", "const", "--", "&&"]) {
      expect(hoverTextAt(comment, target)).not.toContain(
        "Disallowed in FunkScript",
      );
    }
    expect(hoverTextAt('import { type Foo } from "pkg"', "type")).not.toContain(
      "Disallowed in FunkScript",
    );
    expect(hoverTextAt("x = |>> try(1)", "try")).not.toContain(
      "Disallowed in FunkScript",
    );
    const record = 'r = { type: "x", data: 1 }';
    for (const target of ["type", "data"]) {
      expect(hoverTextAt(record, target)).not.toContain(
        "Disallowed in FunkScript",
      );
    }
    expect(
      hoverTextAt("schema S = { type: String |> optionalKey }", "type"),
    ).not.toContain("Disallowed in FunkScript");
    expect(
      hoverTextAt("schema S = { type: String }\nbroken = !", "type"),
    ).not.toContain("Disallowed in FunkScript");
    expect(
      hoverTextAt('view = () => h.class("auth-page")\nbroken = !', "class"),
    ).not.toContain("Disallowed in FunkScript");
    expect(hoverTextAt("broken = !\n// class", "class")).not.toContain(
      "Disallowed in FunkScript",
    );
    expect(
      hoverTextAt('broken = !\nimport type { Foo } from "pkg"', "type"),
    ).not.toContain("Disallowed in FunkScript");
    expect(
      hoverTextAt('broken = !\nimport {\n  type Foo,\n} from "pkg"', "type"),
    ).not.toContain("Disallowed in FunkScript");
    const brokenTs = "broken = !\nts {\n  class Box {}\n  const x = 1;\n}";
    for (const target of ["class", "const"]) {
      expect(hoverTextAt(brokenTs, target)).not.toContain(
        "Disallowed in FunkScript",
      );
    }
    const brokenTemplate =
      "broken = !\ntext = `line one\nclass const -- &&\nline three`";
    for (const target of ["class", "--", "&&"]) {
      expect(hoverTextAt(brokenTemplate, target)).not.toContain(
        "Disallowed in FunkScript",
      );
    }

    expect(hoverTextAt("class Foo {}", "class")).toContain(
      "Disallowed in FunkScript",
    );
    expect(hoverTextAt("a && b", "&&")).toContain("Disallowed in FunkScript");
  });

  it("hovers dotted and record members whose names are banned keywords", () => {
    const source = `schema Options = { type: String }
ts {
declare const h: { class(name: string): { children(value: string): string } };
}

view = () => h.class("auth-page").children("ok")`;
    const classHover = hoverAt(source, "class", 1);
    expect(classHover).not.toContain("Disallowed in FunkScript");
    expect(classHover).toContain("class: (name: string)");
    const typeHover = hoverAt(source, "type");
    expect(typeHover).not.toContain("Disallowed in FunkScript");
    expect(typeHover).toContain("type: String");
  });

  it("keeps declaration hover when unrelated code has a type error", () => {
    const source = `export service Greeter = {
  greet: (name: String) => Effect<String>
}

export broken: MissingType = 1`;
    expect(hoverAt(source, "Greeter")).toContain("export service Greeter");
  });
});

describe("shared editor import cache", () => {
  function callPositionAt(source: string, marker: string) {
    const offset = source.indexOf(marker) + marker.length;
    const before = source.slice(0, offset);
    const lines = before.split("\n");
    return {
      line: lines.length - 1,
      character: lines.at(-1)!.length,
    };
  }

  it("shares imports across signature help, hover, and inlay hints without stale roots", () => {
    const directory = mkdtempSync(join(tmpdir(), "funkscript-shared-imports-"));
    try {
      const dependencyPath = join(directory, "dependency.fun");
      const consumerPath = join(directory, "consumer.fun");
      const dependencyUri = pathToFileURL(dependencyPath).href;
      const consumerUri = pathToFileURL(consumerPath).href;
      const source = `import { identity } from "./dependency.fun"
export result = identity(1)`;
      const callPosition = callPositionAt(source, "identity(");
      const cache = new ParsedDocumentCache();
      const dependency = (type: string) => ({
        uri: dependencyUri,
        text: `export identity = (input: ${type}) => input`,
      });
      const timings: SignatureHelpTiming[] = [];
      const run = (type: string) => {
        const documents = [dependency(type)];
        const signature = findSignatureHelp(
          source,
          consumerUri,
          callPosition,
          documents,
          cache,
          (timing) => timings.push(timing),
        );
        const hover = findHover(
          source,
          consumerUri,
          { line: 1, character: 10 },
          false,
          documents,
          cache,
        );
        const hints = findInlayHints(
          source,
          consumerUri,
          undefined,
          cache,
          documents,
        );
        return {
          signature: signature?.signatures[0]!.label ?? "",
          hover:
            (hover?.contents as { value?: string } | undefined)?.value ?? "",
          hints: hints.map((hint) => hint.label),
        };
      };

      const first = run("String");
      expect(first.signature).toContain("input: string");
      expect(first.hover).toContain("result: String");
      expect(first.hints).toContain(": string");
      expect(timings.at(-1)?.importCacheHit).toBe(false);

      const repeated = findSignatureHelp(
        source,
        consumerUri,
        callPosition,
        [dependency("String")],
        cache,
        (timing) => timings.push(timing),
      );
      expect(repeated?.signatures[0]!.label).toContain("input: string");
      expect(timings.at(-1)?.importCacheHit).toBe(true);

      const second = run("Number");
      expect(second.signature).toContain("input: number");
      expect(second.hover).toContain("result: Number");
      expect(second.hints).toContain(": number");
      expect(second.hover).not.toContain("result: String");
      expect(timings.at(-1)?.importCacheHit).toBe(false);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("reuses cached imports across body edits and refreshes them after disk dependency edits", () => {
    const directory = mkdtempSync(join(tmpdir(), "funkscript-shared-disk-"));
    try {
      const dependencyPath = join(directory, "dependency.fun");
      const consumerPath = join(directory, "consumer.fun");
      const consumerUri = pathToFileURL(consumerPath).href;
      writeFileSync(
        dependencyPath,
        "export identity = (input: String) => input",
      );
      const source = (body: string) =>
        `import { identity } from "./dependency.fun"\nexport result = ${body}`;
      const cache = new ParsedDocumentCache();
      const timings: SignatureHelpTiming[] = [];
      const request = (text: string) =>
        findSignatureHelp(
          text,
          consumerUri,
          callPositionAt(text, "identity("),
          [],
          cache,
          (timing) => timings.push(timing),
        )?.signatures[0]!.label ?? "";

      expect(request(source("identity(1)"))).toContain("input: string");
      expect(timings.at(-1)?.importCacheHit).toBe(false);
      expect(request(source("identity(2)"))).toContain("input: string");
      expect(timings.at(-1)?.importCacheHit).toBe(true);

      const hover = findHover(
        source("identity(2)"),
        consumerUri,
        { line: 1, character: 10 },
        false,
        [],
        cache,
      );
      expect(
        (hover?.contents as { value?: string } | undefined)?.value ?? "",
      ).toContain("result: String");

      writeFileSync(
        dependencyPath,
        "export identity = (input: Boolean) => input",
      );
      expect(request(source("identity(2)"))).toContain("input: boolean");
      expect(timings.at(-1)?.importCacheHit).toBe(false);
      const hints = findInlayHints(
        source("identity(2)"),
        consumerUri,
        undefined,
        cache,
        [],
      );
      expect(hints.map((hint) => hint.label)).toContain(": boolean");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
