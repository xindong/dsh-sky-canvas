import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { selectionSchema } from "../../../shared/schemas/selection.schema.js";
import type { SelectionRegistry } from "./selection.js";

export function createSelectionRoutes(selections: SelectionRegistry) {
  return new Hono()
    .put(
      "/selection/:lease",
      bodyLimit({ maxSize: 256 * 1024 }),
      zValidator("json", selectionSchema),
      (c) => {
        if (c.req.param("lease").length > 200) return c.json({ error: "invalid_lease" }, 400);
        selections.set(c.req.param("lease"), c.req.valid("json"));
        return c.json({ ok: true });
      },
    )
    .delete("/selection/:lease", (c) => {
      selections.delete(c.req.param("lease"));
      return c.json({ ok: true });
    });
}
