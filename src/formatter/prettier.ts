import type { Parser, Plugin, Printer, SupportLanguage } from "prettier";
import { Lexer } from "../lexer/lexer.js";
import { Parser as FunkScriptParser } from "../parser/parser.js";
import { loadFormatConfigForFile } from "../compiler/project-config.js";
import { format, type FormatOptions } from "./index.js";

export const languages: SupportLanguage[] = [
  {
    name: "FunkScript",
    parsers: ["funkscript"],
    extensions: [".fun", ".funx"],
    vscodeLanguageIds: ["funkscript", "funkscriptx"],
  },
];

export const parsers: Record<string, Parser> = {
  funkscript: {
    parse: (text: string, options: { filepath?: string } = {}) => {
      const filename = options?.filepath ?? "<anonymous>";
      const lexer = new Lexer(text, filename);
      const tokens = lexer.tokenize();
      const parser = new FunkScriptParser(tokens, filename);
      const ast = parser.parse();
      return {
        kind: "Program",
        text,
        ast,
      };
    },
    astFormat: "funkscript-ast",
    locStart: (node: { span?: { start?: { offset?: number } } }) =>
      node.span?.start?.offset ?? 0,
    locEnd: (node: { span?: { end?: { offset?: number } } }) =>
      node.span?.end?.offset ?? 0,
  },
};

export const printers: Record<string, Printer> = {
  "funkscript-ast": {
    print: (
      path: { node: { text: string } },
      options: { tabWidth?: number; filepath?: string } = {},
    ) => {
      const node = path.node;
      const filename = options?.filepath;
      const projectFormat = filename
        ? loadFormatConfigForFile(filename)
        : undefined;
      const indentSize = projectFormat?.indentSize ?? options?.tabWidth;
      const formatOptions: FormatOptions = {
        ...projectFormat,
        ...(indentSize !== undefined ? { indentSize } : {}),
        ...(filename !== undefined ? { filename } : {}),
      };
      return format(node.text, formatOptions);
    },
  },
};

const plugin: Plugin = {
  languages,
  parsers,
  printers,
};

export default plugin;
