import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import type { WorkbenchCommands } from "./commands.js";

const pollSchema = z
  .object({
    clientId: z.string().uuid(),
    visible: z.boolean().optional(),
    sessionId: z.string().max(200).optional(),
    canvasId: z.string().max(64).optional(),
  })
  .strict();
const ackSchema = z
  .object({
    clientId: z.string().uuid(),
    id: z.string().uuid(),
    error: z.string().max(1000).optional(),
  })
  .strict();
export function createWorkbenchRoutes(commands: WorkbenchCommands) {
  return new Hono()
    .post("/workbench/poll", zValidator("json", pollSchema), (c) => {
      const { clientId, sessionId, canvasId, visible } = c.req.valid("json");
      return c.json({ commands: commands.poll(clientId, sessionId, canvasId, visible) });
    })
    .post("/workbench/ack", zValidator("json", ackSchema), (c) => {
      const { clientId, id, error } = c.req.valid("json");
      return c.json({ ok: commands.acknowledge(clientId, id, error) });
    });
}
