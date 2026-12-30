import * as fs from "node:fs";
import { isFileNotFoundError } from "../errors.js";

/** File system operations needed by compiler analysis and module resolution. */
export interface CompilerFileSystem {
  fileExists(filePath: string): boolean;
  readFile(filePath: string): string | undefined;
  pathExists?(filePath: string): boolean;
  realpath?(filePath: string): string;
}

/** Default Node.js-backed file system for compiler analysis. */
export const nodeCompilerFileSystem: CompilerFileSystem = {
  fileExists(filePath: string): boolean {
    try {
      return fs.statSync(filePath).isFile();
    } catch (error) {
      if (isFileNotFoundError(error)) return false;
      throw error;
    }
  },
  readFile(filePath: string): string | undefined {
    try {
      return fs.readFileSync(filePath, "utf8");
    } catch (error) {
      if (isFileNotFoundError(error)) return undefined;
      throw error;
    }
  },
  pathExists(filePath: string): boolean {
    return fs.existsSync(filePath);
  },
  realpath(filePath: string): string {
    return fs.realpathSync(filePath);
  },
};

/** Create an in-memory virtual file system layered optionally over a base FS. */
export function createVirtualFileSystem(
  files: ReadonlyMap<string, string>,
  fallback?: CompilerFileSystem,
): CompilerFileSystem {
  return {
    fileExists(filePath: string): boolean {
      return files.has(filePath) || (fallback?.fileExists(filePath) ?? false);
    },
    readFile(filePath: string): string | undefined {
      return files.get(filePath) ?? fallback?.readFile(filePath);
    },
  };
}
