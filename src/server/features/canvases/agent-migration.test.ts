import { afterEach, expect, test } from "bun:test";
import { mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readConnections } from "pixiboardjs/core";
import { type CanvasDatabase, createDatabase } from "../../db/index.js";
import { assetItems, assetObjects, canvases } from "../../db/schema.js";
import { callCanvasAgent } from "./agent.js";
import { loadDocument } from "./documents.js";
import { inspectFiles } from "./files.js";

let database: CanvasDatabase;
let dir: string;
afterEach(async () => {
  database?.close();
  if (dir) await rm(dir, { recursive: true, force: true });
});
async function setup() {
  database = await createDatabase(":memory:");
  dir = await mkdtemp(join(tmpdir(), "sky-tools-"));
  await database.write(async (tx) => {
    await tx
      .insert(canvases)
      .values({ id: "board", name: "Board", nameKey: "board", createdAt: "now", updatedAt: "now" });
  });
}
const run = (input: unknown) =>
  callCanvasAgent(database, "board", "canvas.write", input, undefined, dir);
const doc = () => database.write((tx) => loadDocument(tx, "board"));
test("inline documents import, partial text edits keep the old original; files returns readonly original and text", async () => {
  await setup();
  expect(
    (
      await run({
        type: "create",
        nodes: [
          { type: "markdown", content: "# 原始内容", name: "说明.md" },
          { type: "text", content: "便签" },
        ],
      })
    ).ok,
  ).toBe(true);
  const before = (await doc())!;
  const node = before.nodes.find((n) => n.type === "markdown")!;
  const first = node.assetRefs!.primary.assetId;
  const files = await inspectFiles(
    database,
    "board",
    { ids: [node.id, before.nodes.find((n) => n.type === "text")!.id, "missing"] },
    join(dir, "exports"),
  );
  expect(files.data.items[0]).toMatchObject({ ok: true, text: "# 原始内容", read_only: true });
  expect(files.data.items[1]).toMatchObject({ ok: true, text: "便签" });
  expect(files.data.items[2]).toMatchObject({ ok: false });
  expect(
    (await run({ type: "update", nodes: [{ id: node.id, edits: [{ old: "原始", new: "新的" }] }] }))
      .ok,
  ).toBe(true);
  const after = (await doc())!;
  expect(after.nodes.find((n) => n.id === node.id)!.assetRefs!.primary.assetId).not.toBe(first);
  expect((await database.read((db) => db.select().from(assetItems).all())).length).toBe(2);
});
test("file/path imports and image dimensions; path traversal and symlink escapes reject atomically", async () => {
  await setup();
  await writeFile(join(dir, "note.txt"), "local");
  const result = await run({ type: "create", nodes: [{ type: "text-file", path: "note.txt" }] });
  expect(result.ok).toBe(true);
  const path = join(dir, "pixel.png");
  await writeFile(
    path,
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jZQ0AAAAASUVORK5CYII=",
      "base64",
    ),
  );
  expect(
    (
      await run({
        type: "create",
        nodes: [{ type: "image", source: { type: "file", path: "pixel.png" } }],
      })
    ).ok,
  ).toBe(true);
  const image = await database.read((db) => db.select().from(assetItems).all());
  expect(image.find((a) => a.kind === "image")).toMatchObject({ width: 1, height: 1 });
  await symlink("/etc/hosts", join(dir, "escape"));
  await expect(
    run({ type: "create", nodes: [{ type: "text-file", path: "escape" }] }),
  ).rejects.toThrow("工作目录");
  await expect(
    run({ type: "create", nodes: [{ type: "text-file", path: "../../etc/hosts" }] }),
  ).rejects.toThrow();
  expect((await doc())!.nodes).toHaveLength(2);
});
test("failed SDK batch rolls back imported assets and originals", async () => {
  await setup();
  const result = await run({
    type: "create",
    nodes: [
      { type: "markdown", content: "should rollback" },
      { type: "unknown", content: "invalid" },
    ],
  });
  expect(result.ok).toBe(false);
  expect((await doc())!.nodes).toHaveLength(0);
  expect(await database.read((db) => db.select().from(assetItems).all())).toHaveLength(0);
  expect(await database.read((db) => db.select().from(assetObjects).all())).toHaveLength(0);
});
test("tidy uses Cindy graph layout, skips locked nodes; delete connections by endpoints", async () => {
  await setup();
  await run({
    type: "create",
    nodes: [
      { type: "text", ref: "a", content: "A", x: 100, y: 100 },
      { type: "text", ref: "b", content: "B", x: 100, y: 100 },
      { type: "text", content: "固定", locked: true, x: 12, y: 12 },
    ],
    connections: [{ from: "a", to: "b" }],
  });
  const before = (await doc())!;
  const fixed = before.nodes.find((n) => n.locked)!;
  const edge = readConnections(before.metadata)[0];
  expect((await run({ type: "tidy" })).ok).toBe(true);
  const next = (await doc())!;
  expect(next.nodes.find((n) => n.id === fixed.id)).toMatchObject({ x: 12, y: 12 });
  const a = next.nodes.find((n) => n.id === edge.source)!;
  const b = next.nodes.find((n) => n.id === edge.target)!;
  expect(b.x).toBeGreaterThan(a.x + a.width);
  expect(a.x % 12).toBe(0);
  await expect(run({ type: "tidy", nodeIds: [a.id, "missing"] })).rejects.toThrow("找不到节点");
  expect((await run({ type: "delete", connections: [{ from: a.id, to: b.id }] })).ok).toBe(true);
  expect(readConnections((await doc())!.metadata)).toHaveLength(0);
  expect((await run({ type: "delete", connections: [{ from: a.id, to: b.id }] })).ok).toBe(true);
});
