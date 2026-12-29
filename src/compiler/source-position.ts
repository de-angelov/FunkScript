import type { Span } from "../ast/types.js";

/** Match the lexer's one-based coordinates for LF, CRLF and CR. */
export function spanAtOffset(source: string, offset: number): Span {
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < offset; i++) {
    if (source[i] === "\r") {
      if (i + 1 < offset && source[i + 1] === "\n") i++;
    } else if (source[i] !== "\n") continue;
    line++;
    lineStart = i + 1;
  }
  const pos = { offset, line, column: offset - lineStart + 1 };
  return { start: pos, end: pos };
}
