import { zValidator } from "@hono/zod-validator";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { cleanGeneral, type GeneralSettings } from "../../../shared/settings.js";
import type { CanvasDatabase } from "../../db/index.js";
import { pluginSettings } from "../../db/schema.js";

const GENERAL_KEY = "general";
const patchSchema = z
  .object({
    general: z
      .object({
        grid: z.enum(["dots", "lines", "none"]).optional(),
        motion: z.enum(["system", "full", "reduce"]).optional(),
        wheel: z.enum(["trackpad", "mouse"]).optional(),
        snap: z.enum(["nodes", "grid", "none"]).optional(),
      })
      .strict(),
  })
  .strict();

function parse(raw: string | undefined): GeneralSettings {
  try {
    return cleanGeneral(raw ? JSON.parse(raw) : {});
  } catch {
    return {};
  }
}
/** Global plugin preferences; absent or corrupt records mean "all defaults". */
export function createSettingsRoutes(database: CanvasDatabase) {
  return new Hono()
    .get("/settings", async (c) => {
      const row = await database.read((tx) =>
        tx.select().from(pluginSettings).where(eq(pluginSettings.key, GENERAL_KEY)).get(),
      );
      return c.json({ general: parse(row?.value) });
    })
    .put("/settings", zValidator("json", patchSchema), async (c) => {
      const { general } = c.req.valid("json");
      const next = await database.write(async (tx) => {
        const row = await tx
          .select()
          .from(pluginSettings)
          .where(eq(pluginSettings.key, GENERAL_KEY))
          .get();
        const merged = cleanGeneral({ ...parse(row?.value), ...general });
        const value = JSON.stringify(merged);
        await tx
          .insert(pluginSettings)
          .values({ key: GENERAL_KEY, value })
          .onConflictDoUpdate({ target: pluginSettings.key, set: { value } });
        return merged;
      });
      return c.json({ general: next });
    });
}
