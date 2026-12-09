import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { CanvasDatabase } from "../../db/index.js";
import { exportArchive } from "./archive-export.js";
import { importArchive } from "./archive-import.js";
import { MAX_ARCHIVE_BYTES } from "./zip.js";

export function createArchiveRoutes(database: CanvasDatabase) {
  return new Hono()
    .get("/canvases/:id/archive", async (c) => {
      const result = await exportArchive(database, c.req.param("id"));
      if (!result) return c.json({ error: "canvas_not_found" }, 404);
      return new Response(new Uint8Array(result.bytes), {
        headers: {
          "Content-Type": "application/zip",
          "Cache-Control": "private, no-store",
          "Content-Disposition":
            "attachment; filename=canvas.skycanvas.zip; filename*=UTF-8''" +
            encodeURIComponent(
              `${Array.from(result.name, (char) => (char.charCodeAt(0) < 32 ? "_" : char))
                .join("")
                .replace(/[\\/:*?"<>|]/g, "_")}.skycanvas.zip`,
            ),
          "X-Sky-Missing-Assets": String(result.missingAssets),
        },
      });
    })
    .post("/archives", bodyLimit({ maxSize: MAX_ARCHIVE_BYTES + 65536 }), async (c) => {
      try {
        const form = await c.req.raw.formData();
        const file = form.get("file");
        if (!(file instanceof File)) return c.json({ error: "archive_file_required" }, 400);
        if (file.size > MAX_ARCHIVE_BYTES) return c.json({ error: "archive_too_large" }, 413);
        const result = await importArchive(
          database,
          new Uint8Array(await file.arrayBuffer()),
          file.name,
        );
        return c.json(result, 201);
      } catch (cause) {
        console.warn(
          "sky-canvas: archive import rejected",
          cause instanceof Error ? cause.message : "invalid_archive",
        );
        return c.json({ error: "invalid_archive" }, 400);
      }
    });
}
