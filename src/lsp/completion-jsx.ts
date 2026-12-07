export const INTRINSIC_JSX_TAGS = [
  "div",
  "span",
  "button",
  "input",
  "form",
  "main",
  "section",
  "header",
  "footer",
  "ul",
  "li",
  "a",
  "p",
  "h1",
  "h2",
  "h3",
  "label",
  "textarea",
  "select",
  "option",
  "img",
  "svg",
  "path",
] as const;

export const COMMON_JSX_PROPS = [
  "class",
  "className",
  "id",
  "style",
  "key",
  "children",
  "onClick",
  "onChange",
  "onInput",
  "onSubmit",
  "disabled",
  "href",
  "type",
  "value",
  "placeholder",
  "title",
] as const;

export type JsxCursorContext =
  | { kind: "non-jsx" }
  | { kind: "normal" }
  | { kind: "jsx-children" }
  | { kind: "jsx-open-tag"; prefix: string }
  | { kind: "jsx-close-tag"; prefix: string; expectedTag: string | null }
  | { kind: "jsx-member-tag"; objectName: string; prefix: string }
  | {
      kind: "jsx-attribute";
      tagName: string;
      prefix: string;
      usedAttrs: Set<string>;
    };

type ScanFrame =
  | {
      kind: "code";
      braceDepth: number;
      lastSig: string;
      prevLastSig: string;
      returnTo?: "string" | "jsx-tag" | "jsx-children";
    }
  | { kind: "string"; returnTo: "code" | "jsx-tag" }
  | { kind: "jsx-children"; tagName: string }
  | {
      kind: "jsx-tag";
      isClosing: boolean;
      tagName: string;
      phase: "name" | "attrs" | "attr-val" | "close-ws";
      usedAttrs: Set<string>;
      currentAttr: string;
    };

function isJsxOpenStart(
  lastSig: string,
  prevLastSig: string,
  nextChar: string | undefined,
): boolean {
  if (nextChar === "=" || nextChar === "<") return false;
  if (nextChar !== undefined && !/[\p{ID_Start}_>]/u.test(nextChar))
    return false;
  if (lastSig === "" || lastSig === "\n") return true;
  if (lastSig === ">" && prevLastSig === "=") return true;
  if (/[=([{,:?|&!]/.test(lastSig)) return true;
  return false;
}

/** Scans `.funx` source up to cursor to determine the active JSX syntactic context. */
export function detectJsxContext(sourceUpToCursor: string): JsxCursorContext {
  const stack: ScanFrame[] = [
    { kind: "code", braceDepth: 0, lastSig: "", prevLastSig: "" },
  ];
  let i = 0;
  const len = sourceUpToCursor.length;

  while (i < len) {
    const top = stack[stack.length - 1];
    const ch = sourceUpToCursor[i];

    if (top.kind === "string") {
      if (ch === "\\") {
        i += 2;
        continue;
      }
      if (ch === '"') {
        stack.pop();
        i++;
        continue;
      }
      if (ch === "{") {
        stack.push({
          kind: "code",
          braceDepth: 0,
          lastSig: "{",
          prevLastSig: "",
          returnTo: "string",
        });
        i++;
        continue;
      }
      i++;
      continue;
    }

    if (top.kind === "jsx-children") {
      if (ch === "<") {
        if (sourceUpToCursor[i + 1] === "/") {
          stack.push({
            kind: "jsx-tag",
            isClosing: true,
            tagName: "",
            phase: "name",
            usedAttrs: new Set(),
            currentAttr: "",
          });
          i += 2;
          continue;
        }
        stack.push({
          kind: "jsx-tag",
          isClosing: false,
          tagName: "",
          phase: "name",
          usedAttrs: new Set(),
          currentAttr: "",
        });
        i++;
        continue;
      }
      if (ch === "{") {
        stack.push({
          kind: "code",
          braceDepth: 0,
          lastSig: "{",
          prevLastSig: "",
          returnTo: "jsx-children",
        });
        i++;
        continue;
      }
      i++;
      continue;
    }

    if (top.kind === "jsx-tag") {
      if (ch === "/" && sourceUpToCursor[i + 1] === "/") {
        const nl = sourceUpToCursor.indexOf("\n", i + 2);
        if (nl === -1) return { kind: "non-jsx" };
        i = nl + 1;
        continue;
      }

      if (ch === "/" && sourceUpToCursor[i + 1] === ">") {
        stack.pop();
        i += 2;
        continue;
      }

      if (ch === ">") {
        stack.pop();
        if (top.isClosing) {
          for (let k = stack.length - 1; k >= 0; k--) {
            if (stack[k].kind === "jsx-children") {
              if (
                !top.tagName ||
                (stack[k] as { tagName: string }).tagName === top.tagName
              ) {
                stack.splice(k);
                break;
              }
            } else if (stack[k].kind === "code") {
              break;
            }
          }
        } else {
          stack.push({ kind: "jsx-children", tagName: top.tagName });
        }
        i++;
        continue;
      }

      if (top.phase === "name") {
        if (/[\p{ID_Continue}$.-]/u.test(ch)) {
          top.tagName += ch;
          i++;
          continue;
        }
        if (/\s/.test(ch)) {
          if (top.tagName.length > 0) {
            top.phase = top.isClosing ? "close-ws" : "attrs";
          }
          i++;
          continue;
        }
        i++;
        continue;
      }

      if (top.phase === "close-ws") {
        i++;
        continue;
      }

      if (top.phase === "attr-val") {
        if (/\s/.test(ch)) {
          i++;
          continue;
        }
        if (ch === '"') {
          top.phase = "attrs";
          stack.push({ kind: "string", returnTo: "jsx-tag" });
          i++;
          continue;
        }
        if (ch === "{") {
          top.phase = "attrs";
          stack.push({
            kind: "code",
            braceDepth: 0,
            lastSig: "{",
            prevLastSig: "",
            returnTo: "jsx-tag",
          });
          i++;
          continue;
        }
        if (/[\p{ID_Start}_$-]/u.test(ch)) {
          top.phase = "attrs";
          top.currentAttr = ch;
          i++;
          continue;
        }
        top.phase = "attrs";
        i++;
        continue;
      }

      // phase === "attrs"
      if (/\s/.test(ch)) {
        if (top.currentAttr) {
          top.usedAttrs.add(top.currentAttr);
          top.currentAttr = "";
        }
        i++;
        continue;
      }
      if (ch === "=") {
        if (top.currentAttr) {
          top.usedAttrs.add(top.currentAttr);
          top.currentAttr = "";
        }
        top.phase = "attr-val";
        i++;
        continue;
      }
      if (ch === '"') {
        stack.push({ kind: "string", returnTo: "jsx-tag" });
        i++;
        continue;
      }
      if (ch === "{") {
        stack.push({
          kind: "code",
          braceDepth: 0,
          lastSig: "{",
          prevLastSig: "",
          returnTo: "jsx-tag",
        });
        i++;
        continue;
      }
      if (/[\p{ID_Continue}$:-]/u.test(ch)) {
        top.currentAttr += ch;
        i++;
        continue;
      }
      i++;
      continue;
    }

    // top.kind === "code"
    if (ch === "/" && sourceUpToCursor[i + 1] === "/") {
      const nl = sourceUpToCursor.indexOf("\n", i + 2);
      if (nl === -1) return { kind: "non-jsx" };
      top.prevLastSig = top.lastSig;
      top.lastSig = "\n";
      i = nl + 1;
      continue;
    }
    if (ch === "/" && sourceUpToCursor[i + 1] === "*") {
      const end = sourceUpToCursor.indexOf("*/", i + 2);
      if (end === -1) return { kind: "non-jsx" };
      i = end + 2;
      continue;
    }
    if (ch === '"') {
      top.prevLastSig = top.lastSig;
      top.lastSig = '"';
      stack.push({ kind: "string", returnTo: "code" });
      i++;
      continue;
    }
    if (ch === "{") {
      top.braceDepth++;
      top.prevLastSig = top.lastSig;
      top.lastSig = "{";
      i++;
      continue;
    }
    if (ch === "}") {
      if (top.braceDepth > 0) {
        top.braceDepth--;
        top.prevLastSig = top.lastSig;
        top.lastSig = "}";
      } else if (top.returnTo) {
        stack.pop();
      }
      i++;
      continue;
    }
    if (ch === "<") {
      const next = sourceUpToCursor[i + 1];
      if (next === "/") {
        stack.push({
          kind: "jsx-tag",
          isClosing: true,
          tagName: "",
          phase: "name",
          usedAttrs: new Set(),
          currentAttr: "",
        });
        i += 2;
        continue;
      }
      if (isJsxOpenStart(top.lastSig, top.prevLastSig, next)) {
        stack.push({
          kind: "jsx-tag",
          isClosing: false,
          tagName: "",
          phase: "name",
          usedAttrs: new Set(),
          currentAttr: "",
        });
        i++;
        continue;
      }
    }
    if (ch === "\n") {
      top.prevLastSig = top.lastSig;
      top.lastSig = "\n";
      i++;
      continue;
    }
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    top.prevLastSig = top.lastSig;
    top.lastSig = ch;
    i++;
  }

  const finalTop = stack[stack.length - 1];
  if (finalTop.kind === "string") {
    return { kind: "non-jsx" };
  }
  if (finalTop.kind === "jsx-children") {
    return { kind: "jsx-children" };
  }
  if (finalTop.kind === "jsx-tag") {
    if (finalTop.isClosing) {
      let expectedTag: string | null = null;
      for (let k = stack.length - 2; k >= 0; k--) {
        if (stack[k].kind === "jsx-children") {
          const name = (stack[k] as { tagName: string }).tagName;
          if (name) expectedTag = name;
          break;
        }
        if (stack[k].kind === "code") break;
      }
      return { kind: "jsx-close-tag", prefix: finalTop.tagName, expectedTag };
    }
    if (finalTop.phase === "name") {
      const dotIdx = finalTop.tagName.lastIndexOf(".");
      if (dotIdx !== -1) {
        return {
          kind: "jsx-member-tag",
          objectName: finalTop.tagName.slice(0, dotIdx),
          prefix: finalTop.tagName.slice(dotIdx + 1),
        };
      }
      return { kind: "jsx-open-tag", prefix: finalTop.tagName };
    }
    if (finalTop.phase === "attrs") {
      return {
        kind: "jsx-attribute",
        tagName: finalTop.tagName,
        prefix: finalTop.currentAttr,
        usedAttrs: finalTop.usedAttrs,
      };
    }
  }
  return { kind: "normal" };
}
