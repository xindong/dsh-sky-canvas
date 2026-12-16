import { afterEach, expect, test } from "bun:test";
import { type CanvasDatabase, createDatabase } from "../../db/index.js";
import { canvases } from "../../db/schema.js";
import { callCanvasAgent } from "./agent.js";
import { loadDocument } from "./documents.js";

let database: CanvasDatabase;
afterEach(() => database?.close());
test("SDK agent creates text and connections, applies edits and rolls back invalid batches", async () => {
  database = await createDatabase(":memory:");
  await database.write(async (tx) => {
    await tx
      .insert(canvases)
      .values({ id: "board", name: "test", nameKey: "test", createdAt: "now", updatedAt: "now" });
  });
  const created = await callCanvasAgent(database, "board", "canvas.write", {
    type: "create",
    nodes: [
      { ref: "a", name: "a", type: "text", props: { text: "原始内容" } },
      { ref: "b", name: "b", type: "text", props: { text: "结论" } },
    ],
    connections: [{ from: "a", to: "b" }],
  });
  expect(created.ok).toBe(true);
  let document = await database.write((tx) => loadDocument(tx, "board"));
  expect(document?.nodes).toHaveLength(2);
  for (const node of document?.nodes ?? [])
    expect(node.id).toMatch(/^TXT[23456789abcdefghjkmnpqrstuvwxyz]{5,}$/);
  const links = document?.metadata?.connections as { id: string; source: string; target: string }[];
  expect(links[0].id).toBe("LINE_" + links[0].source + "_" + links[0].target);
  const revision = document?.revision;
  const firstId = document?.nodes[0].id;
  const invalid = await callCanvasAgent(database, "board", "canvas.write", {
    type: "update",
    nodes: [
      { id: firstId, props: { text: "不应保存" } },
      { id: "missing", props: { text: "失败" } },
    ],
  });
  expect(invalid.ok).toBe(false);
  document = await database.write((tx) => loadDocument(tx, "board"));
  expect(document?.revision).toBe(revision);
  expect(document?.nodes[0].props).toMatchObject({ text: "原始内容" });
  const edited = await callCanvasAgent(database, "board", "canvas.write", {
    type: "update",
    nodes: [{ id: firstId, edits: [{ old: "原始", new: "新的" }] }],
  });
  expect(edited.ok).toBe(true);
  expect((await database.write((tx) => loadDocument(tx, "board")))?.nodes[0].props).toMatchObject({
    text: "新的内容",
  });
  expect((await callCanvasAgent(database, "board", "canvas.read", { type: "map" })).ok).toBe(true);
});
test("view requests only move the camera and reject unknown nodes", async () => {
  database = await createDatabase(":memory:");
  await database.write(async (tx) => {
    await tx
      .insert(canvases)
      .values({ id: "board", name: "test", nameKey: "test", createdAt: "now", updatedAt: "now" });
  });
  const write = (input: object) => callCanvasAgent(database, "board", "canvas.write", input);
  expect((await write({ type: "view", zoom: 2, center: { x: 10, y: 20 } })).ok).toBe(true);
  const document = await database.write((tx) => loadDocument(tx, "board"));
  expect(document?.metadata?.viewRequest).toMatchObject({ zoom: 2, center: { x: 10, y: 20 } });
  expect(write({ type: "view", nodeIds: ["missing"] })).rejects.toThrow("missing");
  expect(write({ type: "view" })).rejects.toThrow();
});
