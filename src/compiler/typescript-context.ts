import path from "node:path";
import { funSourceToTypeScriptFile } from "./modules/source-files.js";

/** Tracks the current generated source and auxiliary inputs for compiler probes. */
export class TypeScriptCompilationContext {
  private filename = "";
  private source: string | undefined;
  private auxiliarySources = new Map<string, string>();

  constructor(filename: string) {
    this.setFilename(filename);
  }

  setFilename(filename: string): void {
    const generated =
      funSourceToTypeScriptFile(filename) ??
      (filename.endsWith(".ts") || filename.endsWith(".tsx")
        ? filename
        : `${filename}.ts`);
    const next = path.resolve(generated);
    this.source = undefined;
    this.filename = next;
  }

  setAuxiliarySources(sources: ReadonlyMap<string, string>): void {
    this.auxiliarySources = new Map(
      [...sources].map(([file, source]) => [path.resolve(file), source]),
    );
    this.source = undefined;
  }

  getAuxiliarySources(): ReadonlyMap<string, string> {
    return this.auxiliarySources;
  }

  setCurrentSource(source: string): void {
    this.source = source;
  }

  getCurrentSource(): string | undefined {
    return this.source;
  }

  getNormalizedFilename(): string {
    return this.filename;
  }
}

export {
  JSX_INTRINSICS_DECLARATION,
  TS_RESET_DECLARATION,
  TYPE_FEST_DECLARATION,
} from "./typescript-intrinsics.js";
