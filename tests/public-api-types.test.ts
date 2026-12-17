import { describe, expect, it } from "vitest";
import ts from "typescript";
import * as path from "node:path";

describe("public package declaration graph", () => {
  it("type-checks representative imports from the root and every subpath", () => {
    const file = path.resolve("tests/fixtures/public-api-consumer.ts");
    const program = ts.createProgram([file], {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.NodeNext,
      moduleResolution: ts.ModuleResolutionKind.NodeNext,
      strict: true,
      skipLibCheck: true,
      noEmit: true,
    });
    const diagnostics = ts.getPreEmitDiagnostics(program);
    const formatted = diagnostics.map((diagnostic) =>
      ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"),
    );

    expect(formatted).toEqual([]);
  });
});
