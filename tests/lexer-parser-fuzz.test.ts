import { describe, expect, it } from "vitest";
import { Lexer } from "../src/lexer/lexer.js";
import type { Token } from "../src/lexer/tokens.js";
import { Parser } from "../src/parser/parser.js";

const ALPHABET =
  "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_ " +
  "\n\t(){}[]<>,.:;|&+-*/%=!?'\"\\`#@$";

const VALID_SNIPPETS = [
  `export schema Shape =
  | Circle(radius: Number)
  | Rect(width: Number, height: Number)`,
  `export area = (shape: Shape) =>
  match shape
    | Circle(r) => Math.PI * r * r
    | Rect(w, h) => w * h`,
  `export fetch = (id: String) =>
  effect {
    value <- Effect.succeed(id)
    => value
  }`,
  `export pipeline = [1, 2, 3] |> Array.map((n) => n * 2) |> Array.filter((n) => n > 2)`,
  `export updated = { ...user, address.city: "Sofia" }`,
];

const nextRandom = (seed: number) => {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
};

const randomSource = (random: () => number, maxLength: number): string => {
  const length = Math.floor(random() * (maxLength + 1));
  let source = "";
  for (let index = 0; index < length; index += 1) {
    source += ALPHABET[Math.floor(random() * ALPHABET.length)];
  }
  return source;
};

const checkInput = (source: string): void => {
  let tokens: Token[];
  try {
    tokens = new Lexer(source, "fuzz.fun").tokenize();
  } catch (error) {
    expect(error).toBeInstanceOf(Error);
    return;
  }

  try {
    new Parser(tokens, "fuzz.fun", source).parse();
  } catch (error) {
    expect(error).toBeInstanceOf(Error);
  }
};

describe("lexer and parser fuzz harness", () => {
  it("handles random source text without non-Error crashes", () => {
    const random = nextRandom(0xc0ffee);
    for (let caseIndex = 0; caseIndex < 500; caseIndex += 1) {
      checkInput(randomSource(random, 240));
    }
  });

  it("handles truncated valid programs at every parser boundary", () => {
    for (const snippet of VALID_SNIPPETS) {
      for (let end = 0; end <= snippet.length; end += 5) {
        checkInput(snippet.slice(0, end));
      }
    }
  });
});
