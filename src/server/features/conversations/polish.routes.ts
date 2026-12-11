import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { z } from "zod";
import { polishSchema } from "../../../shared/schemas/polish.schema.js";

export type PolishPrompt = (
  input: z.infer<typeof polishSchema>,
  signal: AbortSignal,
) => Promise<string | undefined>;

export function createPolishRoutes(polish?: PolishPrompt) {
  return new Hono().post(
    "/prompt/polish",
    bodyLimit({ maxSize: 96 * 1024 }),
    zValidator("json", polishSchema),
    async (c) => {
      if (!polish) return c.json({ error: "unavailable" }, 503);
      try {
        const signal = AbortSignal.any([c.req.raw.signal, AbortSignal.timeout(60_000)]);
        const text = await polish(c.req.valid("json"), signal);
        if (text === undefined) return c.json({ error: "no_model" }, 409);
        if (!text) return c.json({ error: "generation_failed" }, 502);
        return c.json({ text });
      } catch {
        return c.json({ error: "generation_failed" }, 502);
      }
    },
  );
}
