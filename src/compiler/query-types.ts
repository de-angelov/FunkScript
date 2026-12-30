import type * as ts from "typescript71/ast";
import type {
  BindingDeclaration,
  ErrorDeclaration,
  Program,
  SchemaDeclaration,
  ServiceDeclaration,
} from "../ast/types.js";

export interface EffectChannelInfo {
  success: string;
  error: string;
  requirements: string[];
}

export type QueriedSymbolKind =
  "binding" | "function" | "schema" | "error" | "service" | "type";

export interface QueriedSymbol {
  name: string;
  kind: QueriedSymbolKind;
  exported: boolean;
  file: string;
  line: number;
  column: number;
  type: string;
  effect?: EffectChannelInfo;
}

export interface QueriedHole {
  file: string;
  line: number;
  column: number;
  message?: string;
  expectedType?: string;
}

export interface FileQueryReport {
  file: string;
  imports: string[];
  symbols: QueriedSymbol[];
  holes: QueriedHole[];
}

export interface QueryReport {
  schemaVersion: 1;
  files: FileQueryReport[];
}

export interface QueryOptions {
  includeModuleExports?: boolean | undefined;
  cwd?: string | undefined;
  symbol?: string | undefined;
  /** Override local TypeScript dependencies for a historical snapshot. @internal */
  auxiliaryTypeScript?: ReadonlyMap<string, string> | undefined;
}

export interface CompiledVirtualFile {
  funPath: string;
  virtualTsPath: string;
  ast: Program;
}

export interface TsHoleMatch {
  call: ts.CallExpression;
  rawMessage: string;
}

export interface TopLevelDeclEntry {
  exported: boolean;
  decl:
    | SchemaDeclaration
    | ErrorDeclaration
    | ServiceDeclaration
    | BindingDeclaration;
}
