import { Buffer } from "node:buffer";
import { zValidator } from "@hono/zod-validator";
import { eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import {
  assetDeleteSchema,
  assetInputSchema,
  assetPlaceSchema,
  MAX_ASSET_BYTES,
} from "../../../shared/schemas/asset.schema.js";
import type { CanvasDatabase } from "../../db/index.js";
import { assetItems, canvasImages } from "../../db/schema.js";
import { assetCatalog } from "./catalog.js";
import { assetContent } from "./content.js";
import { placeAsset } from "./placement.js";
import { sniffImage } from "./sniff.js";
import { assetMetadata, collectObjects, readAsset, registerAsset } from "./storage.js";

export function createAssetRoutes(database: CanvasDatabase) {
  return new Hono()
    .get("/assets", async (c) => c.json(await database.write(assetCatalog)))
    .post("/assets", bodyLimit({ maxSize: MAX_ASSET_BYTES + 65536 }), async (c) => {
      let form: FormData;
      try {
        form = await c.req.raw.formData();
      } catch {
        return c.json({ error: "invalid_multipart" }, 400);
      }
      const file = form.get("file");
      if (!(file instanceof File)) return c.json({ error: "asset_file_required" }, 400);
      if (file.size > MAX_ASSET_BYTES) return c.json({ error: "asset_too_large" }, 413);
      const input = assetInputSchema.safeParse({
        name: file.name,
        mime: file.type || "application/octet-stream",
        kind: form.get("kind"),
        ...Object.fromEntries(
          ["width", "height", "duration"]
            .filter((key) => form.has(key))
            .map((key) => [key, Number(form.get(key))]),
        ),
      });
      if (!input.success) return c.json({ error: "invalid_asset" }, 400);
      const bytes = Buffer.from(await file.arrayBuffer());
      // Same rule as import: the bytes decide. A mislabelled picture keeps its real type;
      // one the canvas cannot draw (PSD, TIFF, damaged) is stored as a file, not refused.
      let asset = input.data;
      if (asset.kind === "image") {
        const sniffed = sniffImage(bytes);
        asset = sniffed
          ? {
              ...asset,
              mime: sniffed.mime,
              width: asset.width ?? sniffed.width,
              height: asset.height ?? sniffed.height,
            }
          : { ...asset, kind: "file" };
      }
      const row = await database.write((tx) => registerAsset(tx, asset, bytes));
      return c.json({ item: assetMetadata(row) }, 201);
    })
    .get("/assets/:id/content", async (c) => {
      const item = await database.write((tx) => readAsset(tx, c.req.param("id")));
      if (!item) return c.json({ error: "asset_not_found" }, 404);
      const name = c.req.query("download")?.slice(0, 200) || item.row.name;
      return assetContent(item.bytes, item.row.mime, c.req.header("range"), name);
    })
    .post("/canvases/:canvasId/assets/:id", zValidator("json", assetPlaceSchema), async (c) => {
      const result = await database.write(async (tx) => {
        const asset = await tx
          .select()
          .from(assetItems)
          .where(eq(assetItems.id, c.req.param("id")))
          .get();
        return asset && (await placeAsset(tx, c.req.param("canvasId"), asset, c.req.valid("json")));
      });
      if (!result) return c.json({ error: "canvas_or_asset_not_found" }, 404);
      return c.json({ node: result }, 201);
    })
    .post("/assets/delete", zValidator("json", assetDeleteSchema), async (c) => {
      const { assetIds } = c.req.valid("json");
      const result = await database.write(async (tx) => {
        const catalog = await assetCatalog(tx);
        const wanted = catalog.assets.filter((item) => assetIds.includes(item.assetId));
        const blocked = wanted
          .filter((item) => item.retained || item.uses.length > 0)
          .map((item) => item.assetId);
        const deleted = wanted
          .filter((item) => !item.retained && item.uses.length === 0)
          .map((item) => item.assetId);
        if (deleted.length) {
          await tx.delete(canvasImages).where(inArray(canvasImages.id, deleted));
          await tx.delete(assetItems).where(inArray(assetItems.id, deleted));
          await collectObjects(tx);
        }
        return { deleted, blocked };
      });
      return c.json(result);
    });
}
