import { Buffer } from "node:buffer";
import { zValidator } from "@hono/zod-validator";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { imageSize } from "image-size";
import {
  MAX_PREVIEW_BYTES,
  previewMetaSchema,
  previewQuerySchema,
} from "../../../shared/schemas/preview.schema.js";
import type { CanvasDatabase } from "../../db/index.js";
import { assetItems, assetPreviews } from "../../db/schema.js";
import { assetMetadata } from "../assets/storage.js";

/** Cache stores only decoded-image previews; original documents never execute in the host. */
export function createPreviewRoutes(database: CanvasDatabase) {
  return new Hono()
    .get("/assets/:id", async (c) => {
      const item = await database.read((tx) =>
        tx
          .select()
          .from(assetItems)
          .where(eq(assetItems.id, c.req.param("id")))
          .get(),
      );
      return item
        ? c.json({ item: assetMetadata(item) })
        : c.json({ error: "asset_not_found" }, 404);
    })
    .get("/assets/:id/preview", zValidator("query", previewQuerySchema), async (c) => {
      const { key, fallback, page } = c.req.valid("query");
      const lookup = (cacheKey: string) =>
        database.read((tx) =>
          tx
            .select()
            .from(assetPreviews)
            .where(
              and(
                eq(assetPreviews.assetId, c.req.param("id")),
                eq(assetPreviews.key, cacheKey),
                eq(assetPreviews.page, page),
              ),
            )
            .get(),
        );
      const item = (await lookup(key)) ?? (fallback ? await lookup(fallback) : undefined);
      if (!item) return fallback ? c.body(null, 204) : c.json({ error: "preview_not_found" }, 404);
      return new Response(new Uint8Array(item.bytes), {
        headers: {
          "Content-Type": item.mime,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "private, no-store",
          "X-Sky-Preview-Key": item.key,
          "X-Sky-Preview-Meta": JSON.stringify(item.metadata),
        },
      });
    })
    .put(
      "/assets/:id/preview",
      bodyLimit({ maxSize: MAX_PREVIEW_BYTES + 65536 }),
      zValidator("query", previewQuerySchema),
      async (c) => {
        const { key, page } = c.req.valid("query");
        let form: FormData;
        try {
          form = await c.req.raw.formData();
        } catch {
          return c.json({ error: "invalid_multipart" }, 400);
        }
        const file = form.get("file");
        if (!(file instanceof File) || file.size > MAX_PREVIEW_BYTES)
          return c.json({ error: "invalid_preview_file" }, 400);
        let meta: unknown;
        try {
          meta = JSON.parse(String(form.get("meta")));
        } catch {
          return c.json({ error: "invalid_preview_meta" }, 400);
        }
        const parsed = previewMetaSchema.safeParse(meta);
        if (!parsed.success) return c.json({ error: "invalid_preview_meta" }, 400);
        const bytes = Buffer.from(await file.arrayBuffer());
        const mime = file.type;
        try {
          const dimensions = imageSize(bytes);
          const actual = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" }[
            dimensions.type ?? ""
          ];
          if (
            !actual ||
            actual !== mime ||
            dimensions.width !== parsed.data.width ||
            dimensions.height !== parsed.data.height
          )
            return c.json({ error: "invalid_preview_image" }, 415);
        } catch {
          return c.json({ error: "invalid_preview_image" }, 415);
        }
        const saved = await database.write(async (tx) => {
          const exists = await tx
            .select({ id: assetItems.id })
            .from(assetItems)
            .where(eq(assetItems.id, c.req.param("id")))
            .get();
          if (!exists) return false;
          const value = { assetId: exists.id, key, page, mime, bytes, metadata: parsed.data };
          await tx
            .insert(assetPreviews)
            .values(value)
            .onConflictDoUpdate({
              target: [assetPreviews.assetId, assetPreviews.key, assetPreviews.page],
              set: { mime, bytes, metadata: parsed.data },
            });
          return true;
        });
        return saved ? c.json({ ok: true }) : c.json({ error: "asset_not_found" }, 404);
      },
    );
}
