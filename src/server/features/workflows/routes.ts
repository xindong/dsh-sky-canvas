import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { flowConfirmation, flowScope, runId } from "../../../shared/schemas/workflow.js";
import { FlowError } from "./compile.js";
import type { Workflows } from "./service.js";

export function workflowRoutes(service?: Workflows) {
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
      await next();
    })
    .onError((e, c) => c.json({ error: e instanceof FlowError ? e.message : "invalid" }, 400))
    .post("/preview", zValidator("json", flowScope), async (c) =>
      c.json(await current().preview(c.req.valid("json"))),
    )
    .post("/confirm", zValidator("json", flowConfirmation), async (c) =>
      c.json(await current().confirm(c.req.valid("json"))),
    )
    .post("/cancel", zValidator("json", runId), async (c) =>
      c.json(await current().cancel(c.req.valid("json").id)),
    )
    .get("/history/:canvasId", async (c) =>
      c.json(await current().history(c.req.param("canvasId"))),
    )
    .get("/:id", zValidator("param", runId), async (c) => {
      const run = await current().get(c.req.valid("param").id);
      return run ? c.json(run) : c.json({ error: "missing" }, 404);
    });
}
