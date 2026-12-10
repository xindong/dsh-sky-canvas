import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import { CLIENT_PARAM } from "../../../shared/events.js";
import type { EventHub } from "../../events/hub.js";
import type { WorkbenchCommands } from "../workbench/commands.js";

const HEARTBEAT_MS = 15_000;
const RETRY_MS = 2_000;
export const MAX_STREAMS = 32;

/** GET /events: one long-lived stream per panel. See docs/events.md for the contract. */
export function createEventRoutes(hub: EventHub, commands: WorkbenchCommands) {
  return new Hono().get("/events", (c) => {
    const param = c.req.query(CLIENT_PARAM);
    const clientId = param === undefined ? undefined : z.string().uuid().safeParse(param).data;
    if (param !== undefined && !clientId) return c.json({ error: "bad clientId" }, 400);
    if (hub.closed || hub.streams >= MAX_STREAMS) return c.json({ error: "unavailable" }, 503);
    if (clientId && !commands.canAttach(clientId)) return c.json({ error: "unavailable" }, 503);
    // Ask intermediaries not to buffer or transform: SSE only works if bytes flow immediately.
    c.header("Cache-Control", "no-cache, no-transform");
    c.header("X-Accel-Buffering", "no");
    return streamSSE(c, async (stream) => {
      let finish!: () => void;
      const done = new Promise<void>((resolve) => {
        finish = resolve;
      });
      const send = (event: { type: string }) =>
        stream.writeSSE({ event: event.type, data: JSON.stringify(event) }).catch(finish);
      const off = hub.subscribe((event) => {
        if (event) void send(event);
        else finish();
      });
      const heartbeat = setInterval(() => void send({ type: "ping" }), HEARTBEAT_MS);
      stream.onAbort(finish);
      await stream.write(`retry: ${RETRY_MS}\n\n`);
      await send(hub.ready());
      // A named page is online exactly while this stream is open; commands it missed are resent.
      const push = (command: { id: string; canvasId: string }) =>
        void send({ type: "command", ...command });
      const detach = clientId ? commands.attach(clientId, push) : undefined;
      if (clientId) commands.replay(clientId, push);
      await done;
      detach?.();
      off();
      clearInterval(heartbeat);
    });
  });
}
