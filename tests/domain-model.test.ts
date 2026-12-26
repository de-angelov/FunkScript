import { expect, it } from "vitest";
import { Lexer } from "../src/lexer/lexer.js";
import { Parser } from "../src/parser/parser.js";
import {
  resolveRuleSettings,
  type RuleSettings,
} from "../src/compiler/rule-settings.js";
import { checkAuthoringRules } from "../src/compiler/rules/authoring.js";
import { createAuthoringReport } from "../src/compiler/rules/authoring-report.js";

function review(source: string, rules: RuleSettings = { strict: true }) {
  const settings = resolveRuleSettings(rules);
  const ast = new Parser(new Lexer(source).tokenize()).parse();
  const results: unknown[] = [];
  const report = createAuthoringReport(
    settings,
    (span, code, message, category) => {
      if (
        [
          "DUPLICATE_SCHEMA",
          "INVALID_STATE",
          "SENTINEL_VALUE",
          "LOSSY_FALLBACK",
        ].includes(code)
      )
        results.push([code, span?.start.line, category, message]);
    },
  );
  checkAuthoringRules(ast, settings, report);
  return results;
}

it("compares data schemas independently of field order and preserves domain differences", () => {
  const source = `schema User = { id: UserId, names: Array<String> }
schema Copy = { names: Array<String>, id: UserId }
schema Article = { id: ArticleId, names: Array<String> }
schema PartialUser = { id: UserId, names: Array<String> |> optionalKey }
schema WithDefault = { id: UserId, names: Array<String> = [] }
schema One = { value: String }
schema Two = { value: String }`;
  expect(review(source)).toEqual([
    ["DUPLICATE_SCHEMA", 2, "warning", expect.stringContaining("'User'")],
  ]);
  expect(review(source, {})).toEqual([]);
  expect(review(source, { strict: true, noDuplicateSchema: "off" })).toEqual(
    [],
  );
});

it("only groups related state flags and respects configured errors", () => {
  const source = `schema Page = {
  isLoading: Boolean
  loaded: Boolean
}
schema Account = { isSignedIn: Boolean, isSignedOut: Boolean }
schema Separate = { isLoading: Boolean, isSignedIn: Boolean, error: String }
schema Preferences = { dark: Boolean, public: Boolean }`;
  expect(review(source, { noInvalidState: "error" })).toEqual([
    ["INVALID_STATE", 3, "error", expect.stringContaining("isLoading, loaded")],
    [
      "INVALID_STATE",
      5,
      "error",
      expect.stringContaining("isSignedIn, isSignedOut"),
    ],
  ]);
});

it("locates missing ID placeholders without treating counts as IDs", () => {
  expect(
    review(`viewer = (user) => match user
  | Some(account) => account.id
  | None => 0
key = (opt) => match opt | None => "" | Some(userId) => userId
count = (opt) => match opt | Some(row) => row.count | None => 0
other = (opt) => match opt | Some(row) => fallback.id | None => 0
valid = (opt) => match opt | Some(row) => row.id | None => defaultId`),
  ).toEqual([
    ["SENTINEL_VALUE", 3, "warning", expect.any(String)],
    ["SENTINEL_VALUE", 4, "warning", expect.any(String)],
  ]);
});

it("distinguishes empty decode fallbacks from ordinary Option defaults", () => {
  const source = `decode = Schema.decodeUnknownOption(Items)
first = (body) => decode(body) |> getOrElse(() => [])
second = (body) => Option.getOrElse(Schema.decodeUnknownOption(Items)(body), () => { items: [], count: 0 })
third = (body) => body |> Schema.decodeUnknownOption(Items) |> Option.getOrElse(() => [])
fourth = (body) =>
  parsed = Schema.decodeUnknownOption(Items)(body)
  => match parsed | Some(items) => items | None => []
ordinary = (items) => items |> getOrElse(() => [])
shadowed = (decode, body) => decode(body) |> getOrElse(() => [])
recovery = (body) => decode(body) |> getOrElse(() => cachedItems)
unknown = (body) => decodeSomething(body) |> getOrElse(() => [])`;
  expect(review(source)).toEqual(
    [2, 3, 4, 7].map((line) => [
      "LOSSY_FALLBACK",
      line,
      "warning",
      expect.any(String),
    ]),
  );
});
