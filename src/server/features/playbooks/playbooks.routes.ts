import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import { searchPlaybooks } from "../../../shared/playbooks/search.js";
import {
  editPlaybookSchema,
  playbookInputSchema,
} from "../../../shared/schemas/playbook.schema.js";
import type { PlaybookSync } from "./cloud.js";
import type { PlaybookStore } from "./store.js";

const importSchema = z.object({ items: z.array(playbookInputSchema).min(1).max(500) });
const listSchema = z.object({
  query: z.string().max(200).optional(),
  page: z.coerce.number().int().min(1).optional(),
});
/** Panel API. Reading never bumps usage counts; only Agent search_playbook does. */
export function createPlaybookRoutes(store: PlaybookStore, sync?: PlaybookSync) {
  return new Hono()
    .get("/playbooks", zValidator("query", listSchema), async (c) => {
      const { query, page } = c.req.valid("query");
      const all = await store.all();
      const result = searchPlaybooks(all, query, { page });
      const catalog = await store.catalogInfo();
      return c.json({ ...result, ...catalog });
    })
    .get("/playbooks/:id", async (c) => {
      const item = (await store.all()).find((record) => record.id === c.req.param("id"));
      return item ? c.json({ item }) : c.json({ error: "playbook_not_found" }, 404);
    })
    .post("/playbooks", zValidator("json", editPlaybookSchema), async (c) => {
      try {
        return c.json(await store.edit(c.req.valid("json")));
      } catch (cause) {
        return c.json({ error: (cause as Error).message }, 400);
      }
    })
    .post("/playbooks/import", zValidator("json", importSchema), async (c) => {
      const taken = new Set(
        (await store.all())
          .filter((r) => r.source === "mine")
          .map((r) => r.name.trim().toLowerCase()),
      );
      let imported = 0;
      let skipped = 0;
      let lastId: string | undefined;
      for (const item of c.req.valid("json").items) {
        const key = item.name?.trim().toLowerCase();
        if (!key || taken.has(key)) {
          skipped += 1;
          continue;
        }
        taken.add(key);
        const result = await store.edit({ op: "create", ...item });
        imported += 1;
        lastId = result.id;
      }
      return c.json({ imported, skipped, lastId });
    })
    .post("/playbooks/sync", async (c) =>
      c.json((await sync?.sync(true)) ?? { status: "error", message: "unavailable" }),
    );
}
