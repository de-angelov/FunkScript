import "./bun-compat.js";
export * from "./ast/types.js";
export * from "./compiler.js";
export * from "./compiler/check.js";
export * from "./compiler/diagnostics-json.js";
export * from "./compiler/escape-audit.js";
export * from "./compiler/incremental-build.js";
export * from "./compiler/query.js";
export * from "./emitter/emitter.js";
export * from "./errors.js";
export {
  checkFormat,
  extractComments,
  format,
  Formatter,
  type Comment,
  type FormatOptions,
} from "./formatter/index.js";
export * as prettierPlugin from "./formatter/prettier.js";
export * as zodInterop from "./interop/zod.js";
export * from "./lexer/lexer.js";
export * from "./lexer/tokens.js";
export * as lsp from "./lsp/index.js";
export * from "./parser/parser.js";
export * as bunPlugin from "./plugins/bun.js";
export * as vitePlugin from "./plugins/vite.js";
export * as doc from "./tooling/doc.js";
