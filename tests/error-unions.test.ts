import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { match } from "ts-pattern";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { compileString } from "../src/compiler.js";
import { typeCheckVirtualFiles } from "../src/compiler/check.js";

const errors = `
export schema AppError =
  | Missing
  | InvalidInput

export error Missing = {
  key: String
}

export error InvalidInput = {
  field: String
  reason: String
}
`;

const handle = `
export message = (failure: AppError) =>
  match failure
    | Missing(key) => "Missing {key}"
    | InvalidInput(field, reason) => "{field}: {reason}"
`;

describe("unions of declared errors", () => {
  it("decodes member errors with their original tags, classes, and payloads", async () => {
    const compiled = await Effect.runPromise(compileString(errors + handle));
    const js = ts
      .transpileModule(compiled.typescript, {
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.ESNext,
        },
      })
      .outputText.replace(/^import .*;$/gm, "")
      .replace(/\bexport /g, "");
    const { AppError, InvalidInputClass, message } = new Function(
      "Schema",
      "match",
      `${js}\nreturn { AppError, InvalidInputClass: InvalidInput$Class, message };`,
    )(Schema, match);
    const decoded = Schema.decodeUnknownSync(AppError)({
      _tag: "InvalidInput",
      reason: "required",
      field: "title",
    });
    expect(decoded).toBeInstanceOf(InvalidInputClass);
    expect(decoded._tag).toBe("InvalidInput");
    expect(message(decoded)).toBe("title: required");
    expect(() =>
      Schema.decodeUnknownSync(AppError)({
        _tag: "InvalidInput",
        field: "title",
      }),
    ).toThrow();
    expect(() =>
      Schema.decodeUnknownSync(AppError)({ _tag: "Other", key: "title" }),
    ).toThrow();
  });

  it("checks payloads and exhaustiveness after importing the union through a barrel", async () => {
    const source = `import { AppError } from "./barrel.fun"\n${handle}`;
    const files = {
      "src/error-union-fixture/errors.fun": errors,
      "src/error-union-fixture/barrel.fun":
        'export { AppError } from "./errors.fun"',
      "src/error-union-fixture/handler.fun": source,
    };
    const checked = await Effect.runPromise(typeCheckVirtualFiles(files));
    expect(checked.diagnostics).toEqual([]);
    const missingArm = await Effect.runPromise(
      typeCheckVirtualFiles({
        ...files,
        "src/error-union-fixture/handler.fun": source.replace(
          /^ *\| InvalidInput.*$/m,
          "",
        ),
      }),
    );
    expect(missingArm.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ diagnosticCode: "FS_NON_EXHAUSTIVE_MATCH" }),
      ]),
    );
  });
});
