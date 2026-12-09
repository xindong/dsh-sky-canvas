import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { saveDocumentSchema } from "../../../shared/schemas/document.schema.js";
import type { CanvasDatabase } from "../../db/index.js";
import { loadDocument, persistDocument, validateDocument } from "./documents.js";

export function createDocumentRoutes(database: CanvasDatabase) {
  return new Hono()
    .get("/canvases/:id/document", async (c) => {
      const document = await database.write((tx) => loadDocument(tx, c.req.param("id")));
      if (!document) return c.json({ error: "canvas_not_found" }, 404);
      return c.json({ document });
    })
    .put(
      "/canvases/:id/document",
      bodyLimit({ maxSize: 16 * 1024 * 1024 }),
      zValidator("json", saveDocumentSchema),
      async (c) => {
        const input = c.req.valid("json");
        let document: ReturnType<typeof validateDocument>;
        try {
          document = validateDocument(input.document);
        } catch {
          return c.json({ error: "invalid_document" }, 400);
        }
        const result = await database.write(async (tx) => {
          const current = await loadDocument(tx, c.req.param("id"));
          if (!current) return { kind: "missing" } as const;
          if (current.revision !== input.baseRevision) {
            return { kind: "conflict", document: current } as const;
          }
          document.revision = current.revision + 1;
          await persistDocument(tx, c.req.param("id"), document);
          return { kind: "saved", document } as const;
        });
        if (result.kind === "missing") return c.json({ error: "canvas_not_found" }, 404);
        if (result.kind === "conflict")
          return c.json({ error: "revision_conflict", document: result.document }, 409);
        return c.json({ document: result.document });
      },
    );
}
