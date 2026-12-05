function splitTopLevel(text: string, delimiter: string): string[] {
  const parts: string[] = [];
  let angle = 0;
  let brace = 0;
  let paren = 0;
  let bracket = 0;
  let quote: string | undefined;
  let start = 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === "\\" && i + 1 < text.length) {
        i++;
        continue;
      }
      if (ch === quote) quote = undefined;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "<") angle++;
    else if (ch === ">" && text[i - 1] !== "=") angle = Math.max(0, angle - 1);
    else if (ch === "{") brace++;
    else if (ch === "}") brace = Math.max(0, brace - 1);
    else if (ch === "(") paren++;
    else if (ch === ")") paren = Math.max(0, paren - 1);
    else if (ch === "[") bracket++;
    else if (ch === "]") bracket = Math.max(0, bracket - 1);
    else if (
      ch === delimiter &&
      angle === 0 &&
      brace === 0 &&
      paren === 0 &&
      bracket === 0
    ) {
      parts.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(text.slice(start).trim());
  return parts.filter(Boolean);
}

/** Services present in the actual requirements channel but absent from the expected one. */
export function missingServicesFromEffectChannels(
  actual: string,
  expected: string,
): string[] {
  const normalize = (part: string) => part.replace(/\s+/g, " ").trim();
  const actualServices = splitTopLevel(actual, "|")
    .map(normalize)
    .filter(
      (part) =>
        part && part !== "never" && part !== "unknown" && part !== "any",
    );
  const expectedServices = new Set(
    splitTopLevel(expected, "|")
      .map(normalize)
      .filter(
        (part) =>
          part && part !== "never" && part !== "unknown" && part !== "any",
      ),
  );
  return actualServices.filter((part) => !expectedServices.has(part));
}

/** Read Effect channels from TypeScript's type text without splitting nested types. */
export function effectTypesInDiagnostic(
  message: string,
): Array<[string, string, string]> {
  const results: Array<[string, string, string]> = [];
  const starts = /\bEffect(?:\.Effect)?\s*</g;
  while (starts.exec(message) !== null) {
    const parts: string[] = [];
    const stack: string[] = [">"];
    let start = starts.lastIndex;
    let quote: string | undefined;
    let escaped = false;
    for (let index = start; index < message.length; index++) {
      const char = message[index];
      if (quote) {
        if (escaped) escaped = false;
        else if (char === "\\") escaped = true;
        else if (char === quote) quote = undefined;
        continue;
      }
      if (char === '"' || char === "'" || char === "`") {
        quote = char;
        continue;
      }
      if (char === "<") stack.push(">");
      else if (char === "(") stack.push(")");
      else if (char === "[") stack.push("]");
      else if (char === "{") stack.push("}");
      else if (char === ">" && message[index - 1] === "=") continue;
      else if (char === stack.at(-1)) {
        stack.pop();
        if (stack.length === 0) {
          parts.push(message.slice(start, index).trim());
          starts.lastIndex = index + 1;
          break;
        }
      } else if (char === "," && stack.length === 1) {
        parts.push(message.slice(start, index).trim());
        start = index + 1;
      }
    }
    if (stack.length === 0 && parts.length === 3 && parts.every(Boolean)) {
      results.push([parts[0], parts[1], parts[2]]);
    }
  }
  return results;
}
