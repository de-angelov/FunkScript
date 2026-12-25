import { describe, expect, it } from "vitest";
import { Effect, Schema } from "effect";
import { z } from "zod";
import * as v from "valibot";
import { fromZod, toZod, fromValibot, toValibot } from "funkscript/schema";
import { compileString } from "../src/compiler.js";
import { format } from "../src/formatter/index.js";

describe("funkscript/schema", () => {
  it("shares validators across both libraries", () => {
    const name = fromZod(z.string().trim());
    expect(v.parse(toValibot(name), " Ada ")).toBe("Ada");
    const positive = fromValibot(v.pipe(v.number(), v.minValue(1)));
    expect(toZod(positive).safeParse(0).success).toBe(false);
    expect(Schema.decodeUnknownSync(positive)(1)).toBe(1);
  });

  it("keeps the authored import when formatting and erases just fromTs when compiling", async () => {
    const source = `import { fromTs, fromZod, fromValibot } from "funkscript/schema"
import type { User as UserType } from "./fixtures/imported-schemas/model"

export User = fromTs(UserType)
export wrapZod = fromZod
export wrapValibot = fromValibot
`;
    expect(format(source)).toContain(source.split("\n")[0]);
    const { typescript } = await Effect.runPromise(
      compileString(source, "tests/schema-adapters.fun"),
    );
    expect(typescript).toContain(
      'import { fromZod, fromValibot } from "funkscript/schema"',
    );
    expect(typescript).toContain("const User = Schema.Struct(");
    expect(typescript).not.toContain("fromTs");
  });

  it("preserves aliases and nested type arguments", () => {
    const source = `import { fromTs as derive } from "funkscript/schema"

export Page = derive(PageType<UserType>)
`;
    expect(format(source)).toBe(source);
    expect(() =>
      format(source.replace("PageType<UserType>", "UserType, Other")),
    ).toThrow();
  });

  it.each(["Zod", "Valibot"])(
    "loads only the %s module for named imports",
    async (library) => {
      const source = `import { fromTs, from${library} as wrap, to${library} } from "funkscript/schema"`;
      const { typescript } = await Effect.runPromise(compileString(source));
      expect(typescript).toContain(
        `import { from${library} as wrap, to${library} } from "funkscript/${library.toLowerCase()}"`,
      );
      expect(typescript).not.toContain("fromTs");
    },
  );
});
