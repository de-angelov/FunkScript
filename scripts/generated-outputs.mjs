import { readFile, writeFile } from "node:fs/promises";

/**
 * Write generated files, or verify them in check mode. Returns whether any
 * output was stale and which files differed.
 */
export const writeGeneratedOutputs = async (
  outputs,
  {
    check = false,
    log = console.log,
    errorLog = console.error,
    verb = "Generated",
    staleMessage,
    describe = (file) => file,
  } = {},
) => {
  let stale = false;
  const outdatedFiles = [];
  for (const [file, content] of outputs) {
    let existing = "";
    try {
      existing = await readFile(file, "utf8");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    if (existing === content) continue;
    stale = true;
    outdatedFiles.push(file);
    if (!check) await writeFile(file, content);
    log(`${check ? "Outdated" : verb}: ${describe(file)}`);
  }
  if (check && stale) errorLog(staleMessage);
  return { stale, outdatedFiles };
};
