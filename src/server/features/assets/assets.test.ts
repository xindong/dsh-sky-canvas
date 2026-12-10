import { afterEach, expect, test } from "bun:test";
import { Buffer } from "node:buffer";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type CanvasDatabase, createDatabase } from "../../db/index.js";
import { assetObjects, canvases, canvasImages } from "../../db/schema.js";
import { createApp } from "../../index.js";

let database: CanvasDatabase;
afterEach(() => database?.close());
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
  "base64",
);
const prefix = "/sky-canvas/api";
const json = (value: unknown) => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(value),
});
function form(name = "pixel.png", kind = "image", bytes: Uint8Array = png, mime = "image/png") {
  const body = new FormData();
  body.set("file", new File([new Uint8Array(bytes)], name, { type: mime }));
  body.set("kind", kind);
  return body;
}
async function setup() {
  database = await createDatabase(":memory:");
  return createApp({ database });
}

test("independent assets deduplicate bytes, count node uses and protect live references", async () => {
  const app = await setup();
  const { item: canvas } = await (await app.request(`${prefix}/canvases`, json({}))).json();
  const { item: first } = await (
    await app.request(`${prefix}/assets`, { method: "POST", body: form() })
  ).json();
  const { item: second } = await (
    await app.request(`${prefix}/assets`, { method: "POST", body: form("other.png") })
  ).json();
  expect(first.assetId).not.toBe(second.assetId);
  expect(await database.read((db) => db.select().from(assetObjects).all())).toHaveLength(1);
  for (let i = 0; i < 2; i++)
    expect(
      (await app.request(`${prefix}/canvases/${canvas.id}/assets/${first.assetId}`, json({})))
        .status,
    ).toBe(201);
  const catalog = await (await app.request(`${prefix}/assets`)).json();
  expect(catalog.totalBytes).toBe(png.byteLength);
  expect(
    catalog.assets.find((row: { assetId: string }) => row.assetId === first.assetId).uses[0].count,
  ).toBe(2);
  expect(
    await (
      await app.request(
        `${prefix}/assets/delete`,
        json({ assetIds: [first.assetId, second.assetId] }),
      )
    ).json(),
  ).toEqual({ deleted: [second.assetId], blocked: [first.assetId] });
  expect(Buffer.from(await (await app.request(first.url)).arrayBuffer())).toEqual(png);
  await app.request(`${prefix}/canvases/${canvas.id}`, { method: "DELETE" });
  expect((await app.request(first.url)).status).toBe(200);
  expect(
    await (
      await app.request(`${prefix}/assets/delete`, json({ assetIds: [first.assetId] }))
    ).json(),
  ).toEqual({ deleted: [first.assetId], blocked: [] });
  expect(await database.read((db) => db.select().from(assetObjects).all())).toHaveLength(0);
});

test("document kind is explicit even without an extension or a useful MIME", async () => {
  const app = await setup();
  const response = await app.request(`${prefix}/assets`, {
    method: "POST",
    body: form("镜头 1｜午后咖啡馆", "markdown", Buffer.from("# 内容"), "application/octet-stream"),
  });
  expect(response.status).toBe(201);
  const { item } = await response.json();
  expect(item.kind).toBe("markdown");
  expect(await (await app.request(item.url)).text()).toBe("# 内容");
  // Undrawable "images" are kept as files (downloadable, nothing lost), not refused.
  const fake = await app.request(`${prefix}/assets`, {
    method: "POST",
    body: form("fake.png", "image", Buffer.from("not an image")),
  });
  expect(fake.status).toBe(201);
  expect((await fake.json()).item.kind).toBe("file");
});

test("the image-only DSH database adopts original bytes and IDs once and retains them after canvas deletion", async () => {
  const directory = await mkdtemp(join(tmpdir(), "dsh-asset-adoption-"));
  try {
    database = await createDatabase(join(directory, "app.db"));
    await database.write(async (tx) => {
      await tx
        .insert(canvases)
        .values({ id: "board", name: "old", nameKey: "old", createdAt: "then", updatedAt: "then" });
      await tx.insert(canvasImages).values({
        id: "old-image",
        canvasId: "board",
        name: "old.png",
        mime: "image/png",
        bytes: png,
        x: 10,
        y: 20,
        width: 1,
        height: 1,
        createdAt: "then",
      });
    });
    database.close();
    database = await createDatabase(join(directory, "app.db"));
    const app = createApp({ database });
    const { assets } = await (await app.request(`${prefix}/assets`)).json();
    expect(assets).toHaveLength(1);
    expect(assets[0].assetId).toBe("old-image");
    expect(assets[0].uses[0].count).toBe(1);
    await app.request(`${prefix}/canvases/board`, { method: "DELETE" });
    expect(Buffer.from(await (await app.request(assets[0].url)).arrayBuffer())).toEqual(png);
    database.close();
    database = await createDatabase(join(directory, "app.db"));
    expect(await database.read((db) => db.select().from(assetObjects).all())).toHaveLength(1);
  } finally {
    database.close();
    await rm(directory, { recursive: true, force: true });
  }
});
