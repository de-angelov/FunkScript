import { expect, it } from "vitest";
import { Effect } from "effect";
import { typeCheckSource } from "../src/compiler/check.js";
import { execute, expectNoDiagnostics } from "./helpers/compiler.js";
it("preserves spreads and evaluates nested updates in source order", async () => {
  const calls: string[] = [];
  const { run, base } = await execute(
    `export base = { user: { name: "Ann" } }
export run = { ...base, ...extra(), user.name: change(), ...replace(), user.name: last() }`,
    {
      scope: {
        extra: () => {
          calls.push("extra");
          return { active: 1 };
        },
        change: () => {
          calls.push("change");
          return "Sam";
        },
        replace: () => {
          calls.push("replace");
          return { user: { name: "Pat", id: 2 } };
        },
        last: () => {
          calls.push("last");
          return "Kim";
        },
      },
    },
  );
  expect(calls).toEqual(["extra", "change", "replace", "last"]);
  expect(run).toEqual({ active: 1, user: { name: "Kim", id: 2 } });
  expect(base.user.name).toBe("Ann");
});

it("keeps user draft names visible inside nested updates", async () => {
  const { run } = await execute(`base = { name: "Ann", user: { name: "Ann" } }
draft = { name: "Sam" }
draft_ = "!"
export run = { ...base, user.name: draft.name + draft_ }`);
  expect(run.user.name).toBe("Sam!");
});

it("supports deep dot-path updates with readonly arrays, nested readonly records, pipelines, and mut recipes", async () => {
  const source = `export schema LineItem = {
  sku: String
  labels: Array<String>
}
export schema Editor = {
  title: String
  tags: Array<String>
  items: Array<LineItem>
}
export schema Model = {
  editor: Editor
  workspace: {
    editor: Editor
  }
}

export setTags = (model: Model, nextTags: Array<String>): Model =>
  { ...model, editor.tags: nextTags }

export filterTags = (model: Model, drop: String): Model =>
  { ...model, editor.tags: model.editor.tags |> filter((t) => t #! drop) }

export replaceEditor = (model: Model, nextEditor: Editor): Model =>
  { ...model, editor: nextEditor }

export replaceNestedEditor = (model: Model, nextEditor: Editor): Model =>
  { ...model, workspace.editor: nextEditor }

export replaceItems = (model: Model, nextItems: Array<LineItem>): Model =>
  { ...model, editor.items: nextItems }

export replaceFirstItem = (items: Array<LineItem>, nextItem: LineItem): Array<LineItem> =>
  items |> mut (draft) =>
    draft[0] = nextItem
    draft

export replaceTagsInMut = (model: Model, nextTags: Array<String>): Model =>
  model |> mut (draft) =>
    draft.editor.tags = nextTags
    draft`;

  await expectNoDiagnostics(source, "readonly-nested-updates.fun");

  const mod = await execute(source);
  const initialItem = { sku: "A", labels: ["orig"] };
  const initialEditor = {
    title: "Draft",
    tags: ["one", "two"],
    items: [initialItem],
  };
  const model = {
    editor: initialEditor,
    workspace: { editor: initialEditor },
  };

  const nextTags = ["alpha", "beta"];
  const withTags = mod.setTags(model, nextTags);
  expect(withTags.editor.tags).toEqual(["alpha", "beta"]);
  expect(model.editor.tags).toEqual(["one", "two"]);

  const filtered = mod.filterTags(model, "one");
  expect(filtered.editor.tags).toEqual(["two"]);
  expect(model.editor.tags).toEqual(["one", "two"]);

  const nextEditor = { title: "Published", tags: ["live"], items: [] };
  expect(mod.replaceEditor(model, nextEditor).editor).toEqual(nextEditor);
  const nestedUpdated = mod.replaceNestedEditor(model, nextEditor);
  expect(nestedUpdated.workspace.editor).toEqual(nextEditor);
  expect(model.workspace.editor.title).toBe("Draft");

  const nextItem = { sku: "B", labels: ["fresh"] };
  const withItems = mod.replaceItems(model, [nextItem]);
  expect(withItems.editor.items).toEqual([nextItem]);
  expect(model.editor.items).toEqual([initialItem]);

  const replacedFirst = mod.replaceFirstItem([initialItem], nextItem);
  expect(replacedFirst).toEqual([nextItem]);

  const mutatedTags = mod.replaceTagsInMut(model, ["gamma"]);
  expect(mutatedTags.editor.tags).toEqual(["gamma"]);
  expect(model.editor.tags).toEqual(["one", "two"]);
});

it("avoids user castDraft bindings in deep dot-path updates", async () => {
  const source = `export schema Editor = {
  tags: Array<String>
}
export schema Model = {
  editor: Editor
}

castDraft = 1
export setTags = (model: Model, nextTags: Array<String>): Model =>
  { ...model, editor.tags: nextTags }
export keepValue = castDraft`;

  await expectNoDiagnostics(source, "castdraft-collision.fun");
  const mod = await execute(source);
  expect(
    mod.setTags({ editor: { tags: ["old"] } }, ["new"]).editor.tags,
  ).toEqual(["new"]);
  expect(mod.keepValue).toBe(1);
});

it("still rejects type mismatches in deep dot-path updates and mut assignments", async () => {
  const badArrayType = `export schema Editor = {
  title: String
  tags: Array<String>
}
export schema Model = {
  editor: Editor
}

export setBadTags = (model: Model, nextTags: Array<Number>): Model =>
  { ...model, editor.tags: nextTags }`;

  const checkedArray = await Effect.runPromise(
    typeCheckSource(badArrayType, "bad-dotpath-array.fun"),
  );
  expect(checkedArray.success).toBe(false);
  expect(checkedArray.formattedOutput).toMatch(/number\[\].*string\[\]|TS2322/);

  const badRecordType = `export schema Editor = {
  title: String
  tags: Array<String>
}
export schema Model = {
  workspace: {
    editor: Editor
  }
}

export setBadEditor = (model: Model, wrong: { title: Number, tags: Array<String> }): Model =>
  { ...model, workspace.editor: wrong }`;

  const checkedRecord = await Effect.runPromise(
    typeCheckSource(badRecordType, "bad-dotpath-record.fun"),
  );
  expect(checkedRecord.success).toBe(false);

  const badMutItem = `export schema LineItem = {
  sku: String
  labels: Array<String>
}

export badReplace = (items: Array<LineItem>, bad: { sku: Number, labels: Array<String> }): Array<LineItem> =>
  items |> mut (draft) =>
    draft[0] = bad
    draft`;

  const checkedMut = await Effect.runPromise(
    typeCheckSource(badMutItem, "bad-mut-item.fun"),
  );
  expect(checkedMut.success).toBe(false);
});
