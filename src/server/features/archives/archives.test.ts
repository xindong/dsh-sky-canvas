import { afterEach, expect, test } from "bun:test";
import { Buffer } from "node:buffer";
import { strToU8, zipSync } from "fflate";
import type { BoardDocument } from "pixiboardjs/core";
import { type CanvasDatabase, createDatabase } from "../../db/index.js";
import { assetItems, assetObjects, canvases } from "../../db/schema.js";
import { createApp } from "../../index.js";
import { registerAsset } from "../assets/storage.js";
import { callCanvasAgent } from "../canvases/agent.js";
import { loadDocument, persistDocument } from "../canvases/documents.js";
import { exportArchive } from "./archive-export.js";
import { importArchive } from "./archive-import.js";
import { decodeArchive, MAX_ARCHIVE_BYTES } from "./zip.js";

let database: CanvasDatabase;
afterEach(() => database?.close());
async function setup() {
  database = await createDatabase(":memory:");
  await database.write(async (tx) => {
    await tx.insert(canvases).values({
      id: "board",
      name: "画布呀",
      nameKey: "画布呀",
      createdAt: "now",
      updatedAt: "now",
    });
  });
}
function document(nodes: unknown[] = []) {
  return { schemaVersion: 1, revision: 0, nodes, assets: [] };
}
const note = (id: string) => ({
  id,
  type: "text",
  typeVersion: 1,
  x: 1,
  y: 2,
  width: 240,
  height: 160,
  rotation: 0,
  zIndex: 0,
  props: { text: "保留正文" },
});

test("Cindy-compatible archive roundtrip preserves bytes, geometry, connections, kinds and generates a unique actual name", async () => {
  await setup();
  await callCanvasAgent(database, "board", "canvas.write", {
    type: "create",
    nodes: [
      { ref: "a", type: "text", props: { text: "正文 A" } },
      { ref: "b", type: "text", props: { text: "正文 B" } },
    ],
    connections: [{ from: "a", to: "b" }],
  });
  const data = Buffer.from("# 文档原件");
  const asset = await database.write((tx) =>
    registerAsset(
      tx,
      { name: "镜头 1｜午后咖啡馆", kind: "markdown", mime: "application/octet-stream" },
      data,
    ),
  );
  const app = createApp({ database });
  await app.request(`/sky-canvas/api/canvases/board/assets/${asset.id}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ x: 400, y: 200 }),
  });
  const backup = await exportArchive(database, "board");
  if (!backup) throw new Error("export failed");
  const { manifest, files } = decodeArchive(backup.bytes);
  expect(manifest.format).toBe("sky-canvas-archive");
  expect(manifest.assets[asset.id].file.endsWith(".md")).toBe(true);
  expect(Buffer.from(files.get(asset.id) ?? [])).toEqual(data);
  const imported = await importArchive(database, backup.bytes, "canvas.zip");
  expect(imported.canvasName).toBe("画布呀 2");
  expect(imported.nodeCount).toBe(3);
  expect(imported.assetCount).toBe(1);
  if (!imported.item) throw new Error("import failed");
  const importedId = imported.item.id;
  expect(importedId).toMatch(/^CVS[23456789abcdefghjkmnpqrstuvwxyz]{6,}$/);
  const importedDocument = await database.write((tx) => loadDocument(tx, importedId));
  for (const node of importedDocument?.nodes ?? [])
    expect(node.id).toMatch(/^(TXT|MD)[23456789abcdefghjkmnpqrstuvwxyz]{5,}$/);
  expect(importedDocument?.assets[0].id).toMatch(/^AMD[23456789abcdefghjkmnpqrstuvwxyz]{6,}$/);
  const copy = await database.write((tx) => loadDocument(tx, importedId));
  const original = await database.write((tx) => loadDocument(tx, "board"));
  expect(
    copy?.nodes.map((node) => node.id).some((id) => original?.nodes.some((node) => node.id === id)),
  ).toBe(false);
  expect(copy?.nodes.find((node) => node.type === "markdown")).toMatchObject({ x: 400, y: 200 });
  const connections = copy?.metadata?.connections as Array<{ source: string; target: string }>;
  expect(connections).toHaveLength(1);
  expect(copy?.nodes.some((node) => node.id === connections[0].source)).toBe(true);
  expect(copy?.nodes.some((node) => node.id === connections[0].target)).toBe(true);
  expect(await database.read((db) => db.select().from(assetObjects).all())).toHaveLength(1);
});

test("a prefixed DEFLATE backup uses manifest kind over extension guesses", async () => {
  await setup();
  const node = { ...note("file"), type: "markdown", assetRefs: { primary: { assetId: "old" } } };
  const manifest = {
    format: "sky-canvas-archive",
    version: 1,
    canvasName: "导入",
    document: document([node]),
    assets: {
      old: {
        file: "assets/original.bin",
        name: "镜头 0.4s",
        mime: "application/octet-stream",
        kind: "markdown",
      },
    },
  };
  const bytes = zipSync(
    {
      "backup/canvas.json": strToU8(JSON.stringify(manifest)),
      "backup/assets/original.bin": strToU8("# 原文"),
    },
    { level: 6 },
  );
  const imported = await importArchive(database, bytes, "archive.zip");
  expect(imported.assetCount).toBe(1);
  expect((await database.read((db) => db.select().from(assetItems).all()))[0].kind).toBe(
    "markdown",
  );
});

test("invalid connections roll back imported assets and canvas creation together", async () => {
  await setup();
  const manifest = {
    format: "sky-canvas-archive",
    version: 1,
    document: {
      ...document([note("a")]),
      metadata: { connections: [{ id: "bad", source: "a", target: "missing" }] },
    },
    assets: { old: { file: "asset.txt", name: "text", kind: "text-file", mime: "text/plain" } },
  };
  const bytes = zipSync({
    "canvas.json": strToU8(JSON.stringify(manifest)),
    "asset.txt": strToU8("must rollback"),
  });
  await expect(importArchive(database, bytes, "bad.zip")).rejects.toThrow(
    "invalid_connection_endpoints",
  );
  expect(await database.read((db) => db.select().from(assetItems).all())).toHaveLength(0);
  expect(await database.read((db) => db.select().from(assetObjects).all())).toHaveLength(0);
  expect(await database.read((db) => db.select().from(canvases).all())).toHaveLength(1);
});

test("malformed, traversing and over-expanded ZIPs are rejected before any writes", async () => {
  await setup();
  expect(() => decodeArchive(new Uint8Array([1, 2, 3]))).toThrow();
  const manifest = strToU8(
    JSON.stringify({ format: "sky-canvas-archive", version: 1, document: document(), assets: {} }),
  );
  expect(() => decodeArchive(zipSync({ "../canvas.json": manifest }))).toThrow();
  const bomb = zipSync({ "canvas.json": manifest }, { level: 0 });
  const view = new DataView(bomb.buffer);
  for (let i = 0; i < bomb.length - 4; i++)
    if (view.getUint32(i, true) === 0x02014b50) {
      view.setUint32(i + 24, MAX_ARCHIVE_BYTES + 1, true);
      break;
    }
  expect(() => decodeArchive(bomb)).toThrow();
  const file = new FormData();
  file.set("file", new File([new Uint8Array([1])], "bad.zip"));
  expect(
    (
      await createApp({ database }).request("/sky-canvas/api/archives", {
        method: "POST",
        body: file,
      })
    ).status,
  ).toBe(400);
});

test("empty canvases can be backed up and restored", async () => {
  await setup();
  await database.write(async (tx) => {
    const doc = await loadDocument(tx, "board");
    if (doc) await persistDocument(tx, "board", doc as BoardDocument);
  });
  const backup = await exportArchive(database, "board");
  if (!backup) throw new Error("export failed");
  const imported = await importArchive(database, backup.bytes, "empty.zip");
  expect(imported.nodeCount).toBe(0);
  expect(imported.assetCount).toBe(0);
});
