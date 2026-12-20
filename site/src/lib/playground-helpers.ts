export function encodeShareState(code: string, jsx: boolean): string {
  const bytes = new TextEncoder().encode(JSON.stringify({ code, jsx }));
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export function decodeShareState(
  hash: string,
): { code: string; jsx: boolean } | null {
  if (!hash.startsWith("#code=")) return null;
  try {
    const raw = hash.slice("#code=".length);
    const padded =
      raw.replace(/-/g, "+").replace(/_/g, "/") +
      "===".slice((raw.length + 3) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as {
      code?: unknown;
      jsx?: unknown;
    };
    if (typeof parsed.code === "string") {
      return { code: parsed.code, jsx: Boolean(parsed.jsx) };
    }
    return null;
  } catch {
    return null;
  }
}

export function lineColToOffset(
  doc: {
    lines: number;
    length: number;
    line: (n: number) => { from: number; to: number };
  },
  line?: number,
  column?: number,
): { from: number; to: number } {
  if (!line || line < 1 || line > doc.lines) {
    return { from: 0, to: Math.min(doc.length, 1) };
  }
  const lineInfo = doc.line(line);
  const colOffset = Math.max(0, (column ?? 1) - 1);
  const from = Math.min(lineInfo.from + colOffset, lineInfo.to);
  const to = Math.min(Math.max(from + 1, from), lineInfo.to);
  return { from, to };
}

export function formatTokens(tokens: unknown[]): string {
  return tokens
    .map((tok) => {
      const t = tok as {
        type?: string;
        value?: string;
        span?: { start?: { line?: number; column?: number } };
      };
      const line = t.span?.start?.line ?? 0;
      const col = t.span?.start?.column ?? 0;
      const val = t.value !== undefined ? JSON.stringify(t.value) : "";
      return `${String(line).padStart(3)}:${String(col).padEnd(3)} ${String(t.type ?? "UNKNOWN").padEnd(16)} ${val}`;
    })
    .join("\n");
}
