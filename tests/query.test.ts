import * as Effect from "effect/Effect";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { queryCommand } from "../src/cli/query.js";
import {
  formatQueryReport,
  queryFiles,
  queryVirtualFiles,
  type QueryReport,
} from "../src/compiler/query.js";

describe("Semantic Inspection (funkscript query)", () => {
  let tmpDir: string;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "funkscript-query-test-"));
  });

  afterAll(async () => {
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("inspects schemas, tagged unions, type aliases, errors, and services", async () => {
    const source = `
import { Effect, Schema } from "effect"

export schema User = {
  name: String
  age: Number
}

export schema Shape =
  | Circle(radius: Number)
  | Rect(width: Number, height: Number)

export schema Mapper = (input: String) => Number

export error NotFound = { id: String }

export service Greeter = {
  greet: (name: String) => Effect<String>
}
greetingPrefix = "Hello"
`.trim();

    const report = await Effect.runPromise(
      queryVirtualFiles({ "domain.fun": source }),
    );

    expect(report.schemaVersion).toBe(1);
    expect(report.files).toHaveLength(1);

    const file = report.files[0]!;
    expect(file.file).toBe("domain.fun");
    expect(file.imports).toEqual(["effect"]);
    expect(file.holes).toEqual([]);

    const byName = new Map(file.symbols.map((s) => [s.name, s]));

    const user = byName.get("User");
    expect(user).toBeDefined();
    expect(user!.kind).toBe("schema");
    expect(user!.exported).toBe(true);
    expect(user!.type).toContain("name: string");
    expect(user!.type).toContain("age: number");
    expect(user!.line).toBe(3);

    const shape = byName.get("Shape");
    expect(shape).toBeDefined();
    expect(shape!.kind).toBe("schema");
    expect(shape!.exported).toBe(true);
    expect(shape!.type).toContain('_tag: "Circle"');
    expect(shape!.type).toContain('_tag: "Rect"');

    const mapper = byName.get("Mapper");
    expect(mapper).toBeDefined();
    expect(mapper!.kind).toBe("type");
    expect(mapper!.exported).toBe(true);
    expect(mapper!.type).toBe("(input: string) => number");

    const notFound = byName.get("NotFound");
    expect(notFound).toBeDefined();
    expect(notFound!.kind).toBe("error");
    expect(notFound!.exported).toBe(true);
    expect(notFound!.type).toContain("NotFound");

    const greeter = byName.get("Greeter");
    expect(greeter).toBeDefined();
    expect(greeter!.kind).toBe("service");
    expect(greeter!.exported).toBe(true);
    expect(greeter!.type).toContain("greet: (name: string) =>");
    expect(greeter!.type).toContain("Effect<string>");

    const prefix = byName.get("greetingPrefix");
    expect(prefix).toBeDefined();
    expect(prefix!.kind).toBe("binding");
    expect(prefix!.exported).toBe(false);
    expect(prefix!.type).toBe('"Hello"');
  });

  it("decomposes Effect<A, E, R> channels on functions and bindings and clears R after Effect.provide", async () => {
    const source = `
import { Effect, Layer } from "effect"

export service Greeter = {
  greet: (name: String) => Effect<String>
}
export service AuditLogger = {
  log: (msg: String) => Effect<Void>
}
export error NotFound = { id: String }
export error Timeout = { ms: Number }

export loadGreeting = (id: String, shouldFail: Boolean) =>
  effect {
    _ <- match shouldFail
      | true => Effect.fail(NotFound({ id: id }))
      | false => Effect.fail(Timeout({ ms: 100 }))
    msg <- Greeter.greet(id)
    _ <- AuditLogger.log(msg)
    => msg
  }

export GreeterLive =
  Layer.succeed(Greeter, {
    greet: (name) => Effect.succeed("Hi, {name}")
  })

export AuditLoggerLive =
  Layer.succeed(AuditLogger, {
    log: (_msg) => Effect.void
  })

export partialProgram =
  loadGreeting("ada", false)
  |> Effect.provide(GreeterLive)

export fullProgram =
  loadGreeting("ada", false)
  |> Effect.provide(Layer.merge(GreeterLive, AuditLoggerLive))
`.trim();

    const report = await Effect.runPromise(
      queryVirtualFiles({ "effects.fun": source }),
    );
    const byName = new Map(report.files[0]!.symbols.map((s) => [s.name, s]));

    const loadGreeting = byName.get("loadGreeting");
    expect(loadGreeting).toBeDefined();
    expect(loadGreeting!.kind).toBe("function");
    expect(loadGreeting!.effect).toBeDefined();
    expect(loadGreeting!.effect!.success).toBe("string");
    expect(loadGreeting!.effect!.error).toContain("NotFound");
    expect(loadGreeting!.effect!.error).toContain("Timeout");
    expect(loadGreeting!.effect!.requirements).toEqual([
      "Greeter",
      "AuditLogger",
    ]);

    const partial = byName.get("partialProgram");
    expect(partial).toBeDefined();
    expect(partial!.kind).toBe("binding");
    expect(partial!.effect).toBeDefined();
    expect(partial!.effect!.success).toBe("string");
    expect(partial!.effect!.requirements).toEqual(["AuditLogger"]);

    const full = byName.get("fullProgram");
    expect(full).toBeDefined();
    expect(full!.kind).toBe("binding");
    expect(full!.effect).toBeDefined();
    expect(full!.effect!.success).toBe("string");
    expect(full!.effect!.error).toContain("NotFound");
    expect(full!.effect!.error).toContain("Timeout");
    expect(full!.effect!.requirements).toEqual([]);
  });

  it("filters symbols when options.symbol is provided", async () => {
    const source = `
import { Effect } from "effect"

export double = (x: Number): Number => x * 2
export answer: Number = 42
`.trim();

    const report = await Effect.runPromise(
      queryVirtualFiles({ "filter.fun": source }, { symbol: "double" }),
    );

    expect(report.files).toHaveLength(1);
    expect(report.files[0]!.symbols).toHaveLength(1);
    expect(report.files[0]!.symbols[0]!.name).toBe("double");
    expect(report.files[0]!.symbols[0]!.kind).toBe("function");
    expect(report.files[0]!.symbols[0]!.type).toBe("(x: number) => number");
  });

  it("resolves typed holes (???) and their contextual expectedType across positions", async () => {
    const source = `
import { Effect, Schema } from "effect"

export schema User = {
  name: String
  age: Number
}

export takesUser = (u: User): String => u.name

export draftUser: User = {
  name: "Ada",
  age: ??? "need age"
}

export returnHole = (x: Number): String => ??? "implement formatter"

export callArgHole = () => takesUser(??? "provide user")

export effectReturnHole = (): Effect<Number> =>
  effect {
    v <- Effect.succeed(1)
    => ??? "compute result"
  }

export parReturnHole = (): Effect<Number> =>
  par {
    v <- Effect.succeed(1)
    => ??? "parallel result"
  }

export matchHole = (flag: Boolean): Number =>
  match flag
    | true => 1
    | false => ??? "false case"

export unconstrained = ???
`.trim();

    const report = await Effect.runPromise(
      queryVirtualFiles({ "holes.fun": source }),
    );
    const holes = report.files[0]!.holes;
    expect(holes).toHaveLength(7);

    expect(holes[0]!.message).toBe("need age");
    expect(holes[0]!.expectedType).toBe("number");
    expect(holes[0]!.file).toBe("holes.fun");
    expect(holes[0]!.line).toBe(12);

    expect(holes[1]!.message).toBe("implement formatter");
    expect(holes[1]!.expectedType).toBe("string");

    expect(holes[2]!.message).toBe("provide user");
    expect(holes[2]!.expectedType).toContain("name: string");
    expect(holes[2]!.expectedType).toContain("age: number");

    expect(holes[3]!.message).toBe("compute result");
    expect(holes[3]!.expectedType).toBe("number");

    expect(holes[4]!.message).toBe("parallel result");
    expect(holes[4]!.expectedType).toBe("number");

    expect(holes[5]!.message).toBe("false case");
    expect(holes[5]!.expectedType).toBe("number");

    expect(holes[6]!.message).toBeUndefined();
    expect(holes[6]!.expectedType).toBeUndefined();
  });

  it("resolves cross-file virtual imports accurately", async () => {
    const typesFun = `
import { Schema } from "effect"

export schema Item = {
  id: String
  qty: Number
}
`.trim();

    const appFun = `
import { Effect } from "effect"
import { Item } from "./types.js"

export makeItem = (id: String): Effect<Item> => Effect.succeed({ id: id, qty: 1 })
`.trim();

    const report = await Effect.runPromise(
      queryVirtualFiles({
        "types.fun": typesFun,
        "app.fun": appFun,
      }),
    );

    expect(report.files).toHaveLength(2);
    const appReport = report.files.find((f) => f.file === "app.fun")!;
    expect(appReport.imports).toEqual(["effect", "./types.js"]);

    const makeItem = appReport.symbols.find((s) => s.name === "makeItem")!;
    expect(makeItem.kind).toBe("function");
    expect(makeItem.effect).toBeDefined();
    expect(makeItem.effect!.success).toContain("id: string");
    expect(makeItem.effect!.success).toContain("qty: number");
    expect(makeItem.effect!.error).toBe("never");
    expect(makeItem.effect!.requirements).toEqual([]);
  });

  it("fails fast when queryVirtualFiles omits a local import", async () => {
    const projectDir = await fs.mkdtemp(
      path.join(process.cwd(), ".tmp-query-missing-import-"),
    );
    try {
      await fs.writeFile(
        path.join(projectDir, "greeter.fun"),
        "export service Greeter = {\n  greet: (name: String) => String\n}",
        "utf-8",
      );

      await expect(
        Effect.runPromise(
          queryVirtualFiles(
            {
              "consumer.fun":
                'import { Greeter } from "./greeter.js"\nexport useGreeter = () => Greeter.greet("Ada")\n',
            },
            { cwd: projectDir },
          ),
        ),
      ).rejects.toThrow(
        /resolves to 'greeter.fun'.*missing from virtualInputFiles/,
      );
    } finally {
      await fs.rm(projectDir, { recursive: true, force: true });
    }
  });

  it("resolves on-disk TypeScript imports and reports unresolved local modules", async () => {
    const cwd = await fs.mkdtemp(path.join(tmpDir, "disk-import-"));
    await fs.writeFile(path.join(cwd, "value.ts"), "export const value = 42;");
    const query = (specifier: string) =>
      Effect.runPromise(
        queryVirtualFiles(
          {
            "consumer.fun": `import { value } from "${specifier}"\nexport result = value`,
          },
          { cwd },
        ),
      );
    expect((await query("./value.js")).files[0]?.symbols).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "result", type: "42" }),
      ]),
    );
    await expect(query("./missing.js")).rejects.toThrow(
      /local import '\.\/missing\.js' could not be resolved/,
    );
  });

  it("loads transitive local imports when querying a single file", async () => {
    const projectDir = await fs.mkdtemp(
      path.join(process.cwd(), ".tmp-query-imports-"),
    );
    try {
      await fs.writeFile(
        path.join(projectDir, "greeter.fun"),
        `
import { Effect } from "effect"

export service Greeter = {
  greet: (name: String) => Effect<String>
}
`.trim(),
        "utf-8",
      );
      await fs.writeFile(
        path.join(projectDir, "consumer.fun"),
        `
import { Effect } from "effect"
import { Greeter } from "./greeter.js"

export useGreeter = () =>
  effect {
    message <- Greeter.greet("Ada")
    => message
  }
`.trim(),
        "utf-8",
      );

      const report = await Effect.runPromise(
        queryFiles(["consumer.fun"], { cwd: projectDir }),
      );
      const consumer = report.files.find(
        (file) => file.file === "consumer.fun",
      );
      const useGreeter = consumer?.symbols.find(
        (symbol) => symbol.name === "useGreeter",
      );

      expect(useGreeter?.type).toContain(
        "Effect.Effect<string, never, Greeter>",
      );
      expect(useGreeter?.effect).toEqual({
        success: "string",
        error: "never",
        requirements: ["Greeter"],
      });
    } finally {
      await fs.rm(projectDir, { recursive: true, force: true });
    }
  });

  it("queries real files on disk via queryFiles including examples", async () => {
    const report = await Effect.runPromise(
      queryFiles(["examples/greeter-service.fun", "examples/shapes.fun"]),
    );

    expect(report.files).toHaveLength(2);

    const greeterReport = report.files[0]!;
    expect(greeterReport.file).toBe("examples/greeter-service.fun");
    const mainSym = greeterReport.symbols.find((s) => s.name === "main");
    expect(mainSym).toBeDefined();
    expect(mainSym!.effect).toEqual({
      success: "string",
      error: "never",
      requirements: [],
    });

    const shapesReport = report.files[1]!;
    expect(shapesReport.file).toBe("examples/shapes.fun");
    const shapeSym = shapesReport.symbols.find((s) => s.name === "Shape");
    expect(shapeSym?.kind).toBe("schema");
    const areaSym = shapesReport.symbols.find((s) => s.name === "area");
    expect(areaSym?.kind).toBe("function");
    expect(areaSym?.type).toContain("=> number");

    const diskPath = path.join(tmpDir, "local.fun");
    await fs.writeFile(
      diskPath,
      'export greeting: String = "hello"\n',
      "utf-8",
    );
    const diskReport = await Effect.runPromise(
      queryFiles(["local.fun"], { cwd: tmpDir }),
    );
    expect(diskReport.files[0]!.symbols[0]).toMatchObject({
      name: "greeting",
      kind: "binding",
      exported: true,
      type: "string",
    });
  });

  it("formats reports in both JSON and human-readable formats", async () => {
    const report: QueryReport = await Effect.runPromise(
      queryVirtualFiles({
        "demo.fun": `
import { Effect } from "effect"

export service Auth = {
  currentUser: () => Effect<String>
}
export greet = (): Effect<String, Never, Auth> =>
  effect {
    user <- Auth.currentUser()
    => "Hi " + user
  }

export pending: Number = ??? "fill me"
`.trim(),
      }),
    );

    const jsonText = formatQueryReport(report, { json: true });
    const parsed = JSON.parse(jsonText) as QueryReport;
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.files[0]!.file).toBe("demo.fun");
    expect(parsed.files[0]!.symbols.some((s) => s.name === "greet")).toBe(true);
    expect(parsed.files[0]!.holes).toHaveLength(1);

    const humanText = formatQueryReport(report);
    expect(humanText).toContain("File: demo.fun");
    expect(humanText).toContain("Imports: effect");
    expect(humanText).toContain("export service Auth:");
    expect(humanText).toContain("export function greet:");
    expect(humanText).toContain(
      "effect: success=string, error=never, requirements=Auth",
    );
    expect(humanText).toContain('??? "fill me" -> expected number (demo.fun:');
  });

  it("runs queryCommand CLI across semantic, --symbol, --escapes, and --json flags", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      await Effect.runPromise(
        queryCommand(["examples/shapes.fun", "--symbol", "area", "--json"]),
      );
      const output = String(logSpy.mock.calls.at(-1)?.[0] ?? "");
      const parsed = JSON.parse(output) as QueryReport;
      expect(parsed.files[0]!.symbols.map((s) => s.name)).toEqual(["area"]);

      logSpy.mockClear();
      await Effect.runPromise(
        queryCommand(["examples/js-ts-interop.fun", "--escapes", "--json"]),
      );
      const escapeOutput = String(logSpy.mock.calls.at(-1)?.[0] ?? "");
      const escapeParsed = JSON.parse(escapeOutput) as {
        counts: { rawTs: number; jsInterop: number; total: number };
      };
      expect(escapeParsed.counts.rawTs).toBe(2);
      expect(escapeParsed.counts.jsInterop).toBe(4);
    } finally {
      logSpy.mockRestore();
    }
  });

  it("fails cleanly when a file cannot be read or compiled", async () => {
    const missingExit = await Effect.runPromiseExit(
      queryFiles(["does-not-exist.fun"], { cwd: tmpDir }),
    );
    expect(missingExit._tag).toBe("Failure");

    const invalidExit = await Effect.runPromiseExit(
      queryVirtualFiles({ "broken.fun": "export = (" }),
    );
    expect(invalidExit._tag).toBe("Failure");
  });
});
