import { Effect, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { typeCheckVirtualFiles } from "../src/compiler/check.js";
import { findDefinition } from "../src/lsp/definition.js";
import { findHover } from "../src/lsp/hover.js";
import { format } from "../src/formatter/index.js";
import {
  compile,
  execute,
  expectCompileError,
  typeCheck,
} from "./helpers/index.js";

const payload = `export schema FieldIssue = {
  field: String |> check(isMinLength(2))
  message: String
}`;
const errors = `export error ValidationError = FieldIssue
export error RegistrationError = FieldIssue
export schema AppError = | ValidationError | RegistrationError`;
const handler = `export read = (e: AppError) =>
  match e
    | ValidationError(f, m) => "{f}: {m}"
    | RegistrationError(f, m) => "{m}: {f}"`;
const source = [payload, errors, handler].join("\n");

describe("named error payloads", () => {
  it("shows the named payload and navigates to its declaration", () => {
    const uri = "file:///test.fun";
    const line = payload.split("\n").length;
    const hover = findHover(source, uri, { line, character: 14 });
    expect((hover?.contents as { value: string }).value).toContain(
      "error ValidationError = FieldIssue",
    );
    const definition = findDefinition(source, uri, { line, character: 32 });
    expect(definition).toMatchObject({ range: { start: { line: 0 } } });
  });
  it("reuses the record validator, keeps distinct tags, and binds fields in order", async () => {
    const formatted = format(source);
    expect(formatted).toContain("export error ValidationError = FieldIssue");
    expect(format(formatted)).toBe(formatted);
    const result = await typeCheck(formatted, "named-error.fun");
    expect(result.success, result.formattedOutput).toBe(true);
    const { ValidationError, RegistrationError, AppError, read } =
      await execute(formatted);
    const input = { field: "email", message: "invalid" };
    const first = ValidationError(input);
    const second = RegistrationError(input);
    expect(first._tag).toBe("ValidationError");
    expect(second._tag).toBe("RegistrationError");
    expect(first.constructor).not.toBe(second.constructor);
    expect(read(first)).toBe("email: invalid");
    expect(read(second)).toBe("invalid: email");
    expect(
      read(
        Schema.decodeUnknownSync(AppError)({
          ...input,
          _tag: "ValidationError",
        }),
      ),
    ).toBe("email: invalid");
    expect(() => ValidationError({ ...input, field: "x" })).toThrow();
    expect(() =>
      Schema.decodeUnknownSync(AppError)({
        ...input,
        field: "x",
        _tag: "RegistrationError",
      }),
    ).toThrow();
    expect(() =>
      Schema.decodeUnknownSync(AppError)({ ...input, _tag: "Other" }),
    ).toThrow();
  });
  it("checks imports, renamed payloads and union matching through a barrel", async () => {
    const files = {
      "tests/payloads.fun": payload,
      "tests/errors.fun":
        'import { FieldIssue as Issue } from "./payloads.fun"\n' +
        errors.replaceAll("FieldIssue", "Issue") +
        "\n" +
        handler.replace("export read", "export readHere"),
      "tests/barrel.fun": 'export { AppError } from "./errors.fun"',
      "tests/use.fun": 'import { AppError } from "./barrel.fun"\n' + handler,
    };
    const result = await Effect.runPromise(
      typeCheckVirtualFiles(files, { compilerOptions: { rootDir: "." } }),
    );
    expect(result.success, result.formattedOutput).toBe(true);
  });
  it("rejects wrong constructor arguments and incompatible error tags", async () => {
    const result = await typeCheck(
      source +
        `
export bad = ValidationError({field:42})
export mix = (e: RegistrationError): ValidationError => e`,
      "invalid-error.fun",
    );
    expect(result.success).toBe(false);
    const messages = result.diagnostics.map((d) => d.message).join("\n");
    expect(messages).toMatch(/number|field|message/);
    expect(messages).toMatch(/RegistrationError/);
  });
  it("rejects static, missing, generic, late and conflicting payloads", async () => {
    for (const prefix of [
      "",
      "schema Payload = String |> check(isMinLength(1))\n",
      "schema Payload = { run: () => String }\n",
      "schema Payload<T> = { value: T }\n",
      'import type { Payload } from "./types.js"\n',
    ])
      await expectCompileError(
        prefix + "error Bad = Payload",
        /runtime record schema/,
      );
    await expectCompileError(
      "error Bad = Payload\nschema Payload = { message: String }",
      /before error/,
    );
    await expectCompileError(
      "schema Payload = { _tag: String }\nerror Bad = Payload",
      /_tag/,
    );
    await expectCompileError(
      "error Bad<T extends String> = Payload",
      /inline fields/,
    );
  });
  it("keeps the original schema when decoding defaults and transforms", async () => {
    const code = `import { Schema } from "effect"
schema Issue = { label: Schema.Trim, count: Number = 1 }
error First = Issue
error Second = Issue
export schema Problem = | First | Second`;
    const { typescript } = await compile(code);
    expect(typescript).toContain('("First", Issue)');
    const { Problem } = await execute(code);
    expect(
      Schema.decodeUnknownSync(Problem)({ _tag: "First", label: " name " }),
    ).toMatchObject({ label: "name", count: 1 });
  });
});
