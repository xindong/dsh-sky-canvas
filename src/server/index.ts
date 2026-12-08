import { Hono } from "hono";
import type { CanvasDatabase } from "./db/index.js";
import { createCanvasRoutes } from "./features/canvases/canvases.routes.js";

const VERSION = "0.1.0";

export function createApp({ database }: { database: CanvasDatabase }) {
  return new Hono()
    .basePath("/sky-canvas/api")
    .get("/health", (c) =>
      c.json({ status: "ok" as const, runtime: database.runtime, version: VERSION }),
    )
    .route("/", createCanvasRoutes(database));
}

export type AppType = ReturnType<typeof createApp>;
