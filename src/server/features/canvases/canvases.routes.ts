import { randomUUID } from "node:crypto";
import { zValidator } from "@hono/zod-validator";
import { asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { createCanvasSchema } from "../../../shared/schemas/canvas.schema.js";
import type { CanvasDatabase } from "../../db/index.js";
import { canvases } from "../../db/schema.js";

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
        let name = requestedName;
        const exists = async (candidate: string) =>
          (await tx
            .select({ id: canvases.id })
            .from(canvases)
            .where(eq(canvases.nameKey, candidate.toLocaleLowerCase()))
            .get()) !== undefined;
        if (await exists(name)) {
          const baseName = requestedName.replace(/\s+\d+$/u, "").trimEnd();
          let suffix = 2;
          do {
            const ending = ` ${suffix++}`;
            name = `${baseName.slice(0, 60 - ending.length).trimEnd()}${ending}`;
          } while (await exists(name));
        }
        const now = new Date().toISOString();
        const id = randomUUID();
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
