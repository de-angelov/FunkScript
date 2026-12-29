import { statSync, type BigIntStats } from "node:fs";
import { isFileNotFoundError } from "../errors.js";

export function statFingerprint(stat: BigIntStats): string {
  return `${stat.dev}:${stat.ino}:${stat.mode}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`;
}

/** A missing path can be tracked for creation. Other errors give no reliable stamp. */
export function diskInputStamp(file: string): string | undefined {
  try {
    return statFingerprint(statSync(file, { bigint: true }));
  } catch (error) {
    return isFileNotFoundError(error) ? "missing" : undefined;
  }
}
