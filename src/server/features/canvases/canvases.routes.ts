import { zValidator } from "@hono/zod-validator";
import { asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { createCanvasId } from "../../../shared/board/id.js";
import { createCanvasSchema, renameCanvasSchema } from "../../../shared/schemas/canvas.schema.js";
import type { CanvasDatabase } from "../../db/index.js";
import { canvases } from "../../db/schema.js";
import { uniqueCanvasName } from "./unique-name.js";

const DEFAULT_NAME = "未命名画布";

export function createCanvasRoutes(database: CanvasDatabase) {
  return new Hono()
    .get("/canvases", async (c) => {
      const items = await database.read((db) =>
        db
          .select({
            id: canvases.id,
            name: canvases.name,
            createdAt: canvases.createdAt,
            updatedAt: canvases.updatedAt,
          })
          .from(canvases)
          .orderBy(asc(canvases.createdAt))
          .all(),
      );
      return c.json({ items });
    })
    .post("/canvases", zValidator("json", createCanvasSchema), async (c) => {
      const input = c.req.valid("json");
      const item = await database.write(async (tx) => {
        const requestedName = input.name ?? DEFAULT_NAME;
        const taken = await tx
          .select({ id: canvases.id, name: canvases.name })
          .from(canvases)
          .all();
        const name = uniqueCanvasName(
          requestedName,
          taken.map((item) => item.name),
        );
        const now = new Date().toISOString();
        const id = createCanvasId(new Set(taken.map((row) => row.id)));
        await tx
          .insert(canvases)
          .values({ id, name, nameKey: name.toLocaleLowerCase(), createdAt: now, updatedAt: now });
        return tx
          .select({
            id: canvases.id,
            name: canvases.name,
            createdAt: canvases.createdAt,
            updatedAt: canvases.updatedAt,
          })
          .from(canvases)
          .where(eq(canvases.id, id))
          .get();
      });
      if (item === undefined) return c.json({ error: "canvas_create_failed" }, 500);
      return c.json({ item }, 201);
    })
    .patch("/canvases/:id", zValidator("json", renameCanvasSchema), async (c) => {
      const id = c.req.param("id");
      const input = c.req.valid("json");
      const item = await database.write(async (tx) => {
        const current = await tx.select().from(canvases).where(eq(canvases.id, id)).get();
        if (!current) return null;
        const all = await tx.select().from(canvases).all();
        const name = uniqueCanvasName(
          input.name,
          all.filter((row) => row.id !== id).map((row) => row.name),
        );
        const [saved] = await tx
          .update(canvases)
          .set({ name, nameKey: name.toLocaleLowerCase(), updatedAt: new Date().toISOString() })
          .where(eq(canvases.id, id))
          .returning();
        const { nameKey: _nameKey, ...result } = saved;
        return result;
      });
      if (!item) return c.json({ error: "canvas_not_found" }, 404);
      return c.json({ item });
    })
    .delete("/canvases/:id", async (c) => {
      const removed = await database.write((tx) =>
        tx
          .delete(canvases)
          .where(eq(canvases.id, c.req.param("id")))
          .returning({ id: canvases.id }),
      );
      if (!removed.length) return c.json({ error: "canvas_not_found" }, 404);
      return c.json({ id: removed[0].id });
    })
    .get("/canvases/:id", async (c) => {
      const item = await database.read((db) =>
        db
          .select({
            id: canvases.id,
            name: canvases.name,
            createdAt: canvases.createdAt,
            updatedAt: canvases.updatedAt,
          })
          .from(canvases)
          .where(eq(canvases.id, c.req.param("id")))
          .get(),
      );
      if (item === undefined) return c.json({ error: "canvas_not_found" }, 404);
      return c.json({ item });
    });
}
