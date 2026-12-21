import type { Program } from "../ast/types.js";
import { Emitter, type EmitterOptions } from "./emitter.js";

/** Match source identifiers to the same tokens in the unmodified output. */
export function collectIdentifierOffsets(
  ast: Program,
  options: EmitterOptions,
  typescript: string,
): Map<number, number> {
  const prefix = "/*__funkscript_identifier:";
  if (typescript.includes(prefix)) return new Map();

  const marked = new Emitter(ast, undefined, {
    ...options,
    markIdentifier: (name, offset) => `${prefix}${offset}*/${name}`,
  }).emit();
  const offsets = new Map<number, number>();
  const output: string[] = [];
  let end = 0;
  let removed = 0;
  for (const match of marked.matchAll(
    /\/\*__funkscript_identifier:(\d+)\*\//g,
  )) {
    output.push(marked.slice(end, match.index));
    const sourceOffset = Number(match[1]);
    if (!offsets.has(sourceOffset)) {
      offsets.set(sourceOffset, match.index - removed);
    }
    end = match.index + match[0].length;
    removed += match[0].length;
  }
  output.push(marked.slice(end));
  // Some lowerings inspect rendered text. Discard mappings if annotations
  // influenced the generated code anywhere other than the marker comments.
  return output.join("") === typescript ? offsets : new Map<number, number>();
}
