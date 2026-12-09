import { afterEach, describe, expect, it } from "bun:test";
import { Buffer } from "node:buffer";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { MAX_IMAGE_BYTES } from "../../../shared/schemas/image.schema.js";
import { type CanvasDatabase, createDatabase } from "../../db/index.js";
import { canvases, canvasImages } from "../../db/schema.js";
import { createApp } from "../../index.js";

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
  "base64",
);
const prefix = "/sky-canvas/api";
type ImageItem = { id: string; canvasId: string; url: string; x: number; y: number; width: number };

describe("image API", () => {
  let database: CanvasDatabase;
  afterEach(() => database?.close());
  async function setup() {
    database = await createDatabase(":memory:");
    const app = createApp({ database });
    const create = async () => {
      const response = await app.request(`${prefix}/canvases`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      return ((await response.json()) as { item: { id: string } }).item.id;
    };
    return { app, create };
  }
  function form(bytes: Uint8Array = png, type = "image/png") {
    const body = new FormData();
    body.set(
      "file",
      new File([new Uint8Array(bytes)], type === "image/jpeg" ? "pixel.jpg" : "pixel.png", {
        type,
      }),
    );
    body.set("width", "1");
    body.set("height", "1");
    return body;
  }

  it("isolates image lists, preserves bytes and patches geometry", async () => {
    const { app, create } = await setup();
    const first = await create();
    const second = await create();
    const response = await app.request(`${prefix}/canvases/${first}/images`, {
      method: "POST",
      body: form(),
    });
    expect(response.status).toBe(201);
    const { item } = (await response.json()) as { item: ImageItem };
    expect(first).toMatch(/^CVS[23456789abcdefghjkmnpqrstuvwxyz]{6,}$/);
    expect(item.id).toMatch(/^AIMG[23456789abcdefghjkmnpqrstuvwxyz]{6,}$/);
    const docPath = prefix + "/canvases/" + first + "/document";
    const doc = (await (await app.request(docPath)).json()).document;
    expect(doc.nodes[0].id).toMatch(/^IMG[23456789abcdefghjkmnpqrstuvwxyz]{5,}$/);
    expect(doc.nodes[0].assetRefs.primary.assetId).toBe(item.id);
    expect(item.canvasId).toBe(first);
    expect(item.x).toBe(80);
    expect(item.y).toBe(80);
    expect(item).not.toHaveProperty("bytes");
    const content = await app.request(item.url);
    expect(content.headers.get("Content-Type")).toBe("image/png");
    expect(content.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(Buffer.from(await content.arrayBuffer())).toEqual(png);
    const list = await app.request(`${prefix}/canvases/${first}/images`);
    expect(await list.json()).toEqual({ items: [item] });
    const other = await app.request(`${prefix}/canvases/${second}/images`);
    expect(await other.json()).toEqual({ items: [] });
    const patch = await app.request(`${prefix}/images/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ x: -5, y: 100, width: 240 }),
    });
    expect(patch.status).toBe(200);
    expect(await patch.json()).toMatchObject({ item: { x: -5, y: 100, width: 240 } });
    const updated = (await (await app.request(docPath)).json()).document;
    expect(updated.nodes).toHaveLength(1);
    expect(updated.nodes[0]).toMatchObject({ id: doc.nodes[0].id, x: -5, y: 100, width: 240 });
    await database.write(async (tx) => {
      await tx.delete(canvases).where(eq(canvases.id, first));
    });
    expect(await database.read((db) => db.select().from(canvasImages).all())).toEqual([]);
  });

  it("places subsequent uploads below existing images", async () => {
    const { app, create } = await setup();
    const id = await create();
    const path = `${prefix}/canvases/${id}/images`;
    await app.request(path, { method: "POST", body: form() });
    const response = await app.request(path, { method: "POST", body: form() });
    expect(await response.json()).toMatchObject({ item: { y: 113 } });
  });

  it("preserves image bytes after reopening a file database", async () => {
    const directory = await mkdtemp(join(tmpdir(), "dsh-images-"));
    try {
      database = await createDatabase(join(directory, "app.db"));
      const app = createApp({ database });
      const canvas = await app.request(`${prefix}/canvases`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const {
        item: { id },
      } = (await canvas.json()) as { item: { id: string } };
      const upload = await app.request(`${prefix}/canvases/${id}/images`, {
        method: "POST",
        body: form(),
      });
      const { item } = (await upload.json()) as { item: ImageItem };
      database.close();
      database = await createDatabase(join(directory, "app.db"));
      const content = await createApp({ database }).request(item.url);
      expect(content.status).toBe(200);
      expect(Buffer.from(await content.arrayBuffer())).toEqual(png);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("rejects false MIME, SVG, invalid geometry, oversized uploads and missing canvases", async () => {
    const { app, create } = await setup();
    const id = await create();
    const path = `${prefix}/canvases/${id}/images`;
    expect(
      (await app.request(path, { method: "POST", body: form(png, "image/jpeg") })).status,
    ).toBe(415);
    expect(
      (
        await app.request(path, {
          method: "POST",
          body: form(Buffer.from("<svg/>"), "image/svg+xml"),
        })
      ).status,
    ).toBe(415);
    const invalid = form();
    invalid.set("width", "Infinity");
    expect((await app.request(path, { method: "POST", body: invalid })).status).toBe(400);
    expect(
      (await app.request(path, { method: "POST", body: form(new Uint8Array(MAX_IMAGE_BYTES + 1)) }))
        .status,
    ).toBe(413);
    expect(
      (await app.request(`${prefix}/canvases/missing/images`, { method: "POST", body: form() }))
        .status,
    ).toBe(404);
    expect((await app.request(`${prefix}/canvases/missing/images`)).status).toBe(404);
    expect((await app.request(`${prefix}/images/missing/content`)).status).toBe(404);
    const emptyPatch = await app.request(`${prefix}/images/missing`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    expect(emptyPatch.status).toBe(400);
  });
});
