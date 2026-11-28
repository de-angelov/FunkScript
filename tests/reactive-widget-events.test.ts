import { describe, expect, it, vi } from "vitest";
import { Effect } from "effect";
import { transform } from "esbuild";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { compileString } from "../src/compiler.js";

describe("reactive widget event handlers", () => {
  it("runs click handlers immediately when the host invokes them", async () => {
    const dir = await mkdtemp(path.join(process.cwd(), ".widget-test-"));
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      const file = path.resolve("examples/reactive-widget.funx");
      const source = await readFile(file, "utf8");
      const compiled = await Effect.runPromise(compileString(source, file));
      const js = await transform(compiled.typescript, {
        loader: "tsx",
        format: "esm",
        jsxFactory: "React.createElement",
      });
      const modulePath = path.join(dir, "widget.mjs");
      await writeFile(modulePath, js.code);
      const { CounterWidget } = await import(pathToFileURL(modulePath).href);
      const root = CounterWidget({
        title: "Test",
        initialCount: 5,
        step: 1,
        min: 0,
        max: 10,
        variant: "primary",
      });
      const buttons: Array<{ props: { onClick: () => unknown } }> = [];
      const visit = (value: any) => {
        if (!value || typeof value !== "object") return;
        if (value.tag === "button") buttons.push(value);
        for (const child of value.children ?? []) visit(child);
      };
      visit(root);
      expect(buttons).toHaveLength(3);
      for (const button of buttons)
        expect(button.props.onClick()).toBeUndefined();
      expect(log.mock.calls.map(([message]) => message)).toEqual([
        "Decrement clicked",
        "Increment clicked",
        "Reset clicked",
      ]);
    } finally {
      log.mockRestore();
      await rm(dir, { recursive: true, force: true });
    }
  });
});
