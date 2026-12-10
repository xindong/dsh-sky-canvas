import { zValidator } from "@hono/zod-validator";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import {
  cleanGeneral,
  cleanSend,
  type GeneralSettings,
  MAX_PREFERENCES,
  type SendSettings,
} from "../../../shared/settings.js";
import type { CanvasDatabase } from "../../db/index.js";
import { pluginSettings } from "../../db/schema.js";

const GENERAL_KEY = "general";
const SEND_KEY = "send";
const patchSchema = z
  .object({
    general: z
      .object({
        grid: z.enum(["dots", "lines", "none"]).optional(),
        motion: z.enum(["system", "full", "reduce"]).optional(),
        wheel: z.enum(["trackpad", "mouse"]).optional(),
        snap: z.enum(["nodes", "grid", "none"]).optional(),
      })
      .strict()
      .optional(),
    // null restores the default preferences; an empty string means "attach nothing".
    send: z
      .object({ preferences: z.string().max(MAX_PREFERENCES).nullable() })
      .strict()
      .optional(),
  })
  .strict();

function parseJson(raw: string | undefined): unknown {
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}
type Reader = Pick<CanvasDatabase, "read">;
export async function readSend(database: Reader): Promise<SendSettings> {
  const row = await database.read((tx) =>
    tx.select().from(pluginSettings).where(eq(pluginSettings.key, SEND_KEY)).get(),
  );
  return cleanSend(parseJson(row?.value));
}
/** Global plugin preferences; absent or corrupt records mean "all defaults". */
export function createSettingsRoutes(database: CanvasDatabase) {
  return new Hono()
    .get("/settings", async (c) => {
      const row = await database.read((tx) =>
        tx.select().from(pluginSettings).where(eq(pluginSettings.key, GENERAL_KEY)).get(),
      );
      return c.json({
        general: cleanGeneral(parseJson(row?.value)) as GeneralSettings,
        send: await readSend(database),
      });
    })
    .put("/settings", zValidator("json", patchSchema), async (c) => {
      const { general, send } = c.req.valid("json");
      const result = await database.write(async (tx) => {
        const save = (key: string, value: string) =>
          tx
            .insert(pluginSettings)
            .values({ key, value })
            .onConflictDoUpdate({ target: pluginSettings.key, set: { value } });
        const out: { general: GeneralSettings; send: SendSettings } = { general: {}, send: {} };
        const general0 = await tx
          .select()
          .from(pluginSettings)
          .where(eq(pluginSettings.key, GENERAL_KEY))
          .get();
        out.general = cleanGeneral({ ...(parseJson(general0?.value) as object), ...general });
        if (general) await save(GENERAL_KEY, JSON.stringify(out.general));
        const send0 = await tx
          .select()
          .from(pluginSettings)
          .where(eq(pluginSettings.key, SEND_KEY))
          .get();
        out.send = cleanSend(parseJson(send0?.value));
        if (send) {
          if (send.preferences === null) {
            await tx.delete(pluginSettings).where(eq(pluginSettings.key, SEND_KEY));
            out.send = {};
          } else {
            out.send = cleanSend({ preferences: send.preferences });
            await save(SEND_KEY, JSON.stringify(out.send));
          }
        }
        return out;
      });
      return c.json(result);
    });
}
