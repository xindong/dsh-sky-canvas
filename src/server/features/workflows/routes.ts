import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import {
  expandTemplate,
  importTemplate,
  removeTemplate,
  saveTemplate,
  templateIdParam,
} from "../../../shared/schemas/flow-template.js";
import { flowConfirmation, flowScope, runId } from "../../../shared/schemas/workflow.js";
import { FlowError } from "./compile.js";
import type { Workflows } from "./service.js";
import { Templates } from "./templates.js";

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
    .get("/templates", async (c) =>
      c.json(await new Templates(current().db).list(c.req.query("query"))),
    )
    .get("/templates/:id", zValidator("param", templateIdParam), async (c) =>
      c.json(await new Templates(current().db).export(c.req.valid("param"))),
    )
    .post("/templates", zValidator("json", saveTemplate), async (c) =>
      c.json(await new Templates(current().db).save(c.req.valid("json"))),
    )
    .post("/templates/import", zValidator("json", importTemplate), async (c) =>
      c.json(await new Templates(current().db).import(c.req.valid("json"))),
    )
    .post("/templates/expand", zValidator("json", expandTemplate), async (c) =>
      c.json(await new Templates(current().db).expand(c.req.valid("json"))),
    )
    .post("/templates/remove", zValidator("json", removeTemplate), async (c) =>
      c.json(await new Templates(current().db).remove(c.req.valid("json"))),
    )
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
