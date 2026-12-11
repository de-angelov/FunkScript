import * as path from "node:path";
import * as fs from "node:fs/promises";
import * as Effect from "effect/Effect";
import { typeCheckVirtualFiles } from "../compiler/check.js";
import { extractDocTestSnippets, type DocTestSnippet } from "../tooling/doc.js";

interface DocTestFailure {
  file: string;
  line: number;
  message: string;
}

interface DocTestResult {
  count: number;
  failures: DocTestFailure[];
}

interface SnippetRange {
  snippet: DocTestSnippet;
  startLine: number;
  endLine: number;
}

/** Type-check documented expressions in their source modules without writing temporary files. */
export async function runDoctests(
  files: string[],
  cwd = process.cwd(),
): Promise<DocTestResult> {
  const virtualFiles: Record<string, string> = {};
  const snippetsByFile = new Map<string, SnippetRange[]>();
  let count = 0;

  for (const inputFile of files) {
    const file = path.resolve(cwd, inputFile);
    const source = await fs.readFile(file, "utf8");
    const snippets = extractDocTestSnippets(source);
    if (snippets.length === 0) continue;

    let augmented = source;
    if (augmented && !augmented.endsWith("\n")) augmented += "\n";
    let nextLine = augmented.split("\n").length;
    const ranges: SnippetRange[] = [];

    for (const snippet of snippets) {
      const codeLines = snippet.code.split("\n").length;
      const startLine = nextLine;
      let bindingName = `__funkscript_doctest_${count}`;
      while (augmented.includes(bindingName)) bindingName += "_";
      augmented += `${bindingName}: Unknown = ${snippet.code}\n`;
      ranges.push({
        snippet,
        startLine: snippet.line,
        endLine: snippet.line + codeLines - 1,
      });
      nextLine = startLine + codeLines;
      count++;
    }

    virtualFiles[file] = augmented;
    snippetsByFile.set(file, ranges);
  }

  if (count === 0) return { count, failures: [] };

  const checked = await Effect.runPromise(
    typeCheckVirtualFiles(virtualFiles, { cwd, strictImports: true }),
  );
  const failures: DocTestFailure[] = [];
  for (const diagnostic of checked.diagnostics) {
    if (diagnostic.category !== "error") continue;
    const file = path.resolve(cwd, diagnostic.file);
    const range = snippetsByFile
      .get(file)
      ?.find(
        (candidate) =>
          diagnostic.line >= candidate.startLine &&
          diagnostic.line <= candidate.endLine,
      );
    if (!range) continue;
    failures.push({
      file,
      line: range.snippet.line,
      message: diagnostic.message,
    });
  }

  return { count, failures };
}
