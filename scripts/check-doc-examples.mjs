import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const snippets = async (path, language) => {
  const text = await readFile(path, "utf8");
  return [...text.matchAll(/^```(\w+)\n([\s\S]*?)^```/gm)]
    .filter(([, lang]) => lang === language)
    .map(([, , body]) => body);
};

// Keep generated modules under the project so package self-imports resolve.
const dir = await mkdtemp(".docs-examples-");
try {
  const api = await snippets("docs/reference/api.md", "ts");
  const pkg = JSON.parse(await readFile("package.json", "utf8"));
  assert.equal(api.length, Object.keys(pkg.exports).length);
  for (const [i, key] of Object.keys(pkg.exports).entries()) {
    const source = api[i];
    assert.ok(source.includes(`"funkscript${key.slice(1)}"`), key);
    const file = join(
      dir,
      key === "./test" ? "sample.test.mjs" : `import-${i}.mjs`,
    );
    await writeFile(file, source);
    if (key === "./test") {
      execFileSync("bun", ["test", "./" + file], { stdio: "inherit" });
    } else {
      await import(pathToFileURL(file).href);
    }
  }

  const checks = {
    zod: [
      'assert.equal(valid.data.line.quantity, 3); assert.deepEqual(invalid.error.issues[0].path, ["line", "quantity"]);',
    ],
    valibot: [
      'assert.equal(cart.lines[0].quantity, 3); assert.equal(v.getDotPath(invalid.issues[0]), "lines.0.quantity");',
      'assert.equal(name, "Ada"); assert.equal(user.name, "Ada"); await assert.rejects(Schema.decodeUnknownPromise(User)({name:"admin"}));',
      "assert.equal(settings.enabled, true);",
    ],
  };
  for (const [library, assertions] of Object.entries(checks)) {
    const code = await snippets(`docs/interop-${library}.md`, "ts");
    assert.equal(code.length, assertions.length);
    for (const [i, source] of code.entries()) {
      const file = join(dir, `${library}-${i}.mjs`);
      await writeFile(
        file,
        `import assert from "node:assert/strict";\n${source}\n${assertions[i]}`,
      );
      await import(pathToFileURL(file).href);
    }
  }

  const cli = "dist/cli/index.js";
  const [broken, repair] = await snippets(
    "docs/reference/diagnostics.md",
    "funkscript",
  );
  const area = join(dir, "area.fun");
  await writeFile(area, broken);
  const failure = spawnSync(process.execPath, [cli, "check", area, "--json"], {
    encoding: "utf8",
  });
  if (failure.error) throw failure.error;
  assert.equal(failure.status, 1, failure.stderr);
  assert.ok(failure.stdout, failure.stderr || "Expected a JSON diagnostic");
  assert.equal(
    JSON.parse(failure.stdout).diagnostics[0].code,
    "FS_NON_EXHAUSTIVE_MATCH",
  );
  await writeFile(
    area,
    broken.slice(0, broken.indexOf("export area")) + repair,
  );
  const articlePage = join(dir, "article-page.fun");
  const parts = await snippets("docs/article-page.md", "funkscript");
  await writeFile(articlePage, parts.join("\n"));
  const [customer] = await snippets("docs/interop-zod.md", "funkscript");
  await writeFile(join(dir, "customer.fun"), customer);
  execFileSync(process.execPath, [cli, "check", dir], { stdio: "inherit" });
  const title = execFileSync(process.execPath, [cli, "run", articlePage], {
    encoding: "utf8",
  });
  assert.equal(title.trim(), "First post");
  const output = execFileSync(
    process.execPath,
    [cli, "run", "examples/hello.fun"],
    { encoding: "utf8" },
  );
  assert.equal(output.trim(), "Hello, Ada!, Hello, Grace!, Hello, Alan!");
  console.log(
    "Verified package imports, schema adapters, diagnostic repair and CLI output.",
  );
} finally {
  await rm(dir, { recursive: true, force: true });
}
