import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { actionSchema, connection, requestSchema } from "../../../shared/schemas/generation.js";
import type { Generation } from "./service.js";

export function generationRoutes(service?: Generation) {
  function current() {
    if (!service) throw Error("unavailable");
    return service;
  }
  return new Hono()
    .use("*", async (c, next) => {
      c.header("Cache-Control", "no-store");
      if (!service) return c.json({ error: "unavailable" }, 503);
      if (c.req.method !== "GET" && !c.req.header("content-type")?.startsWith("application/json"))
        return c.json({ error: "json" }, 415);
      try {
        await next();
      } catch {
        return c.json({ error: "invalid" }, 400);
      }
    })
    .onError((_, c) => c.json({ error: "generation" }, 400))
    .get("/providers", async (c) => c.json(await current().catalog.list()))
    .post(
      "/providers",
      zValidator("json", connection, (r, c) => {
        if (!r.success) return c.json({ error: "invalid" }, 400);
      }),
      async (c) => c.json({ models: await current().catalog.configure(c.req.valid("json")) }),
    )
    .post("/remove/:id", async (c) => {
      await current().catalog.remove(c.req.param("id"));
      return c.json({ ok: true });
    })
    .get("/history", async (c) => c.json(await current().history()))
    .post("/start", zValidator("json", requestSchema), async (c) =>
      c.json(await current().start(c.req.valid("json"))),
    )
    .post("/action", zValidator("json", actionSchema), async (c) => {
      const { id, op } = c.req.valid("json");
      return c.json({ ok: await current().action(id, op) });
    });
}
