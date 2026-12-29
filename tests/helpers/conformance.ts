import { readFileSync } from "node:fs";
import { expect } from "vitest";
import { format } from "../../src/formatter/index.js";

/**
 * Asserts that formatting the given FunkScript source code is idempotent:
 * formatting once, then formatting that result a second time, produces the identical output.
 *
 * @param source FunkScript source code to format.
 * @param message Optional custom assertion message.
 * @returns The formatted output string from the first pass for further assertions.
 */
export function assertFormattingIdempotent(
  source: string,
  message?: string,
): string {
  const firstPass = format(source);
  const secondPass = format(firstPass);
  expect(
    secondPass,
    message ?? "Formatting must be idempotent across multiple passes",
  ).toBe(firstPass);
  return firstPass;
}

/**
 * Asserts that formatting matches the expected output AND that formatting is idempotent.
 */
export function assertFormat(
  source: string,
  expectedFormatted: string,
  message?: string,
): string {
  const firstPass = assertFormattingIdempotent(source, message);
  expect(firstPass, message).toBe(expectedFormatted);
  return firstPass;
}

/**
 * Reads a FunkScript file from disk and asserts that formatting is idempotent.
 */
export function assertFormattingIdempotentFile(filePath: string): string {
  const content = readFileSync(filePath, "utf-8");
  return assertFormattingIdempotent(
    content,
    `Formatting must be idempotent for file: ${filePath}`,
  );
}
