import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import { expect, it } from "vitest";
import { renameTypeScript7 } from "../src/lsp/typescript7-rename.js";

it("renames virtual FunkScript imports while preserving an unsaved alias", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "funkscript-ts7-rename-"));
  try {
    await writeFile(
      path.join(root, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          module: "nodenext",
          moduleResolution: "nodenext",
          allowArbitraryExtensions: true,
        },
        include: ["*.ts"],
      }),
    );
    const stub = pathToFileURL(path.join(root, "value.fun.d.ts")).href;
    const main = pathToFileURL(path.join(root, "main.ts")).href;
    // Disk content deliberately differs from the open buffer.
    await writeFile(
      path.join(root, "main.ts"),
      "export const diskOnly = true;\n",
    );
    const result = await renameTypeScript7({
      root,
      documents: [
        {
          uri: stub,
          languageId: "typescript",
          text: "export declare const thing: any;\nexport type thing = any;\n",
        },
        {
          uri: main,
          languageId: "typescript",
          text: 'import { thing as local } from "./value.fun";\nconsole.log(local);\n',
        },
      ],
      target: { uri: stub, position: { line: 0, character: 22 } },
      requiredUris: [main],
      newName: "item",
    });
    expect(result?.changes?.[main]).toEqual([
      {
        range: {
          start: { line: 0, character: 9 },
          end: { line: 0, character: 14 },
        },
        newText: "item",
      },
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("declines when the native resolver misses a required .js import", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "funkscript-ts7-rename-"));
  try {
    await writeFile(
      path.join(root, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: { module: "nodenext", moduleResolution: "nodenext" },
        include: ["*.ts"],
      }),
    );
    const stub = pathToFileURL(path.join(root, "value.fun.d.ts")).href;
    const main = pathToFileURL(path.join(root, "main.ts")).href;
    const result = await renameTypeScript7({
      root,
      documents: [
        {
          uri: stub,
          languageId: "typescript",
          text: "export declare const thing: any;\nexport type thing = any;\n",
        },
        {
          uri: main,
          languageId: "typescript",
          text: 'import { thing } from "./value.js";\nconsole.log(thing);\n',
        },
      ],
      target: { uri: stub, position: { line: 0, character: 22 } },
      requiredUris: [main],
      newName: "item",
    });
    expect(result).toBeNull();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("unions virtual declaration targets for .fun and .js import paths", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "funkscript-ts7-rename-"));
  try {
    await writeFile(
      path.join(root, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          module: "nodenext",
          moduleResolution: "nodenext",
          allowArbitraryExtensions: true,
        },
        include: ["*.ts"],
      }),
    );
    const uri = (name: string) => pathToFileURL(path.join(root, name)).href;
    const stub = "export declare const thing: any;\nexport type thing = any;\n";
    const result = await renameTypeScript7({
      root,
      documents: [
        { uri: uri("value.fun.d.ts"), languageId: "typescript", text: stub },
        { uri: uri("value.d.ts"), languageId: "typescript", text: stub },
        {
          uri: uri("fun.ts"),
          languageId: "typescript",
          text: 'import { thing as local } from "./value.fun";\nconsole.log(local);\n',
        },
        {
          uri: uri("js.ts"),
          languageId: "typescript",
          text: 'import { thing } from "./value.js";\nconsole.log(thing);\n',
        },
      ],
      target: {
        uri: uri("value.fun.d.ts"),
        position: { line: 0, character: 22 },
      },
      additionalTargets: [
        { uri: uri("value.d.ts"), position: { line: 0, character: 22 } },
      ],
      requiredUris: [uri("fun.ts"), uri("js.ts")],
      newName: "item",
    });
    expect(result?.changes?.[uri("fun.ts")]).toHaveLength(1);
    expect(result?.changes?.[uri("js.ts")]).toHaveLength(2);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("renames consumers through an in-memory generated type-view overlay", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "funkscript-ts7-rename-"));
  try {
    await mkdir(path.join(root, ".funscript/types"), { recursive: true });
    await writeFile(
      path.join(root, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          module: "nodenext",
          moduleResolution: "nodenext",
          paths: { "@/*": [".funscript/types/*"] },
        },
        include: ["*.ts", ".funscript/types/*.ts"],
      }),
    );
    const uri = (name: string) => pathToFileURL(path.join(root, name)).href;
    const generated = path.join(root, ".funscript/types/value.ts");
    await writeFile(generated, "export const diskOnly = true;\n");
    const result = await renameTypeScript7({
      root,
      documents: [
        {
          uri: uri(".funscript/types/value.ts"),
          languageId: "typescript",
          text: "export declare const thing: any;\nexport type thing = any;\n",
        },
        {
          uri: uri("main.ts"),
          languageId: "typescript",
          text: 'import { thing } from "@/value";\nconsole.log(thing);\n',
        },
      ],
      target: {
        uri: uri(".funscript/types/value.ts"),
        position: { line: 0, character: 22 },
      },
      requiredUris: [uri("main.ts")],
      newName: "item",
    });
    expect(result?.changes?.[uri("main.ts")]).toHaveLength(2);
    expect(
      await import("node:fs/promises").then((fs) =>
        fs.readFile(generated, "utf8"),
      ),
    ).toBe("export const diskOnly = true;\n");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("declines a rename that would capture an existing TypeScript binding", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "funkscript-ts7-rename-"));
  try {
    await writeFile(
      path.join(root, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          module: "nodenext",
          moduleResolution: "nodenext",
          allowArbitraryExtensions: true,
        },
        include: ["*.ts"],
      }),
    );
    const stub = pathToFileURL(path.join(root, "value.fun.d.ts")).href;
    const main = pathToFileURL(path.join(root, "main.ts")).href;
    const result = await renameTypeScript7({
      root,
      documents: [
        {
          uri: stub,
          languageId: "typescript",
          text: "export declare const thing: any;\nexport type thing = any;\n",
        },
        {
          uri: main,
          languageId: "typescript",
          text: 'import { thing } from "./value.fun";\nconst item = 5;\nconsole.log(thing, item);\n',
        },
      ],
      target: { uri: stub, position: { line: 0, character: 22 } },
      requiredUris: [main],
      oldName: "thing",
      newName: "item",
    });
    expect(result).toBeNull();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("declines when an independent edit oracle disagrees within the same file", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "funkscript-ts7-rename-"));
  try {
    await writeFile(
      path.join(root, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          module: "nodenext",
          moduleResolution: "nodenext",
          allowArbitraryExtensions: true,
        },
        include: ["*.ts"],
      }),
    );
    const stub = pathToFileURL(path.join(root, "value.fun.d.ts")).href;
    const main = pathToFileURL(path.join(root, "main.ts")).href;
    const result = await renameTypeScript7({
      root,
      documents: [
        {
          uri: stub,
          languageId: "typescript",
          text: "export declare const thing: any;\nexport type thing = any;\n",
        },
        {
          uri: main,
          languageId: "typescript",
          text: 'import { thing } from "./value.fun";\nconsole.log(thing);\n',
        },
      ],
      target: { uri: stub, position: { line: 0, character: 22 } },
      requiredUris: [main],
      expectedChanges: {
        [main]: [
          {
            range: {
              start: { line: 0, character: 9 },
              end: { line: 0, character: 14 },
            },
            newText: "item",
          },
        ],
      },
      newName: "item",
    });
    expect(result).toBeNull();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("stops a native rename when its snapshot is cancelled", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "funkscript-ts7-rename-"));
  try {
    const stub = pathToFileURL(path.join(root, "value.fun.d.ts")).href;
    const controller = new AbortController();
    const pending = renameTypeScript7({
      root,
      documents: [
        {
          uri: stub,
          languageId: "typescript",
          text: "export declare const thing: any;\n",
        },
      ],
      target: { uri: stub, position: { line: 0, character: 22 } },
      requiredUris: [],
      newName: "item",
      signal: controller.signal,
    });
    controller.abort();
    expect(await pending).toBeNull();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
