import { execute } from "./helpers/compiler.js";
import { describe, expect, it } from "vitest";
import { Effect } from "effect";
import { compileString } from "../src/compiler.js";

const evaluate = (source: string, names: string[]) =>
  execute(source, { exports: names });

describe("runtime boundary validation", () => {
  it("validates exported JavaScript function arguments before running the body", async () => {
    const { greet } = await evaluate(
      `
export js greet = (name: String) =>
  effect {
    => "Hello, " + name
  }
`,
      ["greet"],
    );

    await expect(greet("Ada")).resolves.toBe("Hello, Ada");
    await expect(greet(42)).rejects.toThrow(/Expected string/);
  });

  it("validates record schemas with an explicit synchronous decoder", async () => {
    const { decodeUser } = await evaluate(
      `
export schema User = {
  name: String
}
export decodeUser = decodeSync(User)
`,
      ["decodeUser"],
    );

    expect(decodeUser({ name: "Ada" })).toEqual({ name: "Ada" });
    expect(() => decodeUser({ name: 42 })).toThrow(/Expected string/);
  });

  it("compiles dict |> decode(TargetSchema) to Schema.decodeUnknownEffect and safely decodes payloads", async () => {
    const source = `
schema VotePayload = {
  countryCode: String
  voteType: String
}

export parseVote = (dict: Unknown) =>
  => dict |> decode(VotePayload)
`;
    const result = await Effect.runPromise(compileString(source));
    expect(result.typescript).toContain(
      "Schema.decodeUnknownEffect(VotePayload)",
    );

    const { parseVote } = await evaluate(source, ["parseVote"]);
    const valid = await Effect.runPromise(
      parseVote({ countryCode: "BG", voteType: "upvote" }) as Effect.Effect<
        any,
        any
      >,
    );
    expect(valid).toEqual({ countryCode: "BG", voteType: "upvote" });

    const failure = await Effect.runPromise(
      Effect.flip(
        parseVote({ countryCode: 123, voteType: "upvote" }) as Effect.Effect<
          any,
          any
        >,
      ),
    );
    expect(failure).toBeDefined();
    expect(failure._tag).toBe("SchemaError");
  });

  it("supports decoding untrusted payloads directly inside effect blocks", async () => {
    const source = `
schema VotePayload = {
  countryCode: String
  voteType: String
}

export processVote = (dict: Unknown) =>
  effect {
    payload <- dict |> decode(VotePayload)
    => payload.countryCode
  }
`;
    const result = await Effect.runPromise(compileString(source));
    expect(result.typescript).toContain(
      "Schema.decodeUnknownEffect(VotePayload)",
    );

    const { processVote } = await evaluate(source, ["processVote"]);
    const country = await Effect.runPromise(
      processVote({ countryCode: "US", voteType: "vote" }) as Effect.Effect<
        any,
        any
      >,
    );
    expect(country).toBe("US");

    const failure = await Effect.runPromise(
      Effect.flip(
        processVote({ countryCode: 42, voteType: "vote" }) as Effect.Effect<
          any,
          any
        >,
      ),
    );
    expect(failure).toBeDefined();
    expect(failure._tag).toBe("SchemaError");
  });
});
