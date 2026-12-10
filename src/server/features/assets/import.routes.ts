import { Buffer } from "node:buffer";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { imageSize } from "image-size";
import { fileFormat } from "../../../shared/asset-format.js";
import { MAX_ASSET_BYTES } from "../../../shared/schemas/asset.schema.js";
import type { CanvasDatabase } from "../../db/index.js";
import { loadDocument } from "../canvases/documents.js";
import { placeAsset } from "./placement.js";
import { registerAsset } from "./storage.js";

/** One file, asset record and node are committed together; decoding happens outside the write queue. */
export function createImportRoutes(database: CanvasDatabase) {
  return new Hono().post(
    "/canvases/:id/import",
    bodyLimit({ maxSize: MAX_ASSET_BYTES + 65536 }),
    async (c) => {
      let form: FormData;
      try {
        form = await c.req.raw.formData();
      } catch {
        return c.json({ error: "invalid_multipart" }, 400);
      }
      const file = form.get("file");
      if (!(file instanceof File) || file.size > MAX_ASSET_BYTES)
        return c.json({ error: "invalid_file" }, 400);
      const { kind, mime } = fileFormat(file.name, file.type);
      const bytes = Buffer.from(await file.arrayBuffer());
      let dimensions: { width?: number; height?: number } = {};
      if (kind === "image") {
        try {
          const size = imageSize(bytes);
          const supported = ["png", "jpg", "gif", "webp", "avif", "bmp"];
          const actual = size.type === "jpg" ? "image/jpeg" : "image/" + size.type;
          if (
            !supported.includes(size.type ?? "") ||
            mime !== actual ||
            !size.width ||
            !size.height
          )
            return c.json({ error: "unsupported_image" }, 415);
          dimensions = { width: size.width, height: size.height };
        } catch {
          return c.json({ error: "unsupported_image" }, 415);
        }
      }
      const node = await database.write(async (tx) => {
        if (!(await loadDocument(tx, c.req.param("id")))) return null;
        const asset = await registerAsset(
          tx,
          { name: file.name.slice(0, 255) || "file", mime, kind, ...dimensions },
          bytes,
        );
        const coordinate = (name: string) => {
          const value = Number(form.get(name));
          return form.has(name) && Number.isFinite(value) && Math.abs(value) <= 10_000_000
            ? value
            : undefined;
        };
        return placeAsset(tx, c.req.param("id"), asset, { x: coordinate("x"), y: coordinate("y") });
      });
      return node ? c.json({ node }, 201) : c.json({ error: "canvas_not_found" }, 404);
    },
  );
}
