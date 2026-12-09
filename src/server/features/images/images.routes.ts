import { Buffer } from "node:buffer";
import { zValidator } from "@hono/zod-validator";
import { asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createAssetId } from "../../../shared/board/id.js";
import {
  imageGeometrySchema,
  MAX_IMAGE_BYTES,
  patchImageSchema,
} from "../../../shared/schemas/image.schema.js";
import type { CanvasDatabase } from "../../db/index.js";
import { assetItems, canvases, canvasImages } from "../../db/schema.js";
import { readAsset, registerAsset } from "../assets/storage.js";
import { loadDocument, syncImageDocument } from "../canvases/documents.js";
import { matchesImageMime } from "./image-upload.js";

const metadata = {
  id: canvasImages.id,
  canvasId: canvasImages.canvasId,
  name: canvasImages.name,
  mime: canvasImages.mime,
  x: canvasImages.x,
  y: canvasImages.y,
  width: canvasImages.width,
  height: canvasImages.height,
  createdAt: canvasImages.createdAt,
};

function withUrl<T extends { id: string }>(item: T) {
  return { ...item, url: `/sky-canvas/api/images/${item.id}/content` };
}

export function createImageRoutes(database: CanvasDatabase) {
  return new Hono()
    .get("/canvases/:id/images", async (c) => {
      const id = c.req.param("id");
      const result = await database.read(async (db) => {
        const canvas = await db
          .select({ id: canvases.id })
          .from(canvases)
          .where(eq(canvases.id, id))
          .get();
        if (!canvas) return null;
        return db
          .select(metadata)
          .from(canvasImages)
          .where(eq(canvasImages.canvasId, id))
          .orderBy(asc(canvasImages.createdAt))
          .all();
      });
      if (result === null) return c.json({ error: "canvas_not_found" }, 404);
      return c.json({ items: result.map(withUrl) });
    })
    .post(
      "/canvases/:id/images",
      bodyLimit({
        maxSize: MAX_IMAGE_BYTES + 64 * 1024,
        onError: (c) => c.json({ error: "image_too_large" }, 413),
      }),
      async (c) => {
        let form: FormData;
        try {
          form = await c.req.raw.formData();
        } catch {
          return c.json({ error: "invalid_multipart" }, 400);
        }
        const file = form.get("file");
        if (!(file instanceof File)) return c.json({ error: "image_file_required" }, 400);
        if (file.size > MAX_IMAGE_BYTES) return c.json({ error: "image_too_large" }, 413);
        const input = imageGeometrySchema.safeParse({
          width: Number(form.get("width")),
          height: Number(form.get("height")),
          ...(form.has("x") ? { x: Number(form.get("x")) } : {}),
          ...(form.has("y") ? { y: Number(form.get("y")) } : {}),
        });
        if (!input.success) return c.json({ error: "invalid_geometry" }, 400);
        const bytes = Buffer.from(await file.arrayBuffer());
        if (!matchesImageMime(bytes, file.type)) return c.json({ error: "unsupported_image" }, 415);
        const canvasId = c.req.param("id");
        const item = await database.write(async (tx) => {
          const canvas = await tx
            .select({ id: canvases.id })
            .from(canvases)
            .where(eq(canvases.id, canvasId))
            .get();
          if (!canvas) return null;
          const existing = (await loadDocument(tx, canvasId))?.nodes ?? [];
          const bottom = existing.reduce(
            (value, image) => Math.max(value, image.y + image.height + 32),
            80,
          );
          const taken = await tx.select({ id: assetItems.id }).from(assetItems).all();
          const row = {
            id: createAssetId("image", new Set(taken.map((item) => item.id))),
            canvasId,
            name: file.name.slice(0, 255),
            mime: file.type,
            bytes,
            x: input.data.x ?? 80,
            y: input.data.y ?? Math.min(bottom, 10_000_000),
            width: input.data.width,
            height: input.data.height,
            createdAt: new Date().toISOString(),
          };
          await registerAsset(
            tx,
            { name: row.name, mime: row.mime, kind: "image", width: row.width, height: row.height },
            bytes,
            row,
          );
          const [saved] = await tx
            .insert(canvasImages)
            .values({ ...row, bytes: Buffer.alloc(0) })
            .returning(metadata);
          await syncImageDocument(tx, row, true);
          return saved;
        });
        if (!item) return c.json({ error: "canvas_not_found" }, 404);
        return c.json({ item: withUrl(item) }, 201);
      },
    )
    .get("/images/:id/content", async (c) => {
      const id = c.req.param("id");
      const asset = await database.write((tx) => readAsset(tx, id));
      if (asset)
        return new Response(new Uint8Array(asset.bytes), {
          headers: {
            "Content-Type": asset.row.mime,
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
          },
        });
      const item = await database.read((db) =>
        db
          .select({ bytes: canvasImages.bytes, mime: canvasImages.mime })
          .from(canvasImages)
          .where(eq(canvasImages.id, id))
          .get(),
      );
      if (!item) return c.json({ error: "image_not_found" }, 404);
      return new Response(new Uint8Array(item.bytes), {
        headers: {
          "Content-Type": item.mime,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "private, no-store",
        },
      });
    })
    .patch("/images/:id", zValidator("json", patchImageSchema), async (c) => {
      const id = c.req.param("id");
      const input = c.req.valid("json");
      const item = await database.write(async (tx) => {
        const [saved] = await tx
          .update(canvasImages)
          .set(input)
          .where(eq(canvasImages.id, id))
          .returning();
        if (saved) await syncImageDocument(tx, saved, false);
        if (!saved) return undefined;
        const { bytes: _bytes, ...item } = saved;
        return item;
      });
      if (!item) return c.json({ error: "image_not_found" }, 404);
      return c.json({ item: withUrl(item) });
    });
}
