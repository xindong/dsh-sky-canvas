import { expect, test } from "bun:test";
import { validateArgs } from "@deepseek-ai/dsh-tools";
import { readProperties, writeProperties } from "./tool-schema.js";

const id = { type: "string", description: "画布 ID" } as const;
const write = writeProperties(id);
const read = readProperties(id);
const ok = (spec: typeof write, args: unknown) => expect(validateArgs(spec, args)).toEqual([]);

test("writes accept the shapes the model is told about", () => {
  ok(write, {
    type: "create",
    nodes: [
      { type: "markdown", ref: "doc", name: "方案", content: "# 标题" },
      {
        type: "image",
        near: { node: "doc", side: "right" },
        source: { type: "url", url: "https://a.b/c.png" },
      },
      { type: "text-file", path: "notes/a.ts" },
    ],
    connections: [{ from: "doc", to: "IMG_1" }],
  });
  ok(write, { type: "update", nodes: [{ id: "TXT_1", edits: [{ old: "a", new: "b" }] }] });
  ok(write, { type: "delete", nodeIds: ["TXT_1"], connections: [{ from: "a", to: "b" }] });
  ok(write, { type: "tidy", nodeIds: ["a", "b"] });
});

test("bad writes fail with a readable path", () => {
  expect(validateArgs(write, { type: "move" }).join()).toContain("type");
  expect(validateArgs(write, { type: "create", nodes: [{ type: "poster" }] }).join()).toContain(
    "nodes",
  );
  expect(
    validateArgs(write, { type: "create", nodes: [{ type: "text", near: {} }] }).length,
  ).toBeGreaterThan(0);
});

test("reads include the host-only types", () => {
  ok(read, { type: "canvases" });
  ok(read, { type: "files", ids: ["IMG_1"] });
  ok(read, { type: "nodes", types: ["image"], limit: 20 });
  const description = (read.type as { description: string }).description;
  for (const kind of ["map", "nodes", "assets", "files", "canvases"])
    expect(description).toContain(kind);
});

test("every property has a description", () => {
  for (const spec of [read, write])
    for (const [name, prop] of Object.entries(spec))
      expect((prop as { description?: string }).description, name).toBeTruthy();
});
